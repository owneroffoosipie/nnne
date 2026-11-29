import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { query } from '../db/index.js';
import { getOtpConfig, isOtpRequiredFor } from './otpConfig.js';
import { sendRenflairOtp } from './smsRenflair.js';
import { JWT_SECRET } from './authSessions.js';

const PURPOSES = new Set(['signup', 'login', 'withdraw', 'forgot_password']);

function randomOtp(length) {
  const max = 10 ** length;
  const n = crypto.randomInt(0, max);
  return String(n).padStart(length, '0');
}

function normalizePhone(v) {
  const digits = String(v || '').replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return '';
}

async function checkRateLimit(bucketKey, limit, windowMinutes = 60) {
  const rows = await query(
    'SELECT hit_count, window_start FROM auth_otp_rate_buckets WHERE bucket_key = ? LIMIT 1',
    [bucketKey]
  );
  const now = new Date();
  if (!rows.length) {
    await query(
      'INSERT INTO auth_otp_rate_buckets (bucket_key, hit_count, window_start) VALUES (?, 1, ?)',
      [bucketKey, now]
    );
    return { allowed: true };
  }
  const row = rows[0];
  const start = new Date(row.window_start);
  const elapsedMin = (now - start) / 60000;
  if (elapsedMin >= windowMinutes) {
    await query(
      'UPDATE auth_otp_rate_buckets SET hit_count = 1, window_start = ? WHERE bucket_key = ?',
      [now, bucketKey]
    );
    return { allowed: true };
  }
  if (Number(row.hit_count) >= limit) {
    const retrySec = Math.ceil((windowMinutes - elapsedMin) * 60);
    return { allowed: false, retryAfterSec: Math.max(30, retrySec) };
  }
  await query('UPDATE auth_otp_rate_buckets SET hit_count = hit_count + 1 WHERE bucket_key = ?', [
    bucketKey,
  ]);
  return { allowed: true };
}

async function lastSendCooldown(phone, purpose, cooldownSec) {
  const rows = await query(
    `SELECT created_at FROM auth_otp_challenges
     WHERE phone = ? AND purpose = ? ORDER BY id DESC LIMIT 1`,
    [phone, purpose]
  );
  if (!rows.length) return { ok: true };
  const created = new Date(rows[0].created_at);
  const elapsed = (Date.now() - created.getTime()) / 1000;
  if (elapsed < cooldownSec) {
    return { ok: false, retryAfterSec: Math.ceil(cooldownSec - elapsed) };
  }
  return { ok: true };
}

export async function sendOtp({ purpose, phone, ip, userId = null }) {
  if (!PURPOSES.has(purpose)) {
    return { ok: false, status: 400, error: 'Invalid OTP purpose' };
  }
  const required = await isOtpRequiredFor(purpose);
  if (!required) {
    return { ok: false, status: 400, error: 'OTP is not enabled for this action' };
  }

  const phoneNorm = normalizePhone(phone);
  if (phoneNorm.length !== 10) {
    return { ok: false, status: 400, error: 'Enter a valid 10-digit mobile number' };
  }

  const cfg = await getOtpConfig();
  if (!cfg.apiKey && process.env.NODE_ENV === 'production') {
    return { ok: false, status: 503, error: 'SMS OTP is not configured. Contact support.' };
  }

  const ipKey = ip ? `ip:${ip}` : 'ip:unknown';
  const phoneKey = `phone:${phoneNorm}`;
  const ipLimit = await checkRateLimit(ipKey, cfg.ipLimitPerHour);
  if (!ipLimit.allowed) {
    return {
      ok: false,
      status: 429,
      error: `Too many OTP requests from this network. Try again in ${ipLimit.retryAfterSec}s.`,
      retryAfterSec: ipLimit.retryAfterSec,
    };
  }
  const phoneLimit = await checkRateLimit(phoneKey, cfg.phoneLimitPerHour);
  if (!phoneLimit.allowed) {
    return {
      ok: false,
      status: 429,
      error: `Too many OTP messages to this number. Try again in ${phoneLimit.retryAfterSec}s.`,
      retryAfterSec: phoneLimit.retryAfterSec,
    };
  }

  const cooldown = await lastSendCooldown(phoneNorm, purpose, cfg.resendCooldownSec);
  if (!cooldown.ok) {
    return {
      ok: false,
      status: 429,
      error: `Please wait ${cooldown.retryAfterSec}s before requesting another code.`,
      retryAfterSec: cooldown.retryAfterSec,
    };
  }

  const otp = randomOtp(cfg.otpLength);
  const otpHash = await bcrypt.hash(otp, 8);
  const expires = new Date(Date.now() + cfg.ttlMinutes * 60 * 1000);

  let sms = { ok: true };
  if (cfg.apiKey) {
    sms = await sendRenflairOtp({ apiKey: cfg.apiKey, phone: phoneNorm, otp });
    if (!sms.ok) {
      return { ok: false, status: 502, error: sms.error || 'Failed to send SMS' };
    }
  } else if (process.env.NODE_ENV !== 'production') {
    console.log(`[otp/dev] ${purpose} phone=${phoneNorm} code=${otp}`);
  }

  const insert = await query(
    `INSERT INTO auth_otp_challenges (purpose, phone, user_id, otp_hash, expires_at, ip)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [purpose, phoneNorm, userId, otpHash, expires, ip || null]
  );

  return {
    ok: true,
    challengeId: insert.insertId,
    expiresInSec: cfg.ttlMinutes * 60,
    cooldownSec: cfg.resendCooldownSec,
    ...(process.env.NODE_ENV !== 'production' && !cfg.apiKey ? { devOtp: otp } : {}),
  };
}

export async function verifyOtp({ purpose, phone, otp, challengeId }) {
  const phoneNorm = normalizePhone(phone);
  if (phoneNorm.length !== 10) {
    return { ok: false, status: 400, error: 'Invalid phone number' };
  }
  const code = String(otp || '').trim();
  if (!code) {
    return { ok: false, status: 400, error: 'OTP is required' };
  }

  const cfg = await getOtpConfig();
  let rows;
  if (challengeId) {
    rows = await query(
      `SELECT * FROM auth_otp_challenges WHERE id = ? AND purpose = ? AND phone = ? LIMIT 1`,
      [challengeId, purpose, phoneNorm]
    );
  } else {
    rows = await query(
      `SELECT * FROM auth_otp_challenges
       WHERE purpose = ? AND phone = ? AND verified_at IS NULL
       ORDER BY id DESC LIMIT 1`,
      [purpose, phoneNorm]
    );
  }

  const challenge = rows[0];
  if (!challenge) {
    return { ok: false, status: 400, error: 'No active OTP found. Request a new code.' };
  }
  if (challenge.verified_at) {
    return { ok: false, status: 400, error: 'This OTP was already used.' };
  }
  if (new Date(challenge.expires_at) < new Date()) {
    return { ok: false, status: 400, error: 'OTP expired. Request a new code.' };
  }
  if (Number(challenge.attempt_count) >= cfg.maxVerifyAttempts) {
    return { ok: false, status: 429, error: 'Too many wrong attempts. Request a new code.' };
  }

  const match = await bcrypt.compare(code, challenge.otp_hash);
  if (!match) {
    await query('UPDATE auth_otp_challenges SET attempt_count = attempt_count + 1 WHERE id = ?', [
      challenge.id,
    ]);
    return { ok: false, status: 400, error: 'Incorrect verification code.' };
  }

  await query('UPDATE auth_otp_challenges SET verified_at = CURRENT_TIMESTAMP WHERE id = ?', [
    challenge.id,
  ]);

  const verificationToken = jwt.sign(
    {
      typ: 'otp_verified',
      purpose,
      phone: phoneNorm,
      challengeId: challenge.id,
      userId: challenge.user_id || undefined,
    },
    JWT_SECRET,
    { expiresIn: `${cfg.ttlMinutes + 5}m` }
  );

  return { ok: true, verificationToken, challengeId: challenge.id };
}

export function assertOtpVerificationToken(token, { purpose, phone }) {
  if (!token) return { ok: false, error: 'Phone verification required' };
  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch {
    return { ok: false, error: 'Verification expired. Please verify your phone again.' };
  }
  if (payload?.typ !== 'otp_verified' || payload?.purpose !== purpose) {
    return { ok: false, error: 'Invalid verification token' };
  }
  const phoneNorm = normalizePhone(phone);
  if (payload.phone !== phoneNorm) {
    return { ok: false, error: 'Phone number does not match verification' };
  }
  return { ok: true, payload };
}