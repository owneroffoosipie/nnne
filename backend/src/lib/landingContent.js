import { query } from '../db/index.js';
import {
  APP_NAME,
  applyAppNameToValue,
  isLegacyBrandName,
  resolveAppDisplayName,
} from './branding.js';

const HOMIE_VIDEO_HOST = 'public.blob.vercel-storage.com';

const TRADING_HERO_BG =
  'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&w=1920&q=80';

export const DEFAULT_LANDING_CONTENT = {
  hero: {
    eyebrow: 'Algo trading + multi-market platform',
    headline: 'Deploy bots. Trade every market.',
    subheadline:
      'Automated algo bots plus NSE stocks & F&O, MCX commodities, crypto, forex, global indices, and US equities — one account, one wallet, one dashboard.',
    bgImageUrl: TRADING_HERO_BG,
    phoneImageUrl:
      'https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=900&q=80',
    brandWord: 'Aura Trade',
    videoUrl: '',
  },
  mission: {
    eyebrow: 'Why Aura Trade',
    title: 'Built for algo traders',
    body1:
      'We built Aura Trade so you can deploy automated bots and trade every market from one place. Every segment shares the same wallet, margin view, and order book.',
    body2:
      'Let bots run systematic strategies, or place your own intraday and carry trades with limits, live P&L, and risk tools designed for speed.',
    imageUrl:
      'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1600&q=80',
  },
  stats: [
    { end: 50, suffix: 'K+', label: 'Active Traders' },
    { end: 5000, suffix: '+', label: 'Instruments' },
    { end: 500, suffix: '×', label: 'Max Leverage' },
  ],
  services: {
    title: 'Everything in one place',
    subtitle: 'From live ticks to algo bots and wallet top-ups — Aura Trade covers the full trading workflow.',
    items: [
      {
        title: 'Algo trading bots',
        description: 'Deploy automated strategies that credit systematic yield on a set cycle — stop anytime.',
      },
      {
        title: 'Live market data',
        description: 'Real-time LTP across stocks, F&O, MCX, crypto, forex, indices, and US stocks.',
      },
      {
        title: 'Smart order types',
        description: 'Limit, stop-loss, and target orders that trigger automatically when price hits your level.',
      },
    ],
  },
  features: {
    title: 'Your trading command centre',
    subtitle:
      'Run algo bots, monitor open positions, pending orders, and wallet balance without switching tabs or apps.',
    bullets: [
      'Open account in minutes',
      'Deploy automated algo bots',
      'Wallet & KYC support',
      'In-app chat with support',
      'Crypto & forex sessions',
      'Secure order execution',
    ],
  },
  markets: {
    title: 'Trade All Exchanges in one Platform',
    subtitle: '',
    items: [
      {
        name: 'NSE',
        location: 'India',
        segment: 'NSE Futures · NSE Options',
        features: ['NSE Futures', 'NSE Options'],
        imageUrl:
          'https://images.unsplash.com/photo-1590283603385-17ffb3a7f29f?auto=format&fit=crop&w=600&q=80',
        badge: 'Live',
      },
      {
        name: 'Indian Commodity',
        location: 'India',
        segment: 'Metals · Base Metals · Energies',
        features: ['Metals', 'Base Metals', 'Energies'],
        imageUrl:
          'https://images.unsplash.com/photo-1610375461244-0d9a1a0e4a44?auto=format&fit=crop&w=600&q=80',
        badge: 'MCX',
      },
      {
        name: 'Crypto & Forex',
        location: 'Global',
        segment: 'BTC · EUR/USD · US30',
        features: ['Bitcoin & Altcoins', 'Major Forex Pairs', 'Global Indices'],
        imageUrl:
          'https://images.unsplash.com/photo-1621761191319-c6fb62004040?auto=format&fit=crop&w=600&q=80',
        badge: 'Global',
      },
      {
        name: 'US Stocks',
        location: 'NASDAQ',
        segment: 'AAPL · NVDA · TSLA',
        features: ['NASDAQ Equities', 'Tech & Growth', 'Extended Hours'],
        imageUrl:
          'https://images.unsplash.com/photo-1486312338219-ce68d2c6f44d?auto=format&fit=crop&w=600&q=80',
        badge: 'US',
      },
    ],
  },
  cta: {
    title: 'Ready to deploy your first bot?',
    subtitle: 'Join traders who run algo strategies, NSE, MCX, crypto, and forex from a single platform.',
    primaryLabel: 'Create free account',
    secondaryLabel: 'Log in',
    stat1: { value: '50K+', label: 'Traders' },
    stat2: { value: '5000+', label: 'Instruments' },
    stat3: { value: '₹10Cr+', label: 'Daily turnover' },
  },
  testimonials: {
    title: 'What Aura Trade traders say',
    items: [
      {
        name: 'Rahul M.',
        role: 'Options trader',
        content: 'NIFTY options and equity in one wallet — finally no juggling between apps.',
        avatar:
          'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&w=96&q=80',
      },
      {
        name: 'Priya S.',
        role: 'MCX trader',
        content: 'Gold and silver on MCX with the same margin view as my F&O book. Clean and fast.',
        avatar:
          'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=crop&w=96&q=80',
      },
      {
        name: 'Arjun K.',
        role: 'Crypto & forex',
        content: 'BTC and EUR/USD alongside Indian markets — Aura Trade is my only terminal now.',
        avatar:
          'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=96&q=80',
      },
    ],
  },
  footer: {
    tagline: 'Aura Trade — algo trading and multi-market, simplified.',
    bgImageUrl:
      'https://images.unsplash.com/photo-1642790106117-e829e14a795f?auto=format&fit=crop&w=1600&q=80',
  },
  faq: {
    title: 'Frequently asked questions',
    subtitle: 'Common questions about algo trading and markets on Aura Trade.',
  },
};

function deepMerge(base, patch) {
  if (!patch || typeof patch !== 'object') return base;
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object') {
      out[k] = deepMerge(base[k], v);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

function sanitizeTemplateArtifacts(content) {
  const hero = content.hero || {};
  if (hero.videoUrl?.includes(HOMIE_VIDEO_HOST)) {
    hero.videoUrl = '';
  }
  if (!hero.bgImageUrl && !hero.videoUrl) {
    hero.bgImageUrl = TRADING_HERO_BG;
  }
  if (!hero.subheadline?.trim()) {
    hero.subheadline = DEFAULT_LANDING_CONTENT.hero.subheadline;
  }
  if (!hero.eyebrow?.trim()) {
    hero.eyebrow = DEFAULT_LANDING_CONTENT.hero.eyebrow;
  }

  content.services?.items?.forEach((item, i) => {
    if (item?.description?.includes('500ms')) {
      content.services.items[i].description = DEFAULT_LANDING_CONTENT.services.items[i]?.description
        || 'Set limits and targets that execute automatically when price is hit.';
    }
  });

  return content;
}

export function normalizeLandingContent(raw, appName = APP_NAME) {
  const name = resolveAppDisplayName(appName);
  const merged = applyAppNameToValue(deepMerge(DEFAULT_LANDING_CONTENT, raw || {}), name);
  sanitizeTemplateArtifacts(merged);
  // Always follow Settings → Branding app name unless a custom non-legacy brandWord was set.
  if (isLegacyBrandName(merged.hero?.brandWord)) {
    merged.hero.brandWord = name;
  }
  // Ensure stats always have numeric end values
  if (Array.isArray(merged.stats)) {
    merged.stats = merged.stats.map((stat, i) => ({
      ...DEFAULT_LANDING_CONTENT.stats[i],
      ...stat,
      end: Number(stat?.end ?? DEFAULT_LANDING_CONTENT.stats[i]?.end ?? 0),
    }));
  }
  return merged;
}

/** Keep landing copy + hero brandWord in sync when admin changes Branding → App name. */
export async function syncLandingBrandName(appName) {
  const name = resolveAppDisplayName(appName);
  const current = await getLandingContent(name);
  const next = applyAppNameToValue(current, name);
  next.hero = { ...(next.hero || {}), brandWord: name };
  await query(
    `INSERT INTO app_settings (\`key\`, \`value\`) VALUES ('landing_content', ?)
     ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`)`,
    [JSON.stringify(next)]
  );
  return next;
}

export async function getLandingContent(appName) {
  const rows = await query(
    "SELECT `value` FROM app_settings WHERE `key` = 'landing_content' LIMIT 1"
  ).catch(() => []);
  let parsed = null;
  try {
    const raw = rows?.[0]?.value;
    if (raw) parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  return normalizeLandingContent(parsed, appName);
}

export async function saveLandingContent(patch) {
  const current = await getLandingContent();
  const next = deepMerge(current, patch);
  await query(
    `INSERT INTO app_settings (\`key\`, \`value\`) VALUES ('landing_content', ?)
     ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`)`,
    [JSON.stringify(next)]
  );
  return next;
}

export async function setLandingImageSlot(slot, url) {
  const slotMap = {
    hero_bg: ['hero', 'bgImageUrl'],
    hero_phone: ['hero', 'phoneImageUrl'],
    mission: ['mission', 'imageUrl'],
    footer_bg: ['footer', 'bgImageUrl'],
    market_0: ['markets', 'items', 0, 'imageUrl'],
    market_1: ['markets', 'items', 1, 'imageUrl'],
    market_2: ['markets', 'items', 2, 'imageUrl'],
    market_3: ['markets', 'items', 3, 'imageUrl'],
  };
  const path = slotMap[slot];
  if (!path) throw Object.assign(new Error('Invalid image slot'), { status: 400 });
  const current = await getLandingContent();
  let ref = current;
  for (let i = 0; i < path.length - 1; i++) {
    ref = ref[path[i]];
  }
  ref[path[path.length - 1]] = url;
  await query(
    `INSERT INTO app_settings (\`key\`, \`value\`) VALUES ('landing_content', ?)
     ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`)`,
    [JSON.stringify(current)]
  );
  return current;
}
