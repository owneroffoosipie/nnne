import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import express from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import { createServer } from 'http';
import { Server } from 'socket.io';
import authRoutes from './routes/auth.js';
import adminRoutes from './routes/admin.js';
import kiteRoutes from './routes/kite.js';
import userRoutes from './routes/user.js';
import instrumentRoutes from './routes/instruments.js';
import optionInstrumentRoutes from './routes/optionInstruments.js';
import marketSearchRoutes from './routes/marketSearch.js';
import tubelightRoutes from './routes/tubelight.js';
import distributorAuthRoutes from './routes/distributorAuth.js';
import distributorRoutes from './routes/distributor.js';
import chatRoutes from './routes/chat.js';
import staffRoutes from './routes/staff.js';
import crmRoutes from './routes/crm.js';
import crmAdminRoutes from './routes/crmAdmin.js';
import websiteCrmAdminRoutes from './routes/websiteCrmAdmin.js';
import { getAllLtp, isTickServiceRunning, getLastError, setTokenMode, startTickService, stopTickService } from './tickEngine.js';
import { startGttService, stopGttService } from './gttService.js';
import { startPortfolioMonitorService, stopPortfolioMonitorService } from './portfolioMonitorService.js';
import { startCarryForwardMonitorService, stopCarryForwardMonitorService } from './carryForwardMonitorService.js';
import { startInstrumentMaintainMonitorService, stopInstrumentMaintainMonitorService } from './instrumentMaintainMonitorService.js';
import {
  startKiteTokenRenewalService,
  stopKiteTokenRenewalService,
  maybeSelfHealKiteTokenOnBoot,
  setKiteRenewalIo,
} from './kiteTokenRenewalService.js';
import chartRoutes from './routes/chart.js';
import cryptoInstrumentRoutes from './routes/cryptoInstruments.js';
import cryptoUserRoutes from './routes/cryptoUser.js';
import internationalUserRoutes from './routes/internationalUser.js';
import forexInstrumentRoutes from './routes/forexInstruments.js';
import comexInstrumentRoutes from './routes/comexInstruments.js';
import indicesInstrumentRoutes from './routes/indicesInstruments.js';
import usStocksInstrumentRoutes from './routes/usStocksInstruments.js';
import { startCryptoTickService, getAllCryptoLtp, isCryptoTickServiceRunning, getCryptoLastError, stopCryptoTickService, restartCryptoTickService } from './cryptoTickEngine.js';
import {
  startLseTickService,
  getAllInternationalLtp,
  isLseTickServiceRunning,
  getLseLastError,
  stopLseTickService,
  preloadInternationalLtpCache,
} from './lseTickEngine.js';
import {
  initChartEngine,
  subscribeChart,
  unsubscribeChart,
  unsubscribeAllForSocket,
} from './chartCandleEngine.js';
import {
  initLtpSubscriptionEngine,
  setLtpSubscriptions,
  getUnionSubscribedNumericTokens,
  unsubscribeAllLtpForSocket,
} from './ltpSubscriptionEngine.js';
import { APP_NAME } from './lib/branding.js';
import { initChatSocket } from './lib/chatSocket.js';
import { touchPresence, detachSocket, clearSocketPresence } from './lib/presence.js';
import { verifyChatJwt } from './lib/chatAuth.js';

const UPLOADS_DIR = path.resolve(__dirname, '../../uploads');

const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || 'change-me-in-production';
const FRONTEND_ORIGIN = process.env.FRONTEND_URL || 'http://localhost:3000';
const IS_PROD = process.env.NODE_ENV === 'production';

function isAllowedOrigin(origin) {
  if (!origin) return true;
  if (origin === FRONTEND_ORIGIN) return true;
  // Allow www ↔ non-www for production domain
  try {
    const allowed = new URL(FRONTEND_ORIGIN);
    const incoming = new URL(origin);
    if (
      allowed.protocol === incoming.protocol &&
      allowed.hostname.replace(/^www\./, '') === incoming.hostname.replace(/^www\./, '')
    ) {
      return true;
    }
  } catch {
    /* ignore malformed origin */
  }
  if (!IS_PROD) {
    return /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3})(:\d+)?$/.test(
      origin
    );
  }
  return false;
}

function resolveCorsOrigin(origin, callback) {
  if (isAllowedOrigin(origin)) {
    callback(null, origin || FRONTEND_ORIGIN);
    return;
  }
  // Deny without throwing — a thrown Error becomes HTTP 500 and breaks
  // same-origin /api calls proxied by nginx (they still send an Origin header).
  callback(null, false);
}

const app = express();
app.set('trust proxy', 1);

// CORS: handle preflight first so browser always gets headers
app.options('*', (req, res) => {
  const origin = req.headers.origin;
  if (isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin || FRONTEND_ORIGIN);
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Chat-Portal, X-API-Key');
  res.setHeader('Access-Control-Max-Age', '86400');
  res.sendStatus(204);
});

app.use(
  cors({
    origin: resolveCorsOrigin,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Chat-Portal', 'X-API-Key'],
    optionsSuccessStatus: 204,
  })
);
app.use(express.json());

// Serve uploaded files (logos, QR codes) publicly
app.use('/uploads', express.static(UPLOADS_DIR));

app.use('/api/auth', authRoutes);
app.use('/api/kite', kiteRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/user', userRoutes);
app.use('/api/instruments', instrumentRoutes);
app.use('/api/option-instruments', optionInstrumentRoutes);
app.use('/api/market', marketSearchRoutes);
app.use('/api/chart', chartRoutes);
app.use('/api/crypto-instruments', cryptoInstrumentRoutes);
app.use('/api/forex-instruments', forexInstrumentRoutes);
app.use('/api/comex-instruments', comexInstrumentRoutes);
app.use('/api/indices-instruments', indicesInstrumentRoutes);
app.use('/api/us-stocks-instruments', usStocksInstrumentRoutes);
app.use('/api/user/crypto', cryptoUserRoutes);
app.use('/api/user/market', internationalUserRoutes);
app.use('/api/tubelight', tubelightRoutes);
app.use('/api/distributor/auth', distributorAuthRoutes);
app.use('/api/distributor', distributorRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/crm/v1', crmRoutes);
app.use('/api/admin/crm', crmAdminRoutes);
app.use('/api/admin/website-crm', websiteCrmAdminRoutes);

// Public order-charges preview (brokerage + enabled taxes)
app.get('/api/settings/order-charges', async (req, res) => {
  try {
    const turnover = Number(req.query.turnover);
    const side = req.query.side === 'sell' ? 'sell' : 'buy';
    if (!Number.isFinite(turnover) || turnover <= 0) {
      return res.status(400).json({ error: 'turnover must be a positive number' });
    }
    let userId = null;
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
    if (token) {
      try {
        const payload = jwt.verify(token, JWT_SECRET);
        userId = payload.userId ?? null;
      } catch {
        userId = null;
      }
    }
    const { calculateOptionTransactionCharges } = await import('./lib/tradingTaxes.js');
    const { normalizeBrokerageSegment } = await import('./lib/brokerage.js');
    const segment = normalizeBrokerageSegment(req.query.segment || 'options');
    const charges = await calculateOptionTransactionCharges(turnover, side, { userId, segment });
    res.json(charges);
  } catch (err) {
    console.error('[settings/order-charges]', err);
    res.status(500).json({ error: err.message || 'Failed to calculate charges' });
  }
});

// Public settings — returns only safe keys (no auth required)
app.get('/api/settings', async (req, res) => {
  try {
    const { query } = await import('./db/index.js');
    const PUBLIC_KEYS = [
      'app_name', 'app_logo_url', 'app_logo_dark_url', 'app_type', 'brokerage_amount', 'brokerage_enabled',
      'option_transfer_multiplier', 'stocks_transfer_multiplier',
      'support_telegram', 'support_whatsapp', 'support_phone', 'support_email',
      'min_deposit_amount', 'min_withdraw_amount', 'min_free_margin_to_trade',
      'withdraw_timing_enabled', 'withdraw_allowed_start', 'withdraw_allowed_end',
      'leverage_stocks_intraday', 'leverage_stocks_carry',
      'leverage_options_intraday', 'leverage_options_carry',
      'leverage_futures_intraday', 'leverage_futures_carry',
      'leverage_nfo_index_intraday', 'leverage_nfo_index_carry',
      'leverage_mcx_intraday', 'leverage_mcx_carry',
      'leverage_forex_intraday', 'leverage_forex_carry',
      'leverage_comex_intraday', 'leverage_comex_carry',
      'leverage_indices_intraday', 'leverage_indices_carry',
      'leverage_us_stocks_intraday', 'leverage_us_stocks_carry',
      'app_loss_limit_percent',
      'margin_call_level_percent',
      'policy_profit_exit_hold_minutes',
      'policy_profit_sl_tp_hold_minutes',
      'binance_enabled',
      'forex_enabled', 'forex_market_start', 'forex_market_end',
      'comex_enabled', 'comex_market_start', 'comex_market_end',
      'indices_enabled', 'indices_market_start', 'indices_market_end',
      'us_stocks_enabled', 'us_stocks_market_start', 'us_stocks_market_end',
      'lse_enabled',
      'refer_commission_percent', 'refer_commission_cap',
      'show_ltp_ui',
      'trading_price_mode',
      'option_spread_percent',
      'option_spread_cap_rs',
      'mcx_option_spread_percent',
      'mcx_option_spread_cap_rs',
      'beta_popup_enabled', 'beta_popup_title', 'beta_popup_message', 'beta_popup_version',
      'otp_enabled', 'otp_signup_enabled', 'otp_login_enabled', 'otp_length', 'otp_resend_cooldown_seconds',
      'signup_requires_admin_approval',
      'firebase_enabled', 'firebase_api_key', 'firebase_auth_domain', 'firebase_project_id',
      'firebase_messaging_sender_id', 'firebase_app_id', 'firebase_vapid_key',
    ];
    const rows = await query(
      `SELECT \`key\`, \`value\` FROM app_settings WHERE \`key\` IN (${PUBLIC_KEYS.map(() => '?').join(',')})`,
      PUBLIC_KEYS
    );
    const settings = { app_name: APP_NAME, app_logo_url: '', app_logo_dark_url: '', app_type: 'normal' };
    rows.forEach(({ key, value }) => { settings[key] = value ?? ''; });
    res.json({ settings });
  } catch (err) {
    res.json({ settings: { app_name: APP_NAME, app_logo_url: '', app_logo_dark_url: '', app_type: 'normal' } });
  }
});

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: resolveCorsOrigin,
    methods: ['GET', 'POST'],
    credentials: true,
  },
});
app.set('io', io);

// Health check (IST)
app.get('/health', (_, res) => {
  const ist = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false });
  res.json({ ok: true, ts: ist });
});

// Public: current LTP snapshot + tick service status (last known prices kept when service stopped)
app.get('/api/ltp', (_, res) => {
  try {
    res.json({
      ltp: { ...getAllLtp(), ...getAllCryptoLtp(), ...getAllInternationalLtp() },
      tickServiceRunning: isTickServiceRunning(),
      cryptoTickServiceRunning: isCryptoTickServiceRunning(),
      lseTickServiceRunning: isLseTickServiceRunning(),
      lastError: getLastError() || undefined,
      cryptoLastError: getCryptoLastError() || undefined,
      lseLastError: getLseLastError() || undefined,
    });
  } catch (err) {
    console.error('[api/ltp]', err);
    res.status(500).json({ ltp: {}, tickServiceRunning: false, lastError: err?.message || 'Server error' });
  }
});

// Public: landing page CMS content
app.get('/api/landing-content', async (_, res) => {
  try {
    const { query } = await import('./db/index.js');
    const { getLandingContent } = await import('./lib/landingContent.js');
    const nameRows = await query("SELECT `value` FROM app_settings WHERE `key` = 'app_name' LIMIT 1");
    const appName = nameRows?.[0]?.value || APP_NAME;
    const content = await getLandingContent(appName);
    res.json({ content });
  } catch (err) {
    console.error('[api/landing-content]', err);
    const { DEFAULT_LANDING_CONTENT } = await import('./lib/landingContent.js');
    res.json({ content: DEFAULT_LANDING_CONTENT });
  }
});

// Public: dashboard homepage banners
app.get('/api/homepage-banners', async (_, res) => {
  try {
    const { query } = await import('./db/index.js');
    const rows = await query(
      `SELECT id, title, subtitle, image_url AS imageUrl, button_text AS buttonText,
              link_url AS linkUrl, sort_order AS sortOrder
       FROM homepage_banners
       WHERE is_active = 1
       ORDER BY sort_order ASC, id ASC`
    );
    res.json({ banners: rows || [] });
  } catch (err) {
    console.error('[api/homepage-banners]', err);
    res.json({ banners: [] });
  }
});

// Public: landing page FAQs
app.get('/api/faqs', async (_, res) => {
  try {
    const { query } = await import('./db/index.js');
    const rows = await query(
      `SELECT id, question, answer, sort_order AS sortOrder
       FROM landing_faqs
       WHERE is_active = 1
       ORDER BY sort_order ASC, id ASC`
    );
    res.json({ faqs: rows || [] });
  } catch (err) {
    console.error('[api/faqs]', err);
    res.json({ faqs: [] });
  }
});

// Public: landing floating-chat premade Q&A
app.get('/api/landing-chat/quick-replies', async (_, res) => {
  try {
    const { query } = await import('./db/index.js');
    const rows = await query(
      `SELECT id, question, answer, sort_order AS sortOrder
       FROM landing_chat_quick_replies
       WHERE is_active = 1
       ORDER BY sort_order ASC, id ASC`
    );
    res.json({ items: rows || [] });
  } catch (err) {
    console.error('[api/landing-chat/quick-replies]', err);
    res.json({ items: [] });
  }
});

// Public: FD plans (active only, ordered for display)
app.get('/api/fd-plans', async (_, res) => {
  try {
    const { query } = await import('./db/index.js');
    const rows = await query(
      `SELECT id, name, min_investment AS minInvestment, max_investment AS maxInvestment,
       return_percentage AS returnPercentage, return_frequency AS returnFrequency,
       image_url AS imageUrl, display_order AS displayOrder
       FROM fd_plans
       WHERE is_active = 1
       ORDER BY display_order ASC, id ASC`
    );
    const plans = (rows || []).map((p) => {
      const minInv = Number(p.minInvestment);
      const pct = Number(p.returnPercentage);
      return {
        ...p,
        minInvestment: minInv,
        maxInvestment: Number(p.maxInvestment),
        returnPercentage: pct,
        returnAmount: minInv * (pct / 100),
      };
    });
    res.json({ plans });
  } catch (err) {
    console.error('[api/fd-plans]', err);
    res.status(500).json({ plans: [], error: err?.message || 'Failed to fetch algo bots' });
  }
});

// Public: market open/closed status (for UI to disable buy when closed)
app.get('/api/market-status', async (req, res) => {
  try {
    const { checkMarketAccess, normalizeMarketKey } = await import('./lib/marketStatus.js');
    const raw = String(req.query.segment || 'equity').toLowerCase();
    const segment = normalizeMarketKey(raw === 'stocks' ? 'equity' : raw) || 'equity';
    const instrumentId = Number(req.query.instrumentId);
    let hoursOverride = null;
    if (Number.isFinite(instrumentId) && instrumentId > 0
      && ['forex', 'comex', 'indices', 'us_stocks'].includes(segment)) {
      const { loadInstrumentHoursForMarket } = await import('./lib/instrumentMarketHours.js');
      hoursOverride = await loadInstrumentHoursForMarket(segment, instrumentId);
    }
    const status = await checkMarketAccess(segment, 'open', hoursOverride);
    res.json({
      open: !!status.open,
      canOpen: !!status.canOpen,
      canClose: !!status.canClose,
      segment,
      session: status.session ?? null,
      message: status.message || (status.canOpen ? 'Market open' : 'Market closed'),
      reason: status.reason || null,
      batch: status.batch ?? null,
      window: status.window || null,
      cutoff: status.cutoff || null,
      customHours: status.customHours || false,
      istTime: status.istTime || null,
      istDate: status.istDate || null,
    });
  } catch (err) {
    console.error('[api/market-status]', err);
    res.status(500).json({ open: false, canOpen: false, canClose: false, message: 'Unable to check market status' });
  }
});

initChartEngine(io, setTokenMode);
initLtpSubscriptionEngine(io);
initChatSocket(io);

io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);
  socket.data.ltpTokens = new Set();

  socket.on('presence_register', (payload, ack) => {
    const identity = verifyChatJwt(payload?.token);
    if (!identity?.id) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Unauthorized' });
      return;
    }
    socket.data.presenceUserId = identity.id;
    touchPresence(identity.id, { socketId: socket.id });
    socket.join(`presence:user:${identity.id}`);
    if (identity.role === 'admin') socket.join('presence:admin');
    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on('presence_heartbeat', (payload, ack) => {
    const id = Number(socket.data.presenceUserId || payload?.userId);
    if (!id) {
      if (typeof ack === 'function') ack({ ok: false });
      return;
    }
    touchPresence(id, { socketId: socket.id });
    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on('ltp_subscribe', (payload, ack) => {
    const result = setLtpSubscriptions(socket, payload?.tokens);
    replayLtpSnapshot(socket, result?.newlyJoined);
    const watched = getUnionSubscribedNumericTokens(io);
    if (watched.length) setTokenMode('ltp', watched);
    if (typeof ack === 'function') ack(result);
  });

  socket.on('chart_subscribe', (payload, ack) => {
    const result = subscribeChart(socket, {
      token: payload?.token,
      interval: payload?.interval != null ? String(payload.interval) : '15',
    });
    if (typeof ack === 'function') ack(result);
  });

  socket.on('chart_unsubscribe', (payload) => {
    unsubscribeChart(socket, {
      token: payload?.token,
      interval: payload?.interval != null ? String(payload.interval) : '15',
    });
  });

  socket.on('disconnect', () => {
    const uid = socket.data.presenceUserId;
    if (uid) detachSocket(uid, socket.id);
    else clearSocketPresence(socket.id);
    unsubscribeAllForSocket(socket);
    unsubscribeAllLtpForSocket(socket);
    const watched = getUnionSubscribedNumericTokens(io);
    if (watched.length) setTokenMode('ltp', watched);
    console.log('Client disconnected:', socket.id);
  });
});

function positivePrice(v) {
  const n = v != null ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Push cached LTP for newly subscribed tokens so UI does not wait for the next live tick. */
function replayLtpSnapshot(socket, newlyJoined) {
  if (!socket || !newlyJoined) return;

  const kiteLtp = getAllLtp();
  const cryptoLtp = getAllCryptoLtp();
  const intlLtp = getAllInternationalLtp();

  for (const token of newlyJoined.numeric || []) {
    const data = kiteLtp[String(token)] ?? kiteLtp[token];
    const ltp = positivePrice(data?.ltp);
    if (ltp == null) continue;
    socket.emit('tick', {
      instrument_token: Number(token),
      ltp,
      bid: positivePrice(data?.bid),
      ask: positivePrice(data?.ask),
      ohlc: data?.ohlc ?? null,
    });
  }

  for (const sym of newlyJoined.crypto || []) {
    const key = `crypto:${String(sym).toUpperCase()}`;
    const data = cryptoLtp[key];
    const ltp = positivePrice(data?.ltp);
    if (ltp == null) continue;
    socket.emit('tick', {
      instrument_token: key,
      ltp,
      bid: positivePrice(data?.bid),
      ask: positivePrice(data?.ask),
      change: data?.change ?? null,
      ohlc: data?.ohlc ?? null,
      symbol: String(sym).toUpperCase(),
      source: 'crypto',
    });
  }

  for (const token of newlyJoined.international || []) {
    const key = String(token).toLowerCase();
    const data = intlLtp[key];
    const ltp = positivePrice(data?.ltp);
    if (ltp == null) continue;
    socket.emit('tick', {
      instrument_token: key,
      ltp,
      bid: positivePrice(data?.bid),
      ask: positivePrice(data?.ask),
      change: data?.change ?? null,
      ohlc: data?.ohlc ?? null,
      source: key.split(':')[0] || 'forex',
    });
  }
}

httpServer.listen(PORT, () => {
  console.log(`Backend running at http://localhost:${PORT}`);
  preloadInternationalLtpCache()
    .then(({ count }) => {
      if (count > 0) console.log(`[lseTickEngine] ${count} cached international price(s) loaded`);
    })
    .catch((err) => {
      console.error('[lseTickEngine] Cache preload failed:', err?.message || err);
    });
  startTickService(io)
    .then((r) => {
      if (r?.ok) console.log('[tickEngine] Auto-started on boot');
    })
    .catch((err) => {
      console.error('[tickEngine] Auto-start failed:', err?.message || err);
    });
  import('./lib/optionSpread.js')
    .then(({ refreshOptionSpreadDefaults }) => refreshOptionSpreadDefaults())
    .catch(() => {});
  startCryptoTickService(io)
    .then((r) => {
      if (r?.ok) console.log('[cryptoTickEngine] Auto-started on boot');
    })
    .catch((err) => {
      console.error('[cryptoTickEngine] Auto-start failed:', err?.message || err);
    });
  startLseTickService(io)
    .then((r) => {
      if (r?.ok) console.log('[lseTickEngine] Auto-started on boot');
    })
    .catch((err) => {
      console.error('[lseTickEngine] Auto-start failed:', err?.message || err);
    });
  startGttService()
    .then((r) => {
      if (r?.ok) console.log('[gttService] Auto-started on boot');
    })
    .catch((err) => {
      console.error('[gttService] Auto-start failed:', err?.message || err);
    });
  startPortfolioMonitorService()
    .then((r) => {
      if (r?.ok) console.log('[portfolioMonitor] Auto-started on boot');
    })
    .catch((err) => {
      console.error('[portfolioMonitor] Auto-start failed:', err?.message || err);
    });
  startCarryForwardMonitorService()
    .then((r) => {
      if (r?.ok) console.log('[carryForwardMonitor] Auto-started on boot');
    })
    .catch((err) => {
      console.error('[carryForwardMonitor] Auto-start failed:', err?.message || err);
    });
  startInstrumentMaintainMonitorService()
    .then((r) => {
      if (r?.ok) console.log('[instrumentMaintain] Auto-started on boot');
    })
    .catch((err) => {
      console.error('[instrumentMaintain] Auto-start failed:', err?.message || err);
    });
  setKiteRenewalIo(io);
  startKiteTokenRenewalService(io)
    .then((r) => {
      if (r?.ok) console.log('[kiteTokenRenewal] Auto-started on boot');
    })
    .catch((err) => {
      console.error('[kiteTokenRenewal] Auto-start failed:', err?.message || err);
    })
    .then(() => maybeSelfHealKiteTokenOnBoot())
    .catch((err) => {
      console.error('[kiteTokenRenewal] Boot self-heal failed:', err?.message || err);
    });
});

async function shutdownWorkers() {
  await Promise.allSettled([
    stopTickService(),
    stopCryptoTickService(),
    stopLseTickService(),
    stopGttService(),
    stopPortfolioMonitorService(),
    stopCarryForwardMonitorService(),
    stopInstrumentMaintainMonitorService(),
    stopKiteTokenRenewalService(),
  ]);
}

process.on('SIGTERM', () => {
  shutdownWorkers().finally(() => process.exit(0));
});
process.on('SIGINT', () => {
  shutdownWorkers().finally(() => process.exit(0));
});
