import { Router } from 'express';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { query } from '../db/index.js';
import { requirePermission } from '../lib/adminAuth.js';
import { closePositionsForStrikes } from '../lib/closePositionsForStrikes.js';
import { resolveOptionInstrumentLotSize } from '../lib/optionLotSize.js';
import {
  toDateOnly,
  parseNum,
  loadKiteInstrumentsCsv,
  collectKiteOptionExpiryDates,
  findNextExpiryDate,
  generateStrikePrices,
  syncStrikeTokensForExpiry,
  syncFutureTokensForInstrument,
} from '../lib/optionInstrumentKite.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(__dirname, '../../../uploads/option_instruments');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const JWT_SECRET = process.env.JWT_SECRET || 'change-me-in-production';

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.png';
    cb(null, `option-${Date.now()}${ext}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) return cb(new Error('Only images allowed'));
    cb(null, true);
  },
});

const router = Router();
const FIELDS = 'id, name, kite_search_name, logo_url, lot_size, option_lot_size AS optionLotSize, future_lot_size AS futureLotSize, min_lots, spread_deviation AS spreadDeviation, option_spread_percent AS optionSpreadPercent, option_spread_cap_rs AS optionSpreadCapRs, is_mcx, exchange, is_future, instrument_token, step_range, strike_step AS strikeStep, max_expiries AS maxExpiries, strike_count AS strikeCount, futures_auto_renew AS futuresAutoRenew, sell_margin_atm, increase_per_step, leverage_intraday AS leverageIntraday, leverage_carry AS leverageCarry, is_active, created_at AS createdAt';

const requireAdmin = requirePermission('instruments');

function parseMaintainRules(body, { is_future }) {
  const maxRaw = body.max_expiries ?? body.maxExpiries;
  const strikeRaw = body.strike_count ?? body.strikeCount;
  const renewRaw = body.futures_auto_renew ?? body.futuresAutoRenew;
  let maxExpiries = null;
  if (maxRaw !== '' && maxRaw != null && maxRaw !== undefined) {
    const n = parseInt(maxRaw, 10);
    if (!Number.isFinite(n) || n < 0) throw Object.assign(new Error('Max expiries must be >= 0'), { status: 400 });
    maxExpiries = n === 0 ? null : n;
  }
  let strikeCount = null;
  if (!is_future && strikeRaw !== '' && strikeRaw != null && strikeRaw !== undefined) {
    const n = parseInt(strikeRaw, 10);
    if (!Number.isFinite(n) || n < 0) throw Object.assign(new Error('Strike count must be >= 0'), { status: 400 });
    strikeCount = n === 0 ? null : n;
  }
  let futuresAutoRenew =
    renewRaw === true || renewRaw === 1 || renewRaw === '1' || renewRaw === 'true' ? 1 : 0;
  if (is_future) {
    if (maxExpiries == null || maxExpiries <= 0) maxExpiries = 1;
    if (!futuresAutoRenew) futuresAutoRenew = 1;
  }
  return { maxExpiries, strikeCount, futuresAutoRenew };
}

/** MCX per-instrument leverage; empty/null = use global. */
function parseLeverageOverride(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = parseFloat(v);
  if (!Number.isFinite(n) || n < 1) return null;
  return n;
}

function resolveInstrumentSpreadVal({ is_mcx, is_future, spread_deviation }) {
  // MCX options (CE/PE) use global % spread — not fixed ₹ on instrument
  if (is_mcx && !is_future) return 0;
  return spread_deviation != null && spread_deviation >= 0 ? spread_deviation : 0;
}

function parseOptionalSpreadField(raw) {
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function parseInstrumentLeverageFields(body, { is_mcx, is_future }) {
  if (!is_mcx && !is_future) return { leverage_intraday: null, leverage_carry: null };
  const levIntradayRaw = body.leverage_intraday ?? body.leverageIntraday;
  const levCarryRaw = body.leverage_carry ?? body.leverageCarry;
  const hasIntraday = levIntradayRaw !== '' && levIntradayRaw != null && levIntradayRaw !== undefined;
  const hasCarry = levCarryRaw !== '' && levCarryRaw != null && levCarryRaw !== undefined;
  if (hasIntraday) {
    const n = parseLeverageOverride(levIntradayRaw);
    if (n == null) throw Object.assign(new Error('Intraday leverage must be at least 1'), { status: 400 });
  }
  if (hasCarry) {
    const n = parseLeverageOverride(levCarryRaw);
    if (n == null) throw Object.assign(new Error('Carry leverage must be at least 1'), { status: 400 });
  }
  return {
    leverage_intraday: parseLeverageOverride(levIntradayRaw),
    leverage_carry: parseLeverageOverride(levCarryRaw),
  };
}

function optionalUserId(req) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return null;
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    return payload.userId ?? null;
  } catch {
    return null;
  }
}

/** Strip wrongly-appended "0" from name (e.g. "sensex0" → "sensex", "Bank nifty0" → "Bank nifty"). Don't strip when 0 is part of a number like "Nifty 50" or "Nifty 500". */
function sanitizeName(row) {
  if (!row?.name || row.name.length < 2) return row;
  const n = row.name;
  if (n.endsWith('0') && !/\d/.test(n[n.length - 2])) {
    return { ...row, name: n.slice(0, -1) };
  }
  return row;
}

function normalizeInstrumentHint(raw) {
  const h = (raw || '').trim().toLowerCase().replace(/\s+/g, '');
  if (!h) return null;
  const map = {
    nifty: 'nifty',
    nifty50: 'nifty',
    nf: 'nifty',
    sensex: 'sensex',
    sx: 'sensex',
    se: 'sensex',
    banknifty: 'banknifty',
    bn: 'banknifty',
    finnifty: 'finnifty',
    fn: 'finnifty',
    midcpnifty: 'midcp',
    midcp: 'midcp',
    bankex: 'bankex',
  };
  return map[h] || h;
}

function rowMatchesInstrumentHint(hintKey, name, kiteSearchName) {
  if (!hintKey) return true;
  const n = (name || '').toLowerCase();
  const k = (kiteSearchName || '').toLowerCase();
  const blob = `${n} ${k}`;
  switch (hintKey) {
    case 'nifty':
      return blob.includes('nifty') && !blob.includes('bank') && !blob.includes('fin') && !blob.includes('midcp');
    case 'banknifty':
      return blob.includes('bank') && blob.includes('nifty');
    case 'finnifty':
      return blob.includes('fin') && blob.includes('nifty');
    case 'midcp':
      return blob.includes('midcp');
    case 'sensex':
      return blob.includes('sensex');
    case 'bankex':
      return blob.includes('bankex');
    default:
      return n.includes(hintKey) || k.includes(hintKey);
  }
}

/* ─── GET /api/option-instruments/search?strike=35500&type=ce&instrument=nifty — search options by strike (public) ─── */
router.get('/search', async (req, res) => {
  try {
    const strikeVal = parseNum(req.query.strike);
    const typeFilter = (req.query.type || '').toUpperCase();
    const instrumentHint = normalizeInstrumentHint(req.query.instrument || '');
    if (strikeVal == null || strikeVal <= 0) {
      return res.json({ options: [] });
    }
    const rows = await query(
      `SELECT oi.id AS optionInstrumentId, oi.name AS instrumentName, oi.kite_search_name AS kiteSearchName,
              oie.id AS expireId, oie.expiry_date AS expiryDate,
              ois.id AS strikeId, ois.strike_price AS strikePrice,
              ois.ce_token AS ceToken, ois.pe_token AS peToken
       FROM option_instruments oi
       JOIN option_instrument_expires oie ON oie.option_instrument_id = oi.id
       JOIN option_instrument_strikes ois ON ois.option_instrument_expire_id = oie.id
       WHERE oi.is_active = 1 AND ois.strike_price = ?
       ORDER BY oi.name ASC, oie.expiry_date ASC, ois.strike_price ASC`,
      [strikeVal]
    );
    const toDateOnly = (v) => {
      if (!v) return v;
      const d = v instanceof Date ? v : new Date(String(v).split('T')[0]);
      return isNaN(d.getTime()) ? (String(v).split('T')[0] || v) : d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    };
    const options = [];
    for (const r of rows) {
      if (!rowMatchesInstrumentHint(instrumentHint, r.instrumentName, r.kiteSearchName)) continue;
      const exp = toDateOnly(r.expiryDate);
      const d = exp ? new Date(exp) : null;
      const month = d && !isNaN(d.getTime()) ? d.toLocaleDateString('en-IN', { month: 'short' }).toUpperCase() : '';
      const day = d && !isNaN(d.getTime()) ? d.getDate() : '';
      const expStr = month && day ? `${day} ${month}` : '';
      const sp = Number(r.strikePrice);
      if ((!typeFilter || typeFilter === 'CE') && r.ceToken) {
        options.push({
          displayName: `${r.instrumentName} ${expStr} ${sp.toLocaleString()} CE`.trim(),
          instrumentToken: r.ceToken,
          strikePrice: sp,
          optionType: 'CE',
          strikeId: r.strikeId,
          optionInstrumentId: r.optionInstrumentId,
          expiryDate: exp,
        });
      }
      if ((!typeFilter || typeFilter === 'PE') && r.peToken) {
        options.push({
          displayName: `${r.instrumentName} ${expStr} ${sp.toLocaleString()} PE`.trim(),
          instrumentToken: r.peToken,
          strikePrice: sp,
          optionType: 'PE',
          strikeId: r.strikeId,
          optionInstrumentId: r.optionInstrumentId,
          expiryDate: exp,
        });
      }
    }
    res.json({ options });
  } catch (err) {
    console.error('[option-instruments/search]', err);
    res.status(500).json({ error: 'Failed to search options' });
  }
});

/* ─── GET /api/option-instruments — public list (with expires) ───────────── */
router.get('/', async (req, res) => {
  try {
    const rows = await query(`SELECT ${FIELDS} FROM option_instruments ORDER BY is_mcx ASC, name ASC`);
    const expRows = await query(
      `SELECT id, option_instrument_id AS optionInstrumentId, expiry_date AS expiryDate, future_token AS futureToken FROM option_instrument_expires ORDER BY option_instrument_id, expiry_date`
    );
    const toDateOnly = (v) => {
      if (!v) return v;
      const d = v instanceof Date ? v : new Date(String(v).split('T')[0]);
      return isNaN(d.getTime()) ? (String(v).split('T')[0] || v) : d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    };
    const expiresByInstrument = {};
    for (const e of expRows) {
      const id = e.optionInstrumentId;
      if (!expiresByInstrument[id]) expiresByInstrument[id] = [];
      expiresByInstrument[id].push({ id: e.id, expiryDate: toDateOnly(e.expiryDate), futureToken: e.futureToken || null });
    }
    const instruments = rows.map((r) => sanitizeName({ ...r, expires: expiresByInstrument[r.id] || [] }));
    res.json({ instruments });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch option instruments' });
  }
});

/* ─── POST /api/option-instruments/cleanup-expired — remove expired expiries + future tokens (admin) ─── */
router.post('/cleanup-expired', requireAdmin, async (req, res) => {
  try {
    const instrumentId = req.body?.instrumentId ?? req.query?.instrumentId ?? null;
    const { cleanupExpiredExpiries } = await import('../lib/optionInstrumentMaintain.js');
    const report = await cleanupExpiredExpiries({ instrumentId });
    res.json({
      ok: true,
      message:
        report.cleaned === 0
          ? 'No expired expiries found.'
          : `Removed ${report.cleaned} expired expiry/expiries` +
            (report.closedPositions ? ` (closed ${report.closedPositions} open position(s))` : ''),
      ...report,
    });
  } catch (err) {
    console.error('[option-instruments/cleanup-expired]', err);
    res.status(500).json({ error: err.message || 'Failed to cleanup expired expiries' });
  }
});

/* ─── GET /api/option-instruments/:id/sell-margin?lots=&price=&optionType= ─── */
router.get('/:id/sell-margin', async (req, res) => {
  try {
    const instrumentId = req.params.id;
    const lots = parseNum(req.query.lots);
    const price = parseNum(req.query.price);
    const rawOptionType = req.query.optionType;

    if (lots == null || lots <= 0 || price == null || price <= 0) {
      return res.status(400).json({ error: 'lots and price are required and must be positive' });
    }

    const instRows = await query(
      `SELECT id, lot_size AS lotSize, option_lot_size AS optionLotSize, future_lot_size AS futureLotSize,
              sell_margin_atm AS sellMarginAtm, is_mcx AS isMcx, is_future AS isFuture,
              leverage_intraday AS leverageIntraday, leverage_carry AS leverageCarry
       FROM option_instruments WHERE id = ?`,
      [instrumentId]
    );
    if (!instRows || instRows.length === 0) {
      return res.status(404).json({ error: 'Option instrument not found' });
    }
    const inst = instRows[0];
    const { resolveMarginOptionType } = await import('../lib/leverage.js');
    const optionType = resolveMarginOptionType(rawOptionType, inst);
    const lotSize = resolveOptionInstrumentLotSize(inst, optionType);
    const { resolveShortOptionType } = await import('../lib/optionShortMargin.js');
    const effectiveOptionType = resolveShortOptionType(optionType, inst);
    const turnover = price * lots * lotSize;
    const segment = (await import('../lib/leverage.js')).resolveTradingSegment({
      isMcx: !!inst.isMcx,
      isFuture: !!inst.isFuture,
      optionType: effectiveOptionType,
    });
    const userId = optionalUserId(req);

    const { calculateOptionTransactionCharges } = await import('../lib/tradingTaxes.js');
    const charges = await calculateOptionTransactionCharges(turnover, 'sell', { userId, segment });

    const { computeOptionShortMarginRequirement, getOptionSellFixedMargins } = await import('../lib/optionShortMargin.js');
    const productType = String(req.query.productType || 'intraday').toLowerCase() === 'carry' ? 'carry' : 'intraday';
    const calc = await computeOptionShortMarginRequirement({
      inst,
      optionType: effectiveOptionType,
      lots,
      price,
      lotSize,
      chargesTotal: charges.total,
      productType,
      userId,
    });
    const fixedMargins = await getOptionSellFixedMargins();

    const payload = {
      margin: Math.round(calc.marginPortion * 100) / 100,
      grossMargin: Math.round(calc.grossMargin * 100) / 100,
      leverage: calc.leverage,
      brokerage: charges.brokerage,
      otherTaxes: charges.otherTaxes,
      totalRequired: Math.round(calc.totalRequired * 100) / 100,
      sellMarginAtm: Number(inst.sellMarginAtm) || 0,
      perLotFixed: calc.perLotFixed,
      marginMode: calc.marginMode,
      productType: calc.productType,
      optionSellIntradayMargin: fixedMargins.intraday,
      optionSellCarryMargin: fixedMargins.carry,
      optionType: calc.resolvedOptionType,
      lots,
      price,
      lotSize,
    };
    if (userId) {
      const { enrichMarginPreview } = await import('../lib/bonusWallet.js');
      return res.json(await enrichMarginPreview(userId, payload));
    }
    res.json(payload);
  } catch (err) {
    console.error('[option-instruments/sell-margin]', err);
    res.status(500).json({ error: err.message || 'Failed to compute sell margin' });
  }
});

/* ─── GET /api/option-instruments/:id/buy-margin?lots=&price=&optionType= - buy margin with leverage ─── */
router.get('/:id/buy-margin', async (req, res) => {
  try {
    const instrumentId = req.params.id;
    const lots = parseNum(req.query.lots);
    const price = parseNum(req.query.price);
    const rawOptionType = req.query.optionType;

    if (lots == null || lots <= 0 || price == null || price <= 0) {
      return res.status(400).json({ error: 'lots and price are required and must be positive' });
    }

    const instRows = await query(
      `SELECT id, lot_size AS lotSize, option_lot_size AS optionLotSize, future_lot_size AS futureLotSize,
              is_mcx AS isMcx, is_future AS isFuture,
              leverage_intraday AS leverageIntraday, leverage_carry AS leverageCarry
       FROM option_instruments WHERE id = ?`,
      [instrumentId]
    );
    if (!instRows || instRows.length === 0) {
      return res.status(404).json({ error: 'Option instrument not found' });
    }
    const inst = instRows[0];
    const { resolveMarginOptionType } = await import('../lib/leverage.js');
    const optionType = resolveMarginOptionType(rawOptionType, inst);
    const lotSize = resolveOptionInstrumentLotSize(inst, optionType);
    const turnover = lots * lotSize * price;

    const { computeBuyMarginRequirement, resolveTradingSegment } = await import('../lib/leverage.js');
    const segment = resolveTradingSegment({
      isMcx: !!inst.isMcx,
      isFuture: !!inst.isFuture,
      optionType,
    });
    const userId = optionalUserId(req);
    const { calculateOptionTransactionCharges } = await import('../lib/tradingTaxes.js');
    const charges = await calculateOptionTransactionCharges(turnover, 'buy', { userId, segment });
    const { leverage, marginPortion, totalRequired } = await computeBuyMarginRequirement({
      grossExposure: turnover,
      segment,
      userId,
      charges: charges.total,
      instrument: inst,
      optionType,
    });

    const payload = {
      turnover: Math.round(turnover * 100) / 100,
      margin: Math.round(marginPortion * 100) / 100,
      leverage,
      brokerage: charges.brokerage,
      otherTaxes: charges.otherTaxes,
      totalRequired: Math.round(totalRequired * 100) / 100,
      lots,
      price,
      lotSize,
    };
    if (userId) {
      const { enrichMarginPreview } = await import('../lib/bonusWallet.js');
      return res.json(await enrichMarginPreview(userId, payload));
    }
    res.json(payload);
  } catch (err) {
    console.error('[option-instruments/buy-margin]', err);
    res.status(500).json({ error: err.message || 'Failed to compute buy margin' });
  }
});

/* ─── POST /api/option-instruments — create (admin) ───────── */
router.post('/', requireAdmin, (req, res) => {
  upload.single('logo')(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message });
    try {
      const is_mcx = req.body.is_mcx === '1' || req.body.is_mcx === true || req.body.is_mcx === 'true';
      const is_future = req.body.is_future === '1' || req.body.is_future === true || req.body.is_future === 'true';
      let name = (req.body.name || '').trim();
      if (name.length >= 2 && name.endsWith('0') && !/\d/.test(name[name.length - 2])) name = name.slice(0, -1);
      const exchange = is_mcx ? 'MCX' : (name.toUpperCase().includes('SENSEX') || name.toUpperCase().includes('BANKEX') ? 'BFO' : 'NFO');
      const kite_search_name = (req.body.kite_search_name || '').trim() || null;
      const lot_size = parseNum(req.body.lot_size);
      const option_lot_size = parseNum(req.body.option_lot_size ?? req.body.optionLotSize);
      const future_lot_size = parseNum(req.body.future_lot_size ?? req.body.futureLotSize);
      const min_lots = parseNum(req.body.min_lots);
      const spread_deviation = parseNum(req.body.spread_deviation ?? req.body.spreadDeviation);
      if (!name) return res.status(400).json({ error: 'Name is required' });
      let lotSizeVal;
      let optionLotVal = null;
      let futureLotVal = null;
      if (!is_mcx && !is_future) {
        if (option_lot_size == null || option_lot_size <= 0) {
          return res.status(400).json({ error: 'Option lot size (CE/PE) is required and must be > 0' });
        }
        if (future_lot_size == null || future_lot_size <= 0) {
          return res.status(400).json({ error: 'Index/Future lot size is required and must be > 0' });
        }
        optionLotVal = option_lot_size;
        futureLotVal = future_lot_size;
        lotSizeVal = option_lot_size;
      } else {
        if (lot_size == null || lot_size <= 0) return res.status(400).json({ error: 'Lot size is required and must be > 0' });
        lotSizeVal = lot_size;
      }
      const minLotsVal = min_lots != null && min_lots > 0 ? min_lots : 1;
      const spreadVal = resolveInstrumentSpreadVal({ is_mcx, is_future, spread_deviation });
      const optionSpreadPercent = parseOptionalSpreadField(req.body.option_spread_percent ?? req.body.optionSpreadPercent);
      const optionSpreadCapRs = parseOptionalSpreadField(req.body.option_spread_cap_rs ?? req.body.optionSpreadCapRs);

      let instrument_token = null;
      const step_range = is_future ? 0 : parseNum(req.body.step_range);
      if (!is_future && (step_range == null || step_range <= 0)) return res.status(400).json({ error: 'Step range is required and must be > 0' });
      const strike_step = !is_future ? parseNum(req.body.strike_step ?? req.body.strikeStep) : null;
      if (!is_future && strike_step != null && strike_step <= 0) {
        return res.status(400).json({ error: 'Strike step must be > 0 when provided' });
      }
      const sell_margin_atm = is_future ? 0 : parseNum(req.body.sell_margin_atm);
      if (!is_future && (sell_margin_atm == null || sell_margin_atm < 0)) return res.status(400).json({ error: 'Sell margin at ATM is required' });
      const increase_per_step = is_future ? 0 : parseNum(req.body.increase_per_step);
      if (!is_future && (increase_per_step == null || increase_per_step < 0)) return res.status(400).json({ error: 'Increase per step is required' });
      if (!is_mcx && !is_future) {
        const tok = (req.body.instrument_token || '').trim();
        if (!tok) return res.status(400).json({ error: 'Instrument token is required for index options' });
        instrument_token = tok;
      }

      let logo_url = null;
      if (req.file) logo_url = `/uploads/option_instruments/${req.file.filename}`;

      let mcxLev;
      let maintainRules;
      try {
        mcxLev = parseInstrumentLeverageFields(req.body, { is_mcx, is_future });
        maintainRules = parseMaintainRules(req.body, { is_future });
      } catch (e) {
        return res.status(e.status || 400).json({ error: e.message });
      }

      const insertResult = await query(
        `INSERT INTO option_instruments (name, kite_search_name, logo_url, lot_size, option_lot_size, future_lot_size, min_lots, spread_deviation, option_spread_percent, option_spread_cap_rs, is_mcx, exchange, is_future, instrument_token, step_range, strike_step, max_expiries, strike_count, futures_auto_renew, sell_margin_atm, increase_per_step, leverage_intraday, leverage_carry, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [name, kite_search_name, logo_url, lotSizeVal, optionLotVal, futureLotVal, minLotsVal, spreadVal, optionSpreadPercent, optionSpreadCapRs, is_mcx ? 1 : 0, exchange, is_future ? 1 : 0, instrument_token, step_range, strike_step, maintainRules.maxExpiries, maintainRules.strikeCount, maintainRules.futuresAutoRenew, sell_margin_atm, increase_per_step, mcxLev.leverage_intraday, mcxLev.leverage_carry]
      );
      const newInstId = insertResult.insertId;

      const expiryDateRaw = (req.body.expiryDate || '').trim();
      if (expiryDateRaw) {
        const expiryDate = expiryDateRaw.split('T')[0];
        try {
          await query(
            'INSERT INTO option_instrument_expires (option_instrument_id, expiry_date) VALUES (?, ?)',
            [newInstId, expiryDate]
          );
        } catch (err) {
          console.error('Failed to auto-create expiry date during create:', err);
        }
      }

      const [row] = await query(`SELECT ${FIELDS} FROM option_instruments WHERE id = ?`, [newInstId]);
      res.status(201).json({ instrument: sanitizeName(row) });
    } catch (err) {
      console.error('Create option instrument error:', err);
      res.status(500).json({ error: err.message || 'Failed to create' });
    }
  });
});

/* ─── PATCH /api/option-instruments/:id/toggle (admin) ────── */
router.patch('/:id/toggle', requireAdmin, async (req, res) => {
  try {
    await query('UPDATE option_instruments SET is_active = NOT is_active WHERE id = ?', [req.params.id]);
    const rows = await query(`SELECT ${FIELDS} FROM option_instruments WHERE id = ?`, [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    res.json({ instrument: sanitizeName(rows[0]) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to toggle' });
  }
});

/* ─── PATCH /api/option-instruments/:id — update (admin) ──── */
router.patch('/:id', requireAdmin, (req, res) => {
  upload.single('logo')(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message });
    try {
      const id = req.params.id;
      const is_mcx = req.body.is_mcx === '1' || req.body.is_mcx === true || req.body.is_mcx === 'true';
      const is_future = req.body.is_future === '1' || req.body.is_future === true || req.body.is_future === 'true';
      let name = (req.body.name || '').trim();
      if (name.length >= 2 && name.endsWith('0') && !/\d/.test(name[name.length - 2])) name = name.slice(0, -1);
      const exchange = is_mcx ? 'MCX' : (name.toUpperCase().includes('SENSEX') || name.toUpperCase().includes('BANKEX') ? 'BFO' : 'NFO');
      const lot_size = parseNum(req.body.lot_size);
      const option_lot_size = parseNum(req.body.option_lot_size ?? req.body.optionLotSize);
      const future_lot_size = parseNum(req.body.future_lot_size ?? req.body.futureLotSize);
      const min_lots = parseNum(req.body.min_lots);
      const spread_deviation = parseNum(req.body.spread_deviation ?? req.body.spreadDeviation);
      if (!name) return res.status(400).json({ error: 'Name is required' });
      let lotSizeVal;
      let optionLotVal = null;
      let futureLotVal = null;
      if (!is_mcx && !is_future) {
        if (option_lot_size == null || option_lot_size <= 0) {
          return res.status(400).json({ error: 'Option lot size (CE/PE) must be > 0' });
        }
        if (future_lot_size == null || future_lot_size <= 0) {
          return res.status(400).json({ error: 'Index/Future lot size must be > 0' });
        }
        optionLotVal = option_lot_size;
        futureLotVal = future_lot_size;
        lotSizeVal = option_lot_size;
      } else {
        if (lot_size == null || lot_size <= 0) return res.status(400).json({ error: 'Lot size must be > 0' });
        lotSizeVal = lot_size;
      }
      const minLotsVal = min_lots != null && min_lots > 0 ? min_lots : 1;
      const spreadVal = resolveInstrumentSpreadVal({ is_mcx, is_future, spread_deviation });
      const optionSpreadPercent = parseOptionalSpreadField(req.body.option_spread_percent ?? req.body.optionSpreadPercent);
      const optionSpreadCapRs = parseOptionalSpreadField(req.body.option_spread_cap_rs ?? req.body.optionSpreadCapRs);

      let instrument_token = null;
      const step_range = is_future ? 0 : parseNum(req.body.step_range);
      if (!is_future && (step_range == null || step_range <= 0)) return res.status(400).json({ error: 'Step range is required and must be > 0' });
      const strike_step = !is_future ? parseNum(req.body.strike_step ?? req.body.strikeStep) : null;
      if (!is_future && strike_step != null && strike_step <= 0) {
        return res.status(400).json({ error: 'Strike step must be > 0 when provided' });
      }
      const sell_margin_atm = is_future ? 0 : parseNum(req.body.sell_margin_atm);
      if (!is_future && (sell_margin_atm == null || sell_margin_atm < 0)) return res.status(400).json({ error: 'Sell margin at ATM is required' });
      const increase_per_step = is_future ? 0 : parseNum(req.body.increase_per_step);
      if (!is_future && (increase_per_step == null || increase_per_step < 0)) return res.status(400).json({ error: 'Increase per step is required' });
      if (!is_mcx && !is_future) {
        const tok = (req.body.instrument_token || '').trim();
        if (!tok) return res.status(400).json({ error: 'Instrument token is required for index options' });
        instrument_token = tok;
      }

      const kite_search_name = (req.body.kite_search_name || '').trim() || null;
      let mcxLev;
      let maintainRules;
      try {
        mcxLev = parseInstrumentLeverageFields(req.body, { is_mcx, is_future });
        maintainRules = parseMaintainRules(req.body, { is_future });
      } catch (e) {
        return res.status(e.status || 400).json({ error: e.message });
      }
      const updates = ['name = ?', 'kite_search_name = ?', 'lot_size = ?', 'option_lot_size = ?', 'future_lot_size = ?', 'min_lots = ?', 'spread_deviation = ?', 'option_spread_percent = ?', 'option_spread_cap_rs = ?', 'is_mcx = ?', 'exchange = ?', 'is_future = ?', 'instrument_token = ?', 'step_range = ?', 'strike_step = ?', 'max_expiries = ?', 'strike_count = ?', 'futures_auto_renew = ?', 'sell_margin_atm = ?', 'increase_per_step = ?', 'leverage_intraday = ?', 'leverage_carry = ?'];
      const params = [name, kite_search_name, lotSizeVal, optionLotVal, futureLotVal, minLotsVal, spreadVal, optionSpreadPercent, optionSpreadCapRs, is_mcx ? 1 : 0, exchange, is_future ? 1 : 0, instrument_token, step_range, strike_step, maintainRules.maxExpiries, maintainRules.strikeCount, maintainRules.futuresAutoRenew, sell_margin_atm, increase_per_step, mcxLev.leverage_intraday, mcxLev.leverage_carry];

      if (req.file) {
        updates.push('logo_url = ?');
        params.push(`/uploads/option_instruments/${req.file.filename}`);
      }
      params.push(id);
      await query(`UPDATE option_instruments SET ${updates.join(', ')} WHERE id = ?`, params);
      const rows = await query(`SELECT ${FIELDS} FROM option_instruments WHERE id = ?`, [id]);
      res.json({ instrument: sanitizeName(rows[0]) });
    } catch (err) {
      res.status(500).json({ error: err.message || 'Failed to update' });
    }
  });
});

/* ─── DELETE /api/option-instruments/:id (admin) ───────────── */
router.delete('/:id', requireAdmin, async (req, res) => {
  try {
    await query('DELETE FROM option_instruments WHERE id = ?', [req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete' });
  }
});

/* ─── GET /api/option-instruments/:id/next-expiry — find next Kite expiry (admin) ────── */
router.get('/:id/next-expiry', requireAdmin, async (req, res) => {
  try {
    const instrumentId = req.params.id;
    const [inst] = await query(
      `SELECT id, name, kite_search_name, is_mcx, exchange, is_future, strike_step AS strikeStep FROM option_instruments WHERE id = ?`,
      [instrumentId]
    );
    if (!inst) return res.status(404).json({ error: 'Option instrument not found' });
    if (inst.is_mcx || inst.is_future) {
      return res.status(400).json({ error: 'Quick expiry setup is only for NFO/BFO index options' });
    }

    const expRows = await query(
      'SELECT expiry_date AS expiryDate FROM option_instrument_expires WHERE option_instrument_id = ?',
      [instrumentId]
    );
    const existingDates = expRows.map((r) => toDateOnly(r.expiryDate));
    const { csvText, fromCache } = await loadKiteInstrumentsCsv();
    const allAvailable = collectKiteOptionExpiryDates(inst, csvText);
    const expiryDate = findNextExpiryDate(inst, csvText, existingDates);

    if (!expiryDate) {
      return res.json({
        expiryDate: null,
        allAvailable,
        existingDates,
        strikeStep: inst.strikeStep,
        fromCache,
        message: 'No upcoming expiry found in Kite instruments that is not already added',
      });
    }

    res.json({
      expiryDate,
      allAvailable,
      existingDates,
      strikeStep: inst.strikeStep,
      fromCache,
    });
  } catch (err) {
    const status = err.status || 500;
    if (status >= 500) console.error('Next expiry error:', err);
    res.status(status).json({ error: err.message || 'Failed to find next expiry' });
  }
});

/* ─── POST /api/option-instruments/:id/expires/quick-setup — expiry + strikes + sync (admin) ────── */
router.post('/:id/expires/quick-setup', requireAdmin, async (req, res) => {
  try {
    const instrumentId = req.params.id;
    const { startPrice, endPrice, expiryDate: expiryDateOverride } = req.body;

    const [inst] = await query(
      `SELECT id, name, kite_search_name, is_mcx, exchange, is_future, strike_step AS strikeStep FROM option_instruments WHERE id = ?`,
      [instrumentId]
    );
    if (!inst) return res.status(404).json({ error: 'Option instrument not found' });
    if (inst.is_mcx || inst.is_future) {
      return res.status(400).json({ error: 'Quick expiry setup is only for NFO/BFO index options' });
    }

    const stepVal = parseNum(inst.strikeStep);
    if (stepVal == null || stepVal <= 0) {
      return res.status(400).json({ error: 'Save strike step on the instrument first (Edit instrument → Strike generation step)' });
    }

    const start = parseNum(startPrice);
    const end = parseNum(endPrice);
    if (start == null || end == null || start <= 0 || end <= 0) {
      return res.status(400).json({ error: 'Valid start and end strike prices are required' });
    }
    if (start > end) return res.status(400).json({ error: 'Start strike must be <= end strike' });

    const expRows = await query(
      'SELECT expiry_date AS expiryDate FROM option_instrument_expires WHERE option_instrument_id = ?',
      [instrumentId]
    );
    const existingDates = expRows.map((r) => toDateOnly(r.expiryDate));

    const { csvText, fromCache } = await loadKiteInstrumentsCsv();
    let expiryDate = (expiryDateOverride || '').trim().split('T')[0];
    if (!expiryDate) {
      expiryDate = findNextExpiryDate(inst, csvText, existingDates);
    }
    if (!expiryDate) {
      return res.status(400).json({ error: 'No upcoming expiry found. Use Fetch next expiry or add manually.' });
    }
    if (existingDates.includes(expiryDate)) {
      return res.status(400).json({ error: `Expiry ${expiryDate} already exists` });
    }

    await query(
      'INSERT INTO option_instrument_expires (option_instrument_id, expiry_date) VALUES (?, ?)',
      [instrumentId, expiryDate]
    );
    const [expireRow] = await query(
      'SELECT id, option_instrument_id AS optionInstrumentId, expiry_date AS expiryDate, future_token AS futureToken FROM option_instrument_expires WHERE option_instrument_id = ? ORDER BY id DESC LIMIT 1',
      [instrumentId]
    );
    const expireId = expireRow.id;

    const strikesToInsert = generateStrikePrices(start, end, stepVal);
    let strikesCreated = 0;
    for (const sp of strikesToInsert) {
      try {
        await query(
          'INSERT INTO option_instrument_strikes (option_instrument_expire_id, strike_price) VALUES (?, ?)',
          [expireId, sp]
        );
        strikesCreated++;
      } catch (e) {
        if (e.code !== 'ER_DUP_ENTRY') throw e;
      }
    }

    const syncResult = await syncStrikeTokensForExpiry(inst, expireId, expiryDate, csvText);
    const expire = {
      ...expireRow,
      expiryDate: toDateOnly(expireRow.expiryDate),
      futureToken: syncResult.matchedFutureToken || expireRow.futureToken || null,
    };

    res.status(201).json({
      expire,
      strikes: syncResult.strikes,
      strikesCreated,
      tokensUpdated: syncResult.updated,
      fromCache,
      message: `Created expiry ${expiryDate}, ${strikesCreated} strikes, synced tokens for ${syncResult.updated} strikes`,
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: 'This expiry date already exists' });
    const status = err.status || 500;
    if (status >= 500) console.error('Quick setup error:', err);
    res.status(status).json({ error: err.message || 'Failed to quick-setup expiry' });
  }
});

/* ─── POST /api/option-instruments/:id/expires — add expiry (admin) ────── */
router.post('/:id/expires', requireAdmin, async (req, res) => {
  try {
    const instrumentId = req.params.id;
    const raw = (req.body.expiryDate || req.body.expiry_date || '').trim();
    if (!raw) return res.status(400).json({ error: 'Expiry date is required' });
    const expiryDate = raw.split('T')[0];
    const [yr, mo, day] = expiryDate.split('-').map(Number);
    if (!yr || !mo || !day || yr < 2000 || mo < 1 || mo > 12 || day < 1 || day > 31) {
      return res.status(400).json({ error: 'Invalid expiry date format (use YYYY-MM-DD)' });
    }
    const [existing] = await query('SELECT id FROM option_instruments WHERE id = ?', [instrumentId]);
    if (!existing) return res.status(404).json({ error: 'Option instrument not found' });
    await query(
      'INSERT INTO option_instrument_expires (option_instrument_id, expiry_date) VALUES (?, ?)',
      [instrumentId, expiryDate]
    );
    const [row] = await query(
      'SELECT id, option_instrument_id AS optionInstrumentId, expiry_date AS expiryDate, future_token AS futureToken FROM option_instrument_expires WHERE option_instrument_id = ? ORDER BY id DESC LIMIT 1',
      [instrumentId]
    );
    const toDateOnly = (v) => {
      if (!v) return v;
      const d = v instanceof Date ? v : new Date(String(v).split('T')[0]);
      return isNaN(d.getTime()) ? (String(v).split('T')[0] || v) : d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    };
    if (row) row.expiryDate = toDateOnly(row.expiryDate);
    res.status(201).json({ expire: row });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: 'This expiry date already exists' });
    res.status(500).json({ error: err.message || 'Failed to add expiry' });
  }
});

/* ─── PATCH /api/option-instruments/:id/expires/:expireId (admin) ────── */
router.patch('/:id/expires/:expireId', requireAdmin, async (req, res) => {
  try {
    const { id: instrumentId, expireId } = req.params;
    const { futureToken } = req.body;
    const [exp] = await query(
      'SELECT id FROM option_instrument_expires WHERE id = ? AND option_instrument_id = ?',
      [expireId, instrumentId]
    );
    if (!exp) return res.status(404).json({ error: 'Expiry not found' });

    const tokenVal = futureToken !== undefined ? (String(futureToken || '').trim() || null) : undefined;
    if (tokenVal !== undefined) {
      await query(
        'UPDATE option_instrument_expires SET future_token = ? WHERE id = ?',
        [tokenVal, expireId]
      );
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to update expiry' });
  }
});

/* ─── DELETE /api/option-instruments/:id/expires/:expireId (admin) ────── */
router.delete('/:id/expires/:expireId', requireAdmin, async (req, res) => {
  try {
    const { id: instrumentId, expireId } = req.params;
    const [exp] = await query(
      'SELECT id, future_token AS futureToken FROM option_instrument_expires WHERE id = ? AND option_instrument_id = ?',
      [expireId, instrumentId]
    );
    if (!exp) return res.status(404).json({ error: 'Expiry not found' });

    const strikeRows = await query(
      'SELECT id FROM option_instrument_strikes WHERE option_instrument_expire_id = ?',
      [expireId]
    );
    const strikeIds = (strikeRows || []).map((r) => r.id);
    const cleanup = await closePositionsForStrikes(strikeIds, { reason: 'Expiry deleted' });

    // Also close any open positions for the future token associated with this expiry
    if (exp.futureToken) {
      const openFuturePositions = await query(
        `SELECT id, user_id AS userId, display_name AS displayName, lots, side
         FROM option_positions
         WHERE option_instrument_id = ? AND instrument_token = ? AND status = 'open'`,
        [instrumentId, exp.futureToken]
      );
      if (openFuturePositions.length > 0) {
        await query(
          `UPDATE option_positions
           SET lots = 0, status = 'closed', updated_at = CURRENT_TIMESTAMP
           WHERE option_instrument_id = ? AND instrument_token = ? AND status = 'open'`,
          [instrumentId, exp.futureToken]
        );
        for (const pos of openFuturePositions) {
          const lots = Number(pos.lots) || 0;
          const desc = `Expiry deleted. ${pos.displayName} — ${lots} lot(s) ${pos.side} marked closed (contract no longer available).`;
          await query(
            `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
             VALUES (?, 'option_close', ?, ?, 0, 'option_position', ?)`,
            [pos.userId, 'Position closed (expiry removed)', desc, pos.id]
          );
        }
        cleanup.closedPositions = (cleanup.closedPositions || 0) + openFuturePositions.length;
      }
    }

    await query('DELETE FROM option_instrument_strikes WHERE option_instrument_expire_id = ?', [expireId]);
    await query('DELETE FROM option_instrument_expires WHERE id = ? AND option_instrument_id = ?', [
      expireId,
      instrumentId,
    ]);
    res.json({ ok: true, cleanup });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete expiry' });
  }
});

/* ─── GET /api/option-instruments/:id/option-chain?expireId=X (public) ────── */
router.get('/:id/option-chain', async (req, res) => {
  try {
    const { id: instrumentId } = req.params;
    const expireId = req.query.expireId;
    if (!expireId) return res.status(400).json({ error: 'expireId query param required' });
    const [exp] = await query('SELECT id FROM option_instrument_expires WHERE id = ? AND option_instrument_id = ?', [expireId, instrumentId]);
    if (!exp) return res.status(404).json({ error: 'Expiry not found' });
    const rows = await query(
      'SELECT id, option_instrument_expire_id AS expireId, strike_price AS strikePrice, ce_token AS ceToken, pe_token AS peToken FROM option_instrument_strikes WHERE option_instrument_expire_id = ? ORDER BY strike_price ASC',
      [expireId]
    );
    res.json({ strikes: rows });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to fetch option chain' });
  }
});

/* ─── GET /api/option-instruments/:id/strikes?expireId=X (admin) ────── */
router.get('/:id/strikes', requireAdmin, async (req, res) => {
  try {
    const { id: instrumentId } = req.params;
    const expireId = req.query.expireId;
    if (!expireId) return res.status(400).json({ error: 'expireId query param required' });
    const [exp] = await query('SELECT id FROM option_instrument_expires WHERE id = ? AND option_instrument_id = ?', [expireId, instrumentId]);
    if (!exp) return res.status(404).json({ error: 'Expiry not found' });
    const rows = await query(
      'SELECT id, option_instrument_expire_id AS expireId, strike_price AS strikePrice, ce_token AS ceToken, pe_token AS peToken FROM option_instrument_strikes WHERE option_instrument_expire_id = ? ORDER BY strike_price ASC',
      [expireId]
    );
    res.json({ strikes: rows });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to fetch strikes' });
  }
});

/* ─── POST /api/option-instruments/:id/strikes — add single or bulk (admin) ────── */
router.post('/:id/strikes', requireAdmin, async (req, res) => {
  try {
    const { id: instrumentId } = req.params;
    const { expireId, strikePrice, startPrice, endPrice, step } = req.body;
    if (!expireId) return res.status(400).json({ error: 'expireId is required' });
    const [exp] = await query('SELECT id FROM option_instrument_expires WHERE id = ? AND option_instrument_id = ?', [expireId, instrumentId]);
    if (!exp) return res.status(404).json({ error: 'Expiry not found' });

    let strikesToInsert = [];
    if (strikePrice != null && strikePrice !== '') {
      const sp = parseNum(strikePrice);
      if (sp == null || sp <= 0) return res.status(400).json({ error: 'Invalid strike price' });
      strikesToInsert = [sp];
    } else if (startPrice != null && endPrice != null && step != null) {
      const start = parseNum(startPrice);
      const end = parseNum(endPrice);
      const stepVal = parseNum(step);
      if (start == null || end == null || stepVal == null || stepVal <= 0) return res.status(400).json({ error: 'Invalid start/end/step for bulk generate' });
      if (start > end) return res.status(400).json({ error: 'Start price must be <= end price' });
      for (let p = start; p <= end; p += stepVal) strikesToInsert.push(Math.round(p * 100) / 100);
    } else return res.status(400).json({ error: 'Provide strikePrice for single, or startPrice/endPrice/step for bulk' });

    for (const sp of strikesToInsert) {
      try {
        await query('INSERT INTO option_instrument_strikes (option_instrument_expire_id, strike_price) VALUES (?, ?)', [expireId, sp]);
      } catch (e) {
        if (e.code === 'ER_DUP_ENTRY') continue;
        throw e;
      }
    }
    const rows = await query('SELECT id, option_instrument_expire_id AS expireId, strike_price AS strikePrice, ce_token AS ceToken, pe_token AS peToken FROM option_instrument_strikes WHERE option_instrument_expire_id = ? ORDER BY strike_price ASC', [expireId]);
    res.status(201).json({ strikes: rows });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to add strikes' });
  }
});

/* ─── POST /api/option-instruments/:id/strikes/import-tokens (admin) ────── */
router.post('/:id/strikes/import-tokens', requireAdmin, async (req, res) => {
  try {
    const { id: instrumentId } = req.params;
    const { expireId, tokens } = req.body;
    if (!expireId || !Array.isArray(tokens)) return res.status(400).json({ error: 'expireId and tokens array required' });
    const [exp] = await query('SELECT id FROM option_instrument_expires WHERE id = ? AND option_instrument_id = ?', [expireId, instrumentId]);
    if (!exp) return res.status(404).json({ error: 'Expiry not found' });

    for (const t of tokens) {
      const strikePrice = parseNum(t.strike);
      const tok = t.instrument_token != null ? String(t.instrument_token).trim() : null;
      const type = (t.type || '').toUpperCase();
      if (strikePrice == null || strikePrice <= 0 || !tok || (type !== 'CE' && type !== 'PE')) continue;

      let [row] = await query('SELECT id FROM option_instrument_strikes WHERE option_instrument_expire_id = ? AND strike_price = ?', [expireId, strikePrice]);
      if (!row) {
        await query('INSERT INTO option_instrument_strikes (option_instrument_expire_id, strike_price) VALUES (?, ?)', [expireId, strikePrice]);
        [row] = await query('SELECT id FROM option_instrument_strikes WHERE option_instrument_expire_id = ? AND strike_price = ? ORDER BY id DESC LIMIT 1', [expireId, strikePrice]);
      }
      if (row) {
        if (type === 'CE') await query('UPDATE option_instrument_strikes SET ce_token = ? WHERE id = ?', [tok, row.id]);
        else await query('UPDATE option_instrument_strikes SET pe_token = ? WHERE id = ?', [tok, row.id]);
      }
    }
    const rows = await query('SELECT id, option_instrument_expire_id AS expireId, strike_price AS strikePrice, ce_token AS ceToken, pe_token AS peToken FROM option_instrument_strikes WHERE option_instrument_expire_id = ? ORDER BY strike_price ASC', [expireId]);
    res.json({ strikes: rows });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to import tokens' });
  }
});

/* ─── POST /api/option-instruments/:id/strikes/sync-tokens (admin) ────── */
/* Downloads Kite instruments CSV (cached if < 1 day old), matches by kite_search_name + expiry + strike, updates CE/PE tokens */
router.post('/:id/strikes/sync-tokens', requireAdmin, async (req, res) => {
  try {
    const { id: instrumentId } = req.params;
    const { expireId } = req.body;
    if (!expireId) return res.status(400).json({ error: 'expireId is required' });

    const [inst] = await query(
      `SELECT id, name, kite_search_name, is_mcx, exchange, is_future FROM option_instruments WHERE id = ?`,
      [instrumentId]
    );
    if (!inst) return res.status(404).json({ error: 'Option instrument not found' });

    const [exp] = await query(
      `SELECT e.id, e.expiry_date AS expiryDate FROM option_instrument_expires e WHERE e.id = ? AND e.option_instrument_id = ?`,
      [expireId, instrumentId]
    );
    if (!exp) return res.status(404).json({ error: 'Expiry not found' });

    const expiryDate = toDateOnly(exp.expiryDate);
    const { csvText, fromCache } = await loadKiteInstrumentsCsv();
    const syncResult = await syncStrikeTokensForExpiry(inst, expireId, expiryDate, csvText);
    res.json({ strikes: syncResult.strikes, updated: syncResult.updated, fromCache });
  } catch (err) {
    const status = err.status || 500;
    if (status >= 500) console.error('Sync tokens error:', err);
    res.status(status).json({ error: err.message || 'Failed to sync tokens' });
  }
});

/* ─── PATCH /api/option-instruments/:id/strikes/:strikeId (admin) ────── */
router.patch('/:id/strikes/:strikeId', requireAdmin, async (req, res) => {
  try {
    const { id: instrumentId, strikeId } = req.params;
    const { ceToken, peToken } = req.body;
    const [strike] = await query(
      `SELECT s.id FROM option_instrument_strikes s
       JOIN option_instrument_expires e ON e.id = s.option_instrument_expire_id
       WHERE s.id = ? AND e.option_instrument_id = ?`,
      [strikeId, instrumentId]
    );
    if (!strike) return res.status(404).json({ error: 'Strike not found' });
    const updates = [];
    const params = [];
    if (ceToken !== undefined) { updates.push('ce_token = ?'); params.push((ceToken || '').trim() || null); }
    if (peToken !== undefined) { updates.push('pe_token = ?'); params.push((peToken || '').trim() || null); }
    if (updates.length === 0) return res.status(400).json({ error: 'Provide ceToken or peToken' });
    params.push(strikeId);
    await query(`UPDATE option_instrument_strikes SET ${updates.join(', ')} WHERE id = ?`, params);
    const [row] = await query('SELECT id, option_instrument_expire_id AS expireId, strike_price AS strikePrice, ce_token AS ceToken, pe_token AS peToken FROM option_instrument_strikes WHERE id = ?', [strikeId]);
    res.json({ strike: row });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to update strike' });
  }
});

/* ─── DELETE /api/option-instruments/:id/strikes/:strikeId (admin) ────── */
router.delete('/:id/strikes/:strikeId', requireAdmin, async (req, res) => {
  try {
    const { id: instrumentId, strikeId } = req.params;
    const [strike] = await query(
      `SELECT s.id FROM option_instrument_strikes s
       JOIN option_instrument_expires e ON e.id = s.option_instrument_expire_id
       WHERE s.id = ? AND e.option_instrument_id = ?`,
      [strikeId, instrumentId]
    );
    if (!strike) return res.status(404).json({ error: 'Strike not found' });

    const cleanup = await closePositionsForStrikes([Number(strikeId)], { reason: 'Strike deleted' });
    await query('DELETE FROM option_instrument_strikes WHERE id = ?', [strikeId]);
    res.json({ ok: true, cleanup });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to delete strike' });
  }
});

/* ─── POST /api/option-instruments/:id/sync-future-tokens (admin) ───── */
router.post('/:id/sync-future-tokens', requireAdmin, async (req, res) => {
  try {
    const { id: instrumentId } = req.params;
    const [inst] = await query(
      `SELECT id, name, kite_search_name, is_mcx, exchange, is_future FROM option_instruments WHERE id = ?`,
      [instrumentId]
    );
    if (!inst) return res.status(404).json({ error: 'Option instrument not found' });
    if (!inst.is_future) return res.status(400).json({ error: 'This instrument is not a Future instrument' });

    const expires = await query(
      `SELECT id, expiry_date AS expiryDate FROM option_instrument_expires WHERE option_instrument_id = ?`,
      [instrumentId]
    );
    if (expires.length === 0) {
      return res.status(400).json({ error: 'No expiry dates found. Please add an expiry date first.' });
    }

    const { csvText } = await loadKiteInstrumentsCsv();
    const { matchedCount } = await syncFutureTokensForInstrument(inst, expires, csvText);

    const reloadedExpires = await query(
      `SELECT id, option_instrument_id AS optionInstrumentId, expiry_date AS expiryDate, future_token AS futureToken FROM option_instrument_expires WHERE option_instrument_id = ?`,
      [instrumentId]
    );
    reloadedExpires.forEach((e) => {
      e.expiryDate = toDateOnly(e.expiryDate);
    });

    res.json({
      message: `Successfully synced ${matchedCount} future tokens out of ${expires.length} expiries.`,
      synced: matchedCount,
      expires: reloadedExpires,
    });
  } catch (err) {
    const status = err.status || 500;
    if (status >= 500) console.error('Sync future tokens error:', err);
    res.status(status).json({ error: err.message || 'Failed to sync future tokens' });
  }
});

export default router;
