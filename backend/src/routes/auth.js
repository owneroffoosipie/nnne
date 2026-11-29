import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query, getConnection } from '../db/index.js';
import {
  normalizeReferCode,
  findUserByReferCode,
  generateUniqueReferCode,
  generateUniqueClientId,
} from '../lib/referral.js';
import { getClientIp, trackUserIp, resolveInternetIp, flagUsersSharingIp, trackDeviceFingerprint } from '../lib/userIp.js';
import { resolveSignupLocation, backfillSignupLocationIfMissing } from '../lib/geoLocation.js';
import { signLoginToken, revokeSession, JWT_SECRET, JWT_EXPIRY } from '../lib/authSessions.js';
import { emitUserRegisteredWebhook } from '../lib/webhookPayloads.js';
import { resolveSignupUserStatus } from '../lib/signupApproval.js';
import { getOtpConfig, isOtpRequiredFor } from '../lib/otpConfig.js';
import { sendOtp, verifyOtp, assertOtpVerificationToken } from '../lib/otpService.js';

const router = Router();
const SALT_ROUNDS = 10;

function validateEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

function normalizePhone(v) {
  const digits = v.replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return digits;
}

/**
 * POST /api/auth/signup
 * Body: { name, email, phone, password }
 * Creates user with role 'user', status 'pending'. Returns 201 with user.
 */
router.post('/signup', async (req, res) => {
  try {
    // Check if new registration is disabled
    const regCheck = await query("SELECT `value` FROM app_settings WHERE `key` = 'disable_new_registration' LIMIT 1");
    if (regCheck && regCheck[0] && regCheck[0].value === '1') {
      return res.json({ stuck: true });
    }

    console.log('[signup] raw body:', req.body);
    const raw = req.body || {};
    const name = raw.name != null ? String(raw.name).trim() : '';
    const email = raw.email != null ? String(raw.email).trim() : '';
    const phone = raw.phone != null ? String(raw.phone).trim() : '';
    const password = raw.password != null ? String(raw.password) : '';
    // Single invite code: referral OR distributor (never both)
    const inviteCode = normalizeReferCode(
      raw.inviteCode ?? raw.referredByCode ?? raw.refer_code ?? raw.ref ?? raw.distributorCode
    );
    const hasSeparateReferral = Boolean(
      normalizeReferCode(raw.referredByCode ?? raw.refer_code ?? raw.ref)
    );
    const hasSeparateDistributor = Boolean(
      raw.distributorCode != null && String(raw.distributorCode).trim()
    );
    console.log('[signup] parsed:', { name, email, phone, password: password ? '[set]' : '[empty]' });

    if (!name) {
      return res.status(400).json({ error: 'Name is required' });
    }
    if (!email) {
      return res.status(400).json({ error: 'Email is required' });
    }
    if (!validateEmail(email)) {
      return res.status(400).json({ error: 'Enter a valid email address' });
    }
    if (!phone) {
      return res.status(400).json({ error: 'Phone number is required' });
    }
    const phoneNorm = normalizePhone(phone);
    if (phoneNorm.length !== 10) {
      return res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number' });
    }
    if (!password || typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }
    if (hasSeparateReferral && hasSeparateDistributor && !raw.inviteCode) {
      return res.status(400).json({
        error: 'Use either a referral code or a distributor code, not both',
      });
    }

    const emailVal = email.trim().toLowerCase();
    const password_hash = await bcrypt.hash(password.trim(), SALT_ROUNDS);

    if (await isOtpRequiredFor('signup')) {
      const otpCheck = assertOtpVerificationToken(raw.otpVerificationToken, {
        purpose: 'signup',
        phone: phoneNorm,
      });
      if (!otpCheck.ok) {
        return res.status(400).json({ error: otpCheck.error });
      }
    }

    const status = await resolveSignupUserStatus();

    let referredByCode = null;
    let referredByUserId = null;
    let distributorCodeNorm = null;
    let distributorUserId = null;

    if (inviteCode) {
      const codeOwner = await findUserByReferCode(inviteCode);
      if (!codeOwner) {
        return res.status(400).json({ error: 'Invalid referral or distributor code' });
      }
      if (codeOwner.role === 'distributor') {
        if (codeOwner.status !== 'approved') {
          return res.status(400).json({ error: 'This distributor code is inactive' });
        }
        distributorCodeNorm = String(codeOwner.ownReferCode || inviteCode).slice(0, 32);
        distributorUserId = codeOwner.id;
      } else {
        referredByCode = String(codeOwner.ownReferCode || inviteCode);
        referredByUserId = codeOwner.id;
      }
    }

    const conn = await getConnection();
    try {
      await conn.beginTransaction();

      const ownReferCode = await generateUniqueReferCode(async (sql, params) => {
        const [rows] = await conn.execute(sql, params);
        return rows;
      });
      const clientId = await generateUniqueClientId(async (sql, params) => {
        const [rows] = await conn.execute(sql, params);
        return rows;
      });

      const signupLocation = await resolveSignupLocation(req, {
        internetIp: raw.internetIp ?? raw.publicIp,
      });
      const signupIp = signupLocation.ip || resolveInternetIp(req, raw.internetIp ?? raw.publicIp);

      const [insertResult] = await conn.execute(
        `INSERT INTO users
          (name, email, phone, email_or_phone, password_hash, role, status, client_id,
           own_refer_code, referred_by_code, referred_by_user_id, distributor_code, distributor_user_id,
           signup_ip, signup_state, signup_city, signup_country,
           last_ip, last_ip_at, visible_to_sales)
         VALUES (?, ?, ?, ?, ?, 'user', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, 1)`,
        [
          name.trim(),
          emailVal,
          phoneNorm,
          emailVal,
          password_hash,
          status,
          clientId,
          ownReferCode,
          referredByCode,
          referredByUserId,
          distributorCodeNorm,
          distributorUserId,
          signupIp,
          signupLocation.state,
          signupLocation.city,
          signupLocation.country,
          signupIp,
        ]
      );

      await conn.commit();

      const rows = await query(
        `SELECT id, name, email, phone, role, status, client_id AS clientId, own_refer_code AS ownReferCode,
                referred_by_code AS referredByCode, distributor_code AS distributorCode,
                enable_limit_gtt AS enableLimitGtt,
                signup_state AS signupState, signup_city AS signupCity, signup_country AS signupCountry,
                created_at AS createdAt
         FROM users WHERE id = ?`,
        [insertResult.insertId]
      );
      const user = rows[0];

      // Ensure session row + re-run sharing check (covers race with parallel signups)
      const resolvedIp = signupIp || resolveInternetIp(req, raw.internetIp ?? raw.publicIp);
      const deviceFp = raw.deviceFp || raw.deviceFingerprint || null;
      trackUserIp(user.id, resolvedIp)
        .then(() => (resolvedIp ? flagUsersSharingIp(resolvedIp) : null))
        .then(() => trackDeviceFingerprint(user.id, deviceFp, req.headers?.['user-agent']))
        .catch((err) => console.error('[auth/signup] ip/device track failed:', err?.message || err));
      emitUserRegisteredWebhook(user.id).catch(() => {});

      // Only auto-login when already approved (paper mode). Pending users wait for admin.
      if (user.status === 'approved') {
        const { token } = await signLoginToken(
          { userId: user.id, role: user.role, email: user.email },
          req
        );
        return res.status(201).json({
          message: 'Account created successfully. Logging you in...',
          user,
          token,
          requiresApproval: false,
        });
      }

      return res.status(201).json({
        message: 'Account created. Pending admin approval before you can sign in.',
        user,
        requiresApproval: true,
      });
    } catch (txErr) {
      await conn.rollback();
      throw txErr;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('Signup error:', err.code || err.message, err);
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'An account with this email or phone already exists' });
    }
    if (err.code === 'ER_NO_SUCH_TABLE') {
      return res.status(500).json({ error: 'Database not set up. Run migrations.' });
    }
    if (err.code === 'ER_BAD_DB_ERROR' || err.code === 'ER_NO_DB_ERROR') {
      return res.status(500).json({ error: 'Database not selected or missing.' });
    }
    if (err.code === 'ECONNREFUSED' || err.code === 'ER_ACCESS_DENIED_ERROR') {
      return res.status(500).json({ error: 'Cannot connect to database.' });
    }
    const message =
      process.env.NODE_ENV === 'production'
        ? 'Could not create account. Please try again.'
        : (err.message || String(err));
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/auth/login
 * Body: { emailOrPhone, password }
 * Returns 200 { user, token } if status is 'approved'. 403 if pending/rejected.
 */
router.post('/login', async (req, res) => {
  try {
    // Check if logins are disabled
    const loginCheck = await query("SELECT `value` FROM app_settings WHERE `key` = 'disable_all_logins' LIMIT 1");
    if (loginCheck && loginCheck[0] && loginCheck[0].value === '1') {
      return res.json({ stuck: true });
    }

    const body = req.body || {};
    const { emailOrPhone, password } = body;
    // If body has signup fields, request was sent to wrong endpoint
    if (body.name != null && body.phone != null && body.email != null && emailOrPhone == null) {
      return res.status(400).json({
        error: 'This is the login endpoint. For new accounts use the signup page at /signup.',
      });
    }
    if (!emailOrPhone || typeof emailOrPhone !== 'string' || !emailOrPhone.trim()) {
      return res.status(400).json({ error: 'Phone or email is required' });
    }
    if (!password || typeof password !== 'string') {
      return res.status(400).json({ error: 'Password is required' });
    }

    const key = emailOrPhone.trim().toLowerCase();
    const phoneNorm = normalizePhone(key);

    const rows = await query(
      `SELECT id, name, email, phone, password_hash, role, status,
              client_id AS clientId, own_refer_code AS ownReferCode, enable_limit_gtt AS enableLimitGtt,
              (mpin_hash IS NOT NULL AND mpin_hash <> '') AS hasMpin
       FROM users 
       WHERE email = ? OR phone = ? OR (email_or_phone = ? AND email_or_phone IS NOT NULL) LIMIT 1`,
      [key, phoneNorm || null, key]
    );

    const user = rows[0];
    if (!user) {
      return res.status(401).json({ error: 'Invalid email/phone or password' });
    }

    const match = await bcrypt.compare(password.trim(), user.password_hash);
    if (!match) {
      return res.status(401).json({ error: 'Invalid email/phone or password' });
    }

    if (user.status !== 'approved') {
      const accountStatus = String(user.status || 'pending');
      let error =
        'Your account is not approved for login. Contact support if you need help.';
      if (accountStatus === 'pending') {
        error =
          'Your account is pending admin approval. You can sign in after an admin approves it.';
      } else if (accountStatus === 'rejected') {
        error =
          'Your account was rejected by an admin. Contact support if you believe this is a mistake.';
      } else if (accountStatus === 'suspended') {
        error =
          'Your account has been suspended. Contact support for help.';
      }
      return res.status(403).json({
        error,
        status: accountStatus,
        code: 'ACCOUNT_NOT_APPROVED',
      });
    }

    if (await isOtpRequiredFor('login') && user.phone) {
      const ip = resolveInternetIp(req, body.internetIp ?? body.publicIp) || getClientIp(req);
      const sent = await sendOtp({
        purpose: 'login',
        phone: user.phone,
        ip,
        userId: user.id,
      });
      if (!sent.ok) {
        return res.status(sent.status || 500).json({ error: sent.error || 'Could not send login OTP' });
      }
      return res.json({
        requiresOtp: true,
        purpose: 'login',
        challengeId: sent.challengeId,
        phone: user.phone,
        expiresInSec: sent.expiresInSec,
        message: 'Enter the verification code sent to your mobile.',
        ...(sent.devOtp ? { devOtp: sent.devOtp } : {}),
      });
    }

    const jwtPayload = { userId: user.id, role: user.role, email: user.email };
    // Same claims as /api/distributor/auth/login so one token works for panel + trading app
    if (user.role === 'distributor') {
      jwtPayload.distributorId = user.id;
      jwtPayload.code = String(user.ownReferCode || '').trim().toUpperCase();
    }

    const { token } = await signLoginToken(jwtPayload, req);

    const internetIp = body.internetIp ?? body.publicIp;
    const deviceFp = body.deviceFp || body.deviceFingerprint || null;
    trackUserIp(user.id, resolveInternetIp(req, internetIp))
      .then(() => trackDeviceFingerprint(user.id, deviceFp, req.headers?.['user-agent']))
      .catch(() => {});
    backfillSignupLocationIfMissing(user.id, req, { internetIp }).catch(() => {});

    const { password_hash: _, ownReferCode, ...rest } = user;
    const safeUser = {
      ...rest,
      hasMpin: Boolean(Number(user.hasMpin)),
      ...(user.role === 'distributor' ? { code: jwtPayload.code, ownReferCode } : {}),
    };
    res.json({ user: safeUser, token });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

/**
 * GET /api/auth/otp/config — public flags for client (no API key).
 */
router.get('/otp/config', async (_req, res) => {
  try {
    const cfg = await getOtpConfig();
    res.json({
      otpEnabled: cfg.masterEnabled,
      signupOtp: cfg.masterEnabled && cfg.signup,
      loginOtp: cfg.masterEnabled && cfg.login,
      withdrawOtp: cfg.masterEnabled && cfg.withdraw,
      forgotPasswordOtp: cfg.masterEnabled && cfg.forgotPassword,
      otpLength: cfg.otpLength,
      resendCooldownSec: cfg.resendCooldownSec,
    });
  } catch (err) {
    console.error('[auth/otp/config]', err);
    res.json({
      otpEnabled: false,
      signupOtp: false,
      loginOtp: false,
      withdrawOtp: false,
      forgotPasswordOtp: false,
      otpLength: 4,
      resendCooldownSec: 60,
    });
  }
});

/**
 * POST /api/auth/otp/send — body: { purpose, phone }
 */
router.post('/otp/send', async (req, res) => {
  try {
    const body = req.body || {};
    const purpose = String(body.purpose || 'signup').toLowerCase();
    const phone = body.phone;
    const ip = resolveInternetIp(req, body.internetIp ?? body.publicIp) || getClientIp(req);
    const result = await sendOtp({ purpose, phone, ip });
    if (!result.ok) {
      return res.status(result.status || 400).json({
        error: result.error,
        retryAfterSec: result.retryAfterSec,
      });
    }
    return res.json({
      ok: true,
      challengeId: result.challengeId,
      expiresInSec: result.expiresInSec,
      cooldownSec: result.cooldownSec,
      ...(result.devOtp ? { devOtp: result.devOtp } : {}),
    });
  } catch (err) {
    console.error('[auth/otp/send]', err);
    res.status(500).json({ error: 'Could not send verification code' });
  }
});

/**
 * POST /api/auth/otp/verify — body: { purpose, phone, otp, challengeId? }
 */
router.post('/otp/verify', async (req, res) => {
  try {
    const body = req.body || {};
    const purpose = String(body.purpose || 'signup').toLowerCase();
    const result = await verifyOtp({
      purpose,
      phone: body.phone,
      otp: body.otp,
      challengeId: body.challengeId,
    });
    if (!result.ok) {
      return res.status(result.status || 400).json({ error: result.error });
    }
    return res.json({
      ok: true,
      verificationToken: result.verificationToken,
      challengeId: result.challengeId,
    });
  } catch (err) {
    console.error('[auth/otp/verify]', err);
    res.status(500).json({ error: 'Could not verify code' });
  }
});

/**
 * POST /api/auth/login/verify-otp
 * Body: { challengeId, phone, otp, emailOrPhone, password } — password re-checked for security.
 */
router.post('/login/verify-otp', async (req, res) => {
  try {
    const body = req.body || {};
    const { challengeId, phone, otp, emailOrPhone, password } = body;
    if (!emailOrPhone || !password) {
      return res.status(400).json({ error: 'Credentials are required' });
    }

    const key = String(emailOrPhone).trim().toLowerCase();
    const phoneNorm = normalizePhone(key);
    const rows = await query(
      `SELECT id, name, email, phone, password_hash, role, status,
              client_id AS clientId, own_refer_code AS ownReferCode, enable_limit_gtt AS enableLimitGtt,
              (mpin_hash IS NOT NULL AND mpin_hash <> '') AS hasMpin
       FROM users
       WHERE email = ? OR phone = ? OR (email_or_phone = ? AND email_or_phone IS NOT NULL) LIMIT 1`,
      [key, phoneNorm || null, key]
    );
    const user = rows[0];
    if (!user || !(await bcrypt.compare(String(password).trim(), user.password_hash))) {
      return res.status(401).json({ error: 'Invalid email/phone or password' });
    }
    if (user.status !== 'approved') {
      return res.status(403).json({ error: 'Account is not approved for login', code: 'ACCOUNT_NOT_APPROVED' });
    }

    const verified = await verifyOtp({
      purpose: 'login',
      phone: phone || user.phone,
      otp,
      challengeId,
    });
    if (!verified.ok) {
      return res.status(verified.status || 400).json({ error: verified.error });
    }

    const jwtPayload = { userId: user.id, role: user.role, email: user.email };
    if (user.role === 'distributor') {
      jwtPayload.distributorId = user.id;
      jwtPayload.code = String(user.ownReferCode || '').trim().toUpperCase();
    }
    const { token } = await signLoginToken(jwtPayload, req);
    const internetIp = body.internetIp ?? body.publicIp;
    const deviceFp = body.deviceFp || body.deviceFingerprint || null;
    trackUserIp(user.id, resolveInternetIp(req, internetIp))
      .then(() => trackDeviceFingerprint(user.id, deviceFp, req.headers?.['user-agent']))
      .catch(() => {});

    const { password_hash: _, ownReferCode, ...rest } = user;
    const safeUser = {
      ...rest,
      hasMpin: Boolean(Number(user.hasMpin)),
      ...(user.role === 'distributor' ? { code: jwtPayload.code, ownReferCode } : {}),
    };
    return res.json({ user: safeUser, token });
  } catch (err) {
    console.error('[auth/login/verify-otp]', err);
    res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

/**
 * POST /api/auth/logout
 * Revokes the current session (device) so the token stops working.
 */
router.post('/logout', async (req, res) => {
  try {
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
    if (!token) return res.json({ ok: true });
    let payload;
    try {
      payload = jwt.verify(token, JWT_SECRET);
    } catch {
      return res.json({ ok: true });
    }
    if (payload?.jti && payload?.userId && !payload?.impersonation) {
      await revokeSession(payload.jti, payload.userId);
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('[logout]', err);
    res.json({ ok: true });
  }
});

export default router;
