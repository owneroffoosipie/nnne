/**
 * Fetch logos for all instruments and store under project /uploads.
 * Updates logo_url in MySQL when a logo is saved.
 *
 * Usage: node scripts/fetchInstrumentLogos.mjs
 *        node scripts/fetchInstrumentLogos.mjs --force   # re-download even if logo_url set
 */
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const UPLOADS = path.join(ROOT, 'uploads');
const FORCE = process.argv.includes('--force');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

/** Human/display names → NSE/BSE-style tickers for Dhan CDN */
const NSE_ALIAS = {
  'AXIS BANK': 'AXISBANK',
  AXISBANK: 'AXISBANK',
  'NIFTY 50': 'NIFTY',
  NIFTY: 'NIFTY',
  'NIFTY BANK': 'BANKNIFTY',
  'NIFT BANK FUT': 'BANKNIFTY',
  'NIFTY FIN SERVICE': 'FINNIFTY',
  SENSEX: 'SENSEX',
  'Force Motors': 'FORCEMOT',
  FORCEMOT: 'FORCEMOT',
  'SBI FUNDS': 'SBICARD',
  'PTC INDIA': 'PTC',
  'National Aluminium': 'NATIONALUM',
  'JINDAL SAW': 'JINDALSAW',
  'GMDC LTD': 'GMDCLTD',
  GESHIP: 'GESHIP',
  'BAJAJ FINSERVE': 'BAJAJFINSV',
  'IDFC FIRST BANK': 'IDFCFIRSTB',
  'BAJAJ HOUSING': 'BAJAJHFL',
  'PPL PHARMA': 'PPLPHARMA',
  'MANAPPURAM FIN': 'MANAPPURAM',
  PREMIERENE: 'PREMIERENE',
  'CENTURY PLY': 'CENTURYPLY',
  'LIC HOUSING FIN': 'LICHSGFIN',
  'RBL BANK': 'RBLBANK',
  'BANDHAN BANK': 'BANDHANBNK',
  'SBI CARD': 'SBICARD',
  'HBL ENGINE': 'HBLPOWER',
  'NETWORK 18': 'NETWORK18',
  'APPOLLO TYRE': 'APOLLOTYRE',
  GODIGIT: 'GODIGIT',
  'INDUS TOWERS': 'INDUSTOWER',
  'Natural gas': 'NATURALGAS',
  'NATURAL GAS': 'NATURALGAS',
  GOLD: 'GOLDBEES',
  SILVER: 'SILVERBEES',
  'GOLDM AUG': 'GOLDBEES',
  SILVERM: 'SILVERBEES',
  COPPER: 'COPPER',
  'Reliance Fut': 'RELIANCE',
  'HCLTECH Fut': 'HCLTECH',
  'TMPV Fut (TATA MOTORS)': 'TATAMOTORS',
  TMPV: 'TATAMOTORS',
  'ADANIENT FUT': 'ADANIENT',
  'ABB INDIA FUT': 'ABB',
  AMBUJACEMENT: 'AMBUJACEM',
  'Apollo hospital': 'APOLLOHOSP',
  'BAJAJ AUTO': 'BAJAJ-AUTO',
  'ADANIPORTS FUT': 'ADANIPORTS',
  'Dixon Fut': 'DIXON',
  Kalyanjewellers: 'KALYANKJIL',
  'Bajaj Finance': 'BAJFINANCE',
  Boshltd: 'BOSCHLTD',
  ASHOKLEYLAND: 'ASHOKLEY',
  'MUTHOOT FINANCE': 'MUTHOOTFIN',
  'DR REDDY': 'DRREDDY',
  'SUN PHARMA': 'SUNPHARMA',
  'SBI LIFE': 'SBILIFE',
  POLICYBAZAR: 'POLICYBZR',
  'TATA STEEL': 'TATASTEEL',
  'SHRIRAM FINANCE': 'SHRIRAMFIN',
  'IND HOTEL': 'INDHOTEL',
  'UNION BANK': 'UNIONBANK',
  'ICICI BANK': 'ICICIBANK',
  'ULTRA CEMENT': 'ULTRACEMCO',
  'JSW ENERGY': 'JSWENERGY',
  'TORRENT PHARMA': 'TORNTPHARM',
  'HDFC LIFE': 'HDFCLIFE',
  'LTM LIMITED': 'LT',
  'AU BANK': 'AUBANK',
  'EICHER MOTOR': 'EICHERMOT',
  HEROMOTOR: 'HEROMOTOCO',
  'United Spirits Limited': 'UNITDSPR',
  'TATA ELXSI': 'TATAELXSI',
  'Oracle Financial Services': 'OFSS',
  'Crude oil': 'CRUDEOIL',
  CRUDEOIL: 'CRUDEOIL',
  'Nifty Fut': 'NIFTY',
  Sbi: 'SBIN',
  LICI: 'LICI',
  'M&M': 'M&M',
  ETERNAL: 'ETERNAL',
  JBMA: 'JBMA',
  TEJASNET: 'TEJASNET',
  NSDL: 'NSDL',
  CUPID: 'CUPID',
  BATA: 'BATAINDIA',
  ESCORTS: 'ESCORTS',
  TITAGARH: 'TITAGARH',
  IRCON: 'IRCON',
  JUSTDIAL: 'JUSTDIAL',
  LTTS: 'LTTS',
  EIDPARRY: 'EIDPARRY',
  ABREL: 'ABREL',
  ELECON: 'ELECON',
  REDINGTON: 'REDINGTON',
  CROMPTON: 'CROMPTON',
  BRIGADE: 'BRIGADE',
  COHANCE: 'COHANCE',
  MMTC: 'MMTC',
  CARBORUNIV: 'CARBORUNIV',
  TARIL: 'TARIL',
  SYNGENE: 'SYNGENE',
  METROPOLIS: 'METROPOLIS',
  NYKAA: 'NYKAA',
  GRANULES: 'GRANULES',
  MFSL: 'MFSL',
  FSL: 'FSL',
  ALOKINDS: 'ALOKINDS',
  HINDZINC: 'HINDZINC',
  LAURUSLABS: 'LAURUSLABS',
  MARICO: 'MARICO',
  GLENMARK: 'GLENMARK',
  VEDL: 'VEDL',
  SWIGGY: 'SWIGGY',
  PAYTM: 'PAYTM',
  ACC: 'ACC',
  BSE: 'BSE',
  MCX: 'MCX',
  DMART: 'DMART',
  UPL: 'UPL',
  COLPAL: 'COLPAL',
  VOLTAS: 'VOLTAS',
  AUROPHARMA: 'AUROPHARMA',
  BIOCON: 'BIOCON',
  HAVELLS: 'HAVELLS',
  ALKEM: 'ALKEM',
  AMBER: 'AMBER',
  ANGELONE: 'ANGELONE',
  APLAPOLLO: 'APLAPOLLO',
  ASTRAL: 'ASTRAL',
  BHARATFORG: 'BHARATFORG',
  GODREJCP: 'GODREJCP',
  GODREJPROP: 'GODREJPROP',
  MPHASIS: 'MPHASIS',
  TATAPOWER: 'TATAPOWER',
  ADANIENSOL: 'ADANIENSOL',
  UNITDSPR: 'UNITDSPR',
  OFSS: 'OFSS',
  POLICYBZR: 'POLICYBZR',
  TORNTPHARM: 'TORNTPHARM',
  JSWENERGY: 'JSWENERGY',
  HDFCLIFE: 'HDFCLIFE',
  BANDHANBNK: 'BANDHANBNK',
  RBLBANK: 'RBLBANK',
  BATAINDIA: 'BATAINDIA',
  NATIONALUM: 'NATIONALUM',
  IDFCFIRSTB: 'IDFCFIRSTB',
  BAJAJHFL: 'BAJAJHFL',
  MANAPPURAM: 'MANAPPURAM',
  CENTURYPLY: 'CENTURYPLY',
  APOLLOTYRE: 'APOLLOTYRE',
  INDUSTOWER: 'INDUSTOWER',
  FORCEMOT: 'FORCEMOT',
  KALYANKJIL: 'KALYANKJIL',
  DIXON: 'DIXON',
  TMPV: 'TMPV',
  NATURALGAS: 'NATURALGAS',
};

const CRYPTO_BASE = {
  BTCUSDT: 'btc',
  ETHUSDT: 'eth',
  SOLUSDT: 'sol',
  XRPUSDT: 'xrp',
  BNBUSDT: 'bnb',
  DOGEUSDT: 'doge',
  ADAUSDT: 'ada',
  SUIUSDT: 'sui',
  LINKUSDT: 'link',
  AVAXUSDT: 'avax',
  LTCUSDT: 'ltc',
};

const FOREX_CCY = {
  EUR: 'eur',
  USD: 'usd',
  GBP: 'gbp',
  JPY: 'jpy',
  AUD: 'aud',
  CAD: 'cad',
  CHF: 'chf',
  NZD: 'nzd',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function fileExists(relUrl) {
  if (!relUrl || !relUrl.startsWith('/uploads/')) return false;
  return fs.existsSync(path.join(ROOT, relUrl.replace(/^\//, '')));
}

function normalizeNseSymbol(name) {
  if (!name) return null;
  const trimmed = String(name).trim();
  if (NSE_ALIAS[trimmed]) return NSE_ALIAS[trimmed];
  // Strip Fut / FUT / futures suffixes
  const stripped = trimmed
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\b(FUT|FUTURES?|OPT|OPTIONS?)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (NSE_ALIAS[stripped]) return NSE_ALIAS[stripped];
  const compact = stripped.toUpperCase().replace(/[^A-Z0-9&-]/g, '');
  if (NSE_ALIAS[compact]) return NSE_ALIAS[compact];
  if (/^[A-Z0-9&-]{2,20}$/.test(compact)) return compact;
  return null;
}

async function download(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'image/*,*/*' },
    redirect: 'follow',
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) return null;
  const ctype = (res.headers.get('content-type') || '').toLowerCase();
  if (ctype && !ctype.includes('image') && !ctype.includes('octet-stream') && !ctype.includes('svg')) {
    return null;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 80) return null;
  // Reject tiny XML/HTML error bodies
  const head = buf.slice(0, 40).toString('utf8').toLowerCase();
  if (head.includes('<!doctype') || head.includes('<html') || head.includes('<?xml') || head.includes('<error')) {
    return null;
  }
  let ext = 'png';
  if (ctype.includes('jpeg') || ctype.includes('jpg') || url.match(/\.jpe?g(\?|$)/i)) ext = 'jpg';
  else if (ctype.includes('webp') || url.match(/\.webp(\?|$)/i)) ext = 'webp';
  else if (ctype.includes('svg') || url.match(/\.svg(\?|$)/i)) ext = 'svg';
  else if (ctype.includes('gif') || url.match(/\.gif(\?|$)/i)) ext = 'gif';
  return { buf, ext };
}

async function tryUrls(urls) {
  for (const url of urls) {
    try {
      const got = await download(url);
      if (got) return { ...got, source: url };
    } catch {
      /* next */
    }
    await sleep(40);
  }
  return null;
}

function monogramSvg(label, bg = '#1f2937') {
  const text = String(label || '?')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 3)
    .toUpperCase() || '?';
  const fontSize = text.length >= 3 ? 36 : 44;
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <rect width="128" height="128" rx="28" fill="${bg}"/>
  <text x="64" y="72" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="${fontSize}" font-weight="700" fill="#ffffff">${text}</text>
</svg>`
  );
}

function forexPairSvg(base, quote) {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f766e"/>
      <stop offset="100%" stop-color="#134e4a"/>
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="28" fill="url(#g)"/>
  <text x="64" y="52" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="26" font-weight="700" fill="#ecfdf5">${base}</text>
  <text x="64" y="78" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="18" fill="#99f6e4">/</text>
  <text x="64" y="104" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="26" font-weight="700" fill="#ecfdf5">${quote}</text>
</svg>`
  );
}

function commoditySvg(label, color) {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <rect width="128" height="128" rx="28" fill="${color}"/>
  <circle cx="64" cy="54" r="28" fill="rgba(255,255,255,0.18)"/>
  <text x="64" y="62" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="22" font-weight="700" fill="#fff">${label}</text>
  <text x="64" y="100" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="12" fill="rgba(255,255,255,0.85)">COMEX</text>
</svg>`
  );
}

function indexSvg(label) {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <defs>
    <linearGradient id="ig" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1d4ed8"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="28" fill="url(#ig)"/>
  <text x="64" y="70" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="22" font-weight="700" fill="#fff">${label}</text>
</svg>`
  );
}

async function saveLogo(folder, slug, payload) {
  ensureDir(path.join(UPLOADS, folder));
  const filename = `${slug}-${Date.now()}.${payload.ext}`;
  const abs = path.join(UPLOADS, folder, filename);
  fs.writeFileSync(abs, payload.buf);
  return `/uploads/${folder}/${filename}`;
}

async function fetchIndiaLogo(symbol) {
  if (!symbol) return null;
  const enc = encodeURIComponent(symbol);
  return tryUrls([
    `https://images.dhan.co/symbol/${enc}.png`,
    `https://images.dhan.co/symbol/${symbol.replace(/&/g, '%26')}.png`,
  ]);
}

async function fetchUsLogo(symbol) {
  if (!symbol) return null;
  const sym = symbol === 'BRKB' ? 'BRK.B' : symbol;
  return tryUrls([
    `https://financialmodelingprep.com/image-stock/${encodeURIComponent(sym)}.png`,
    `https://storage.googleapis.com/iex/api/logos/${encodeURIComponent(sym)}.png`,
    `https://companiesmarketcap.com/img/company-logos/64/${encodeURIComponent(sym)}.png`,
  ]);
}

async function fetchCryptoLogo(base) {
  if (!base) return null;
  const b = base.toLowerCase();
  return tryUrls([
    `https://assets.coincap.io/assets/icons/${b}@2x.png`,
    `https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/${b}.png`,
    `https://cdn.jsdelivr.net/npm/cryptocurrency-icons@0.18.1/128/color/${b}.png`,
  ]);
}

async function fetchForexLogo(symbol) {
  const [base, quote] = String(symbol).split('/');
  if (!base || !quote) return null;
  // Prefer flag for quote/base from wise CDN; fall back to pair SVG
  const baseCode = FOREX_CCY[base];
  const quoteCode = FOREX_CCY[quote];
  if (baseCode) {
    const flag = await tryUrls([
      `https://wise.com/public-resources/assets/flags/rectangle/${baseCode}.png`,
      `https://flagcdn.com/w80/${baseCode === 'eur' ? 'eu' : baseCode}.png`,
    ]);
    if (flag) return flag;
  }
  if (quoteCode) {
    const flag = await tryUrls([
      `https://wise.com/public-resources/assets/flags/rectangle/${quoteCode}.png`,
    ]);
    if (flag) return flag;
  }
  return { buf: forexPairSvg(base, quote), ext: 'svg', source: 'generated-forex' };
}

async function fetchComexLogo(symbol, name) {
  const key = String(symbol || '').toUpperCase();
  const map = {
    'XAU/USD': { label: 'Au', color: '#b45309', dhan: 'GOLDBEES' },
    'XAG/USD': { label: 'Ag', color: '#64748b', dhan: 'SILVERBEES' },
    COPPER: { label: 'Cu', color: '#c2410c', dhan: null },
    WTI: { label: 'WTI', color: '#1e293b', dhan: 'CRUDEOIL' },
    BRENT: { label: 'BRT', color: '#0f172a', dhan: 'CRUDEOIL' },
    NATGAS: { label: 'NG', color: '#0369a1', dhan: 'NATURALGAS' },
    PLATINUM: { label: 'Pt', color: '#475569', dhan: null },
  };
  const meta = map[key] || { label: (name || key).slice(0, 3), color: '#334155', dhan: null };
  if (meta.dhan) {
    const got = await fetchIndiaLogo(meta.dhan);
    if (got) return got;
  }
  return { buf: commoditySvg(meta.label, meta.color), ext: 'svg', source: 'generated-comex' };
}

async function fetchIndexLogo(symbol) {
  const map = {
    US30: 'DJIA',
    NAS100: 'NDX',
    SP500: 'SPX',
    US2000: 'RUT',
    JPN225: 'NKY',
  };
  const label = map[symbol] || symbol;
  // Try FMP index-ish symbols then generated
  const trySyms = {
    US30: ['DIA', '^DJI'],
    NAS100: ['QQQ', '^NDX'],
    SP500: ['SPY', '^GSPC'],
    US2000: ['IWM', '^RUT'],
    JPN225: ['EWJ'],
  }[symbol] || [];
  for (const s of trySyms) {
    const got = await fetchUsLogo(s);
    if (got) return got;
  }
  return { buf: indexSvg(label), ext: 'svg', source: 'generated-index' };
}

async function resolvePayload(kind, row) {
  if (kind === 'instruments' || kind === 'option_instruments') {
    const sym = normalizeNseSymbol(row.name);
    let got = await fetchIndiaLogo(sym);
    if (!got && sym) {
      // Some ETFs / indices
      if (/NIFTY|SENSEX|BANK/i.test(row.name)) {
        got = await fetchIndiaLogo(sym === 'SENSEX' ? 'NIFTY' : sym);
      }
    }
    if (!got) {
      got = {
        buf: monogramSvg(sym || row.name, kind === 'option_instruments' ? '#7c3aed' : '#be123c'),
        ext: 'svg',
        source: 'generated-monogram',
      };
    }
    return { payload: got, slug: `instrument-${row.id}` };
  }
  if (kind === 'crypto_instruments') {
    const base = CRYPTO_BASE[row.symbol] || String(row.symbol || '').replace(/USDT$/i, '').toLowerCase();
    let got = await fetchCryptoLogo(base);
    if (!got) {
      got = { buf: monogramSvg(base, '#f59e0b'), ext: 'svg', source: 'generated-monogram' };
    }
    return { payload: got, slug: `crypto-${row.id}` };
  }
  if (kind === 'us_stocks_instruments') {
    let got = await fetchUsLogo(row.symbol);
    if (!got) {
      got = { buf: monogramSvg(row.symbol, '#2563eb'), ext: 'svg', source: 'generated-monogram' };
    }
    return { payload: got, slug: `us-${row.id}` };
  }
  if (kind === 'forex_instruments') {
    const got = await fetchForexLogo(row.symbol);
    return { payload: got, slug: `forex-${row.id}` };
  }
  if (kind === 'comex_instruments') {
    const got = await fetchComexLogo(row.symbol, row.name);
    return { payload: got, slug: `comex-${row.id}` };
  }
  if (kind === 'indices_instruments') {
    const got = await fetchIndexLogo(row.symbol);
    return { payload: got, slug: `indices-${row.id}` };
  }
  return null;
}

const TABLES = [
  { table: 'instruments', folder: 'instruments', fields: 'id, name, logo_url' },
  { table: 'option_instruments', folder: 'option_instruments', fields: 'id, name, logo_url' },
  { table: 'crypto_instruments', folder: 'crypto', fields: 'id, name, symbol, logo_url' },
  { table: 'us_stocks_instruments', folder: 'us_stocks', fields: 'id, name, symbol, logo_url' },
  { table: 'forex_instruments', folder: 'forex', fields: 'id, name, symbol, logo_url' },
  { table: 'comex_instruments', folder: 'comex', fields: 'id, name, symbol, logo_url' },
  { table: 'indices_instruments', folder: 'indices', fields: 'id, name, symbol, logo_url' },
];

async function main() {
  ensureDir(UPLOADS);
  const conn = await mysql.createConnection({
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT) || 3306,
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
  });

  const summary = {};

  for (const cfg of TABLES) {
    const [rows] = await conn.query(`SELECT ${cfg.fields} FROM ${cfg.table} ORDER BY id`);
    let ok = 0;
    let skip = 0;
    let fail = 0;
    console.log(`\n=== ${cfg.table} (${rows.length}) ===`);

    for (const row of rows) {
      const label = row.symbol || row.name;
      const hasFile = fileExists(row.logo_url);
      if (!FORCE && row.logo_url && hasFile) {
        skip += 1;
        continue;
      }

      try {
        const resolved = await resolvePayload(cfg.table, row);
        if (!resolved?.payload) {
          fail += 1;
          console.log(`  FAIL ${row.id} ${label}`);
          continue;
        }
        const logoUrl = await saveLogo(cfg.folder, resolved.slug, resolved.payload);
        await conn.query(`UPDATE ${cfg.table} SET logo_url = ? WHERE id = ?`, [logoUrl, row.id]);
        ok += 1;
        const src = resolved.payload.source?.includes('generated') ? 'fallback' : 'remote';
        console.log(`  OK   ${row.id} ${label} (${src}) → ${logoUrl}`);
      } catch (err) {
        fail += 1;
        console.log(`  ERR  ${row.id} ${label}: ${err.message}`);
      }
      await sleep(80);
    }

    summary[cfg.table] = { ok, skip, fail, total: rows.length };
  }

  await conn.end();
  console.log('\n=== SUMMARY ===');
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
