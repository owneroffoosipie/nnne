import { query } from '../db/index.js';

const KEYS = [
  'sms_renflair_api_key',
  'sms_otp_app_label',
  'otp_enabled',
  'otp_signup_enabled',
  'otp_login_enabled',
  'otp_withdraw_enabled',
  'otp_forgot_password_enabled',
  'otp_length',
  'otp_ttl_minutes',
  'otp_resend_cooldown_seconds',
  'otp_max_verify_attempts',
  'otp_rate_limit_phone_per_hour',
  'otp_rate_limit_ip_per_hour',
  'app_name',
];

let cache = { at: 0, data: null };
const CACHE_MS = 4000;

function num(val, fallback) {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export async function getOtpConfig() {
  const now = Date.now();
  if (cache.data && now - cache.at < CACHE_MS) return cache.data;
  const rows = await query(
    `SELECT \`key\`, \`value\` FROM app_settings WHERE \`key\` IN (${KEYS.map(() => '?').join(',')})`,
    KEYS
  );
  const map = {};
  for (const { key, value } of rows) map[key] = value ?? '';

  const data = {
    apiKey: String(map.sms_renflair_api_key || '').trim(),
    appLabel: String(map.sms_otp_app_label || map.app_name || 'your account').trim(),
    masterEnabled: map.otp_enabled === '1',
    signup: map.otp_signup_enabled !== '0',
    login: map.otp_login_enabled === '1',
    withdraw: map.otp_withdraw_enabled === '1',
    forgotPassword: map.otp_forgot_password_enabled === '1',
    otpLength: Math.min(8, Math.max(4, num(map.otp_length, 4))),
    ttlMinutes: num(map.otp_ttl_minutes, 10),
    resendCooldownSec: num(map.otp_resend_cooldown_seconds, 60),
    maxVerifyAttempts: num(map.otp_max_verify_attempts, 5),
    phoneLimitPerHour: num(map.otp_rate_limit_phone_per_hour, 5),
    ipLimitPerHour: num(map.otp_rate_limit_ip_per_hour, 25),
  };
  cache = { at: now, data };
  return data;
}

export function invalidateOtpConfigCache() {
  cache.at = 0;
}

export async function isOtpRequiredFor(purpose) {
  const cfg = await getOtpConfig();
  if (!cfg.masterEnabled) return false;
  if (purpose === 'signup') return cfg.signup;
  if (purpose === 'login') return cfg.login;
  if (purpose === 'withdraw') return cfg.withdraw;
  if (purpose === 'forgot_password') return cfg.forgotPassword;
  return false;
}