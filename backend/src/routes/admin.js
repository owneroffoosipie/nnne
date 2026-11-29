import { Router } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { query, getConnection } from '../db/index.js';
import * as tickEngine from '../tickEngine.js';
import * as cryptoTickEngine from '../cryptoTickEngine.js';
import * as lseTickEngine from '../lseTickEngine.js';
import * as gttService from '../gttService.js';
import * as portfolioMonitor from '../portfolioMonitorService.js';
import * as carryForwardMonitor from '../carryForwardMonitorService.js';
import * as instrumentMaintainMonitor from '../instrumentMaintainMonitorService.js';
import * as kiteTokenRenewal from '../kiteTokenRenewalService.js';
import {
  getKiteAutoLoginSettings,
  getKiteAutoLoginPublicStatus,
  saveKiteAutoLoginSettings,
} from '../lib/kiteAutoLogin.js';
import { analyzeGroupTrading } from '../lib/groupTradingDetect.js';
import { getServiceLogs, clearServiceLogs } from '../lib/serviceLogBuffer.js';
import { listTradingTaxes, replaceTradingTaxes } from '../lib/tradingTaxes.js';
import { processFirstDepositReferralReward, ensureUserClientId, normalizeReferCode, findUserByReferCode, generateUniqueReferCode, generateUniqueClientId, getReferralSettings } from '../lib/referral.js';
import { emitUserRegisteredWebhook, emitDepositWebhook, emitWithdrawalWebhook } from '../lib/webhookPayloads.js';
import { processDistributorDepositCommission, mapDistributorEarningsRow } from '../lib/distributorEarnings.js';
import {
  clearIpFlagTemporary,
  clearIpFlagPermanent,
  revokeIpFlagExempt,
  listUsersOnIp,
  listFlaggedIpGroups,
  reconcileAllIpFlags,
} from '../lib/userIp.js';
import { getUsersByStateRanklist, getUsersByCityRanklist } from '../lib/geoLocation.js';
import { closeOptionPosition } from '../lib/closeOptionPosition.js';
import { closeStockLong, closeStockShort, closeUsStockLong, closeUsStockShort } from '../lib/stockPosition.js';
import { closeCryptoPosition } from '../lib/cryptoPosition.js';
import { closeInternationalPosition, segmentForMarket, getInternationalInstrument } from '../lib/internationalPosition.js';
import { getEffectiveLossLimit, getEffectiveLossLimitPercent, isPaperMode } from '../lib/paperTrading.js';
import { getWalletSummary } from '../lib/leverage.js';
import { getTradingPolicySettings } from '../lib/tradingPolicy.js';
import { getPositionMarkPrice, getOptionPositionMarkPrice } from '../lib/spreadMarketPrice.js';
import { getUserMarginRiskSummary } from '../lib/marginRisk.js';
import {
  getEffectiveMaxConcurrentSessions,
  invalidateSessionLimitCache,
  kickUserSessions,
} from '../lib/authSessions.js';
import {
  getUserBrokerageConfig,
  setUserBrokerageAmount,
  replaceUserBrokerageSettings,
} from '../lib/brokerage.js';
import {
  getUserLeverageConfig,
  replaceUserLeverageSettings,
  clearUserLeverageSettings,
} from '../lib/userLeverage.js';
import { invalidateBonusWalletCache } from '../lib/bonusWallet.js';
import {
  getUserInstrumentAccess,
  replaceMarketBlocks,
  getBlockedInstrumentMap,
  purgeInaccessibleWatchlistItems,
} from '../lib/instrumentAccess.js';
import {
  getGlobalInstrumentLotLimits,
  getGlobalInstrumentLotLimitsAll,
  replaceMarketLotLimits,
  replaceGlobalMarketLotLimits,
} from '../lib/instrumentLotLimits.js';
import { fetchUserFullReport, reportToCsv } from '../lib/userReport.js';
import { validateKiteApiSecret, validateKiteCredentialPair } from '../lib/kiteClient.js';
import { fetchFinancialAnalytics, getKiteCallbackUrl } from '../lib/adminAnalytics.js';
import { fetchPositionTimeline } from '../lib/positionTimeline.js';
import {
  attachPendingGttMixedPositions,
  attachPendingGttToPositions,
  fetchAdminPendingOrders,
  fetchPendingExitGttMap,
} from '../lib/adminPendingGtt.js';
import { sendNotificationPush, isFcmConfigured, getPushDebugSummary } from '../lib/fcmService.js';
import {
  resolveNotificationUserIds,
  insertNotificationRecipients,
} from '../lib/notificationTargets.js';
import {
  createMessage,
  getOrCreateThread,
  getThreadById,
  listMessages,
  listThreadsForAdmin,
  markThreadRead,
  countUnreadForIdentity,
  hideThread,
  unhideThread,
  banThread,
  unbanThread,
  searchChatMessages,
} from '../lib/chat.js';
import { getImageUploadQuota, setImageLimitOverride } from '../lib/chatImages.js';
import { notifyChatParticipantPush } from '../lib/chatPush.js';
import { maskPhone } from '../lib/maskPhone.js';
import { chatImageUpload } from './chat.js';
import {
  requireAdmin as requireAdminAuth,
  requireSuperAdmin,
  requireAdminUsersDestructive,
  requirePermission,
  enforceAdminPathPermission,
  ADMIN_PERMISSION_DEFS,
  loadAdminPermissions,
  ensureDefaultPermissions,
  setAdminPermission,
  setAdminPermissionsBulk,
} from '../lib/adminAuth.js';
import {
  getOnlineCount,
  getOnlineUserIds,
  attachPresenceToUsers,
  isUserOnline,
} from '../lib/presence.js';
import { APP_NAME } from '../lib/branding.js';
import {
  getDestructivePasswordStatus,
  setDestructivePassword,
  verifyDestructivePassword,
} from '../lib/destructiveActionAuth.js';
import {
  clearUserTradingHistory,
  deleteUserAccount,
} from '../lib/destructiveUserActions.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(__dirname, '../../../uploads');

// Ensure upload dirs exist
['logos', 'qr', 'broker_qr', 'fd_plans', 'chat', 'landing', 'notifications', 'homepage_banners'].forEach((d) => fs.mkdirSync(path.join(UPLOADS_DIR, d), { recursive: true }));

function diskStorage(subfolder) {
  return multer.diskStorage({
    destination: (req, file, cb) => cb(null, path.join(UPLOADS_DIR, subfolder)),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.png';
      cb(null, `${subfolder}-${Date.now()}${ext}`);
    },
  });
}

const logoUpload = multer({
  storage: diskStorage('logos'),
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) return cb(new Error('Only image files allowed'));
    cb(null, true);
  },
});

const qrUpload = multer({
  storage: diskStorage('qr'),
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) return cb(new Error('Only image files allowed'));
    cb(null, true);
  },
});

const fdPlanUpload = multer({
  storage: diskStorage('fd_plans'),
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) return cb(new Error('Only image files allowed'));
    cb(null, true);
  },
});

const notificationUpload = multer({
  storage: diskStorage('notifications'),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) return cb(new Error('Only image files allowed'));
    cb(null, true);
  },
});

const LANDING_UPLOAD_MAX_BYTES = 25 * 1024 * 1024; // 25 MB (nginx allows 64M)

const landingUpload = multer({
  storage: diskStorage('landing'),
  limits: { fileSize: LANDING_UPLOAD_MAX_BYTES },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) return cb(new Error('Only image files allowed'));
    cb(null, true);
  },
});

const homepageBannerUpload = multer({
  storage: diskStorage('homepage_banners'),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const mime = String(file.mimetype || '');
    const ext = path.extname(String(file.originalname || '')).toLowerCase();
    const imageExts = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.bmp', '.avif']);
    if (mime.startsWith('image/') || imageExts.has(ext)) return cb(null, true);
    return cb(new Error('Only image files allowed'));
  },
});

const router = Router();
const JWT_SECRET = process.env.JWT_SECRET || 'change-me-in-production';
const SALT_ROUNDS = 10;

const SETTINGS_KEYS = [
  'app_name', 'app_logo_url', 'app_logo_dark_url', 'app_type', 'brokerage_amount', 'brokerage_enabled',
  'option_transfer_multiplier', 'stocks_transfer_multiplier',
  'market_start_1', 'market_end_1', 'market_start_2', 'market_end_2',
  'market_new_trade_cutoff_1', 'market_new_trade_cutoff_2',
  'weekend_holiday', 'today_holiday', 'today_holiday_date',
  'equity_trading_halted', 'mcx_trading_halted',
  'equity_today_holiday', 'equity_today_holiday_date',
  'mcx_today_holiday', 'mcx_today_holiday_date',
  // payment
  'upi_id', 'payment_qr_url',
  'min_deposit_amount', 'min_withdraw_amount',
  'withdraw_timing_enabled', 'withdraw_allowed_start', 'withdraw_allowed_end',
  'broker_qr_resolution_mode',
  'bank_account_name', 'bank_account_number', 'bank_ifsc', 'bank_branch', 'bank_name',
  'deposit_upi_accounts', 'deposit_bank_accounts', 'deposit_usdt_config',
  // support
  'support_telegram', 'support_whatsapp', 'support_phone', 'support_email',
  // kite
  'kite_api_key', 'kite_api_secret', 'kite_access_token',
  'kite_user_id', 'kite_password', 'kite_totp_secret',
  'kite_auto_renew_enabled', 'kite_auto_renew_check_time',
  'kite_auto_renew_retry_minutes', 'kite_auto_renew_max_attempts',
  'kite_auto_renew_last_run_date', 'kite_auto_renew_last_status',
  // binance / crypto
  'binance_enabled', 'binance_rest_base_url', 'binance_ws_base_url', 'binance_default_quote',
  'crypto_trading_halted',
  // forex / comex / us stocks
  'forex_enabled', 'forex_market_start', 'forex_market_end', 'forex_new_trade_cutoff',
  'forex_trading_halted', 'forex_today_holiday', 'forex_today_holiday_date', 'forex_weekend_holiday',
  'comex_enabled', 'comex_market_start', 'comex_market_end', 'comex_new_trade_cutoff',
  'comex_trading_halted', 'comex_today_holiday', 'comex_today_holiday_date',
  'indices_enabled', 'indices_market_start', 'indices_market_end', 'indices_new_trade_cutoff',
  'indices_trading_halted', 'indices_today_holiday', 'indices_today_holiday_date',
  'us_stocks_enabled', 'us_stocks_market_start', 'us_stocks_market_end', 'us_stocks_new_trade_cutoff',
  'us_stocks_trading_halted', 'us_stocks_today_holiday', 'us_stocks_today_holiday_date', 'us_stocks_weekend_holiday',
  // london strategic edge (forex / comex / indices / us stocks)
  'lse_enabled', 'lse_ws_url', 'lse_api_keys',
  // leverage
  'leverage_stocks_intraday', 'leverage_stocks_carry',
  'leverage_options_intraday', 'leverage_options_carry',
  'leverage_futures_intraday', 'leverage_futures_carry',
  'leverage_nfo_index_intraday', 'leverage_nfo_index_carry',
  'leverage_mcx_intraday', 'leverage_mcx_carry',
  'leverage_crypto_intraday', 'leverage_crypto_carry',
  'leverage_forex_intraday', 'leverage_forex_carry',
  'leverage_comex_intraday', 'leverage_comex_carry',
  'leverage_indices_intraday', 'leverage_indices_carry',
  'leverage_us_stocks_intraday', 'leverage_us_stocks_carry',
  // risk
  'app_loss_limit_percent',
  'margin_call_level_percent',
  'min_free_margin_to_trade',
  'bonus_wallet_usage_percent',
  'max_concurrent_sessions_default',
  'carry_forward_check_time',
  'instrument_maintain_check_time',
  'option_sell_intraday_margin',
  'option_sell_carry_margin',
  'policy_profit_exit_hold_minutes',
  'policy_profit_sl_tp_hold_minutes',
  // referral
  'refer_commission_percent',
  'refer_commission_cap',
  'referral_transfer_requires_approval',
  'show_ltp_ui',
  'trading_price_mode',
  'option_spread_percent',
  'option_spread_cap_rs',
  'mcx_option_spread_percent',
  'mcx_option_spread_cap_rs',
  'beta_popup_enabled',
  'beta_popup_title',
  'beta_popup_message',
  'beta_popup_version',
  // position netting (1 = auto-net opposite side on order)
  'position_netting_stocks',
  'position_netting_us_stocks',
  'position_netting_crypto',
  'position_netting_forex',
  'position_netting_comex',
  'position_netting_indices',
  'position_netting_options',
  'position_netting_futures',
  'position_netting_mcx',
  // Firebase / FCM (service account — admin only)
  'firebase_enabled',
  'firebase_api_key',
  'firebase_auth_domain',
  'firebase_project_id',
  'firebase_messaging_sender_id',
  'firebase_app_id',
  'firebase_vapid_key',
  'firebase_client_email',
  'firebase_private_key',
  'push_debug_enabled',
  'admin_push_chat_enabled',
  'admin_push_deposit_enabled',
  'admin_push_withdrawal_enabled',
  // SMS OTP (Renflair)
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
  'signup_requires_admin_approval',
  'disable_new_registration',
  'disable_all_logins',
];

/* ─── Auth middleware (admin + super_admin + path permissions) ─ */
function requireAdmin(req, res, next) {
  requireAdminAuth(req, res, () => enforceAdminPathPermission(req, res, next));
}

const requireBannerAdmin = requirePermission('overview');

/* ─── GET /api/admin/me/permissions ───────────────────────────── */
router.get('/me/permissions', requireAdminAuth, async (req, res) => {
  try {
    res.json({
      role: req.admin.role,
      permissions: req.admin.permissions,
      permissionDefs: ADMIN_PERMISSION_DEFS,
      isSuperAdmin: req.admin.role === 'super_admin',
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load permissions' });
  }
});

/* ─── Super-admin: manage admins ─────────────────────────────── */
router.get('/admins', requireSuperAdmin, async (req, res) => {
  try {
    const rows = await query(
      `SELECT id, name, email, phone, role, status, created_at AS createdAt
       FROM users
       WHERE role IN ('admin', 'super_admin')
       ORDER BY FIELD(role, 'super_admin', 'admin'), id ASC`
    );
    const admins = [];
    for (const row of rows || []) {
      const permissions = await loadAdminPermissions(row.id, row.role);
      admins.push({ ...row, permissions });
    }
    res.json({ admins, permissionDefs: ADMIN_PERMISSION_DEFS });
  } catch (err) {
    console.error('[admin/admins GET]', err);
    res.status(500).json({ error: err.message || 'Failed to list admins' });
  }
});

router.post('/admins', requireSuperAdmin, async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const phone = String(req.body?.phone || '').trim() || null;
    const password = String(req.body?.password || '');
    const role = req.body?.role === 'super_admin' ? 'super_admin' : 'admin';

    if (!name || name.length < 2) return res.status(400).json({ error: 'Name is required' });
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Valid email is required' });
    }
    if (!password || password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const existing = await query('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
    if (existing?.length) return res.status(409).json({ error: 'Email already in use' });

    const hash = await bcrypt.hash(password, SALT_ROUNDS);
    const result = await query(
      `INSERT INTO users (name, email, phone, email_or_phone, password_hash, role, status)
       VALUES (?, ?, ?, ?, ?, ?, 'approved')`,
      [name, email, phone, email, hash, role]
    );
    let userId = result?.insertId;
    if (!userId) {
      const created = await query('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
      userId = created?.[0]?.id;
    }
    if (!userId) return res.status(500).json({ error: 'Failed to create admin' });

    if (role === 'admin') {
      await ensureDefaultPermissions(userId);
    }
    if (req.body?.permissions && role === 'admin') {
      await setAdminPermissionsBulk(userId, req.body.permissions);
    }

    const permissions = await loadAdminPermissions(userId, role);
    const rows = await query(
      `SELECT id, name, email, phone, role, status, created_at AS createdAt FROM users WHERE id = ?`,
      [userId]
    );
    res.status(201).json({ admin: { ...rows[0], permissions } });
  } catch (err) {
    console.error('[admin/admins POST]', err);
    res.status(500).json({ error: err.message || 'Failed to create admin' });
  }
});

router.patch('/admins/:id/permissions', requireSuperAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const target = await query(
      `SELECT id, name, email, phone, role, status, created_at AS createdAt
       FROM users WHERE id = ? AND role IN ('admin', 'super_admin') LIMIT 1`,
      [id]
    );
    if (!target?.length) return res.status(404).json({ error: 'Admin not found' });
    if (target[0].role === 'super_admin') {
      return res.status(400).json({ error: 'Super admin always has full permissions' });
    }

    const { permission, enabled, permissions } = req.body || {};
    let next;
    if (permissions && typeof permissions === 'object') {
      next = await setAdminPermissionsBulk(id, permissions);
    } else if (permission) {
      await setAdminPermission(id, String(permission), !!enabled);
      next = await loadAdminPermissions(id, 'admin');
    } else {
      return res.status(400).json({ error: 'Provide permission+enabled or permissions object' });
    }

    res.json({ admin: { ...target[0], permissions: next } });
  } catch (err) {
    console.error('[admin/admins permissions]', err);
    res.status(500).json({ error: err.message || 'Failed to update permissions' });
  }
});

router.patch('/admins/:id/role', requireSuperAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const role = req.body?.role;
    if (!['admin', 'super_admin'].includes(role)) {
      return res.status(400).json({ error: 'Role must be admin or super_admin' });
    }
    if (id === req.admin.userId && role !== 'super_admin') {
      return res.status(400).json({ error: 'Cannot demote your own super admin account' });
    }
    const target = await query(
      `SELECT id FROM users WHERE id = ? AND role IN ('admin', 'super_admin') LIMIT 1`,
      [id]
    );
    if (!target?.length) return res.status(404).json({ error: 'Admin not found' });

    await query('UPDATE users SET role = ? WHERE id = ?', [role, id]);
    if (role === 'admin') await ensureDefaultPermissions(id);

    const rows = await query(
      `SELECT id, name, email, phone, role, status, created_at AS createdAt FROM users WHERE id = ?`,
      [id]
    );
    const permissions = await loadAdminPermissions(id, role);
    res.json({ admin: { ...rows[0], permissions } });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to update admin role' });
  }
});

router.patch('/admins/:id/status', requireSuperAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const status = req.body?.status;
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'status must be approved or rejected' });
    }
    if (id === req.admin.userId) {
      return res.status(400).json({ error: 'Cannot deactivate your own account' });
    }
    const result = await query(
      `UPDATE users SET status = ? WHERE id = ? AND role IN ('admin', 'super_admin')`,
      [status, id]
    );
    if (!result?.affectedRows && result?.affectedRows !== 0) {
      // query helper may not return affectedRows — verify
    }
    const rows = await query(
      `SELECT id, name, email, phone, role, status, created_at AS createdAt FROM users WHERE id = ? AND role IN ('admin', 'super_admin')`,
      [id]
    );
    if (!rows?.length) return res.status(404).json({ error: 'Admin not found' });
    const permissions = await loadAdminPermissions(rows[0].id, rows[0].role);
    res.json({ admin: { ...rows[0], permissions } });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to update status' });
  }
});

const USER_FIELDS = `
  id, name, profile_picture AS profilePicture, email, phone, role, status, kyc_status,
  client_id AS clientId,
  own_refer_code AS ownReferCode, referred_by_code AS referredByCode, distributor_code AS distributorCode,
  last_ip AS lastIp, last_ip_at AS lastIpAt,
  ip_flagged AS ipFlagged, ip_flagged_at AS ipFlaggedAt, ip_flag_exempt AS ipFlagExempt,
  main_wallet_balance, admin_margin_hold AS adminMarginHold, referral_wallet_balance,
  bonus_wallet_balance, bonus_usage_percent,
  options_balance, options_loss_limit, loss_limit_percent, brokerage_amount AS brokerageAmount,
  policy_profit_exit_hold_minutes AS policyProfitExitHoldMinutes,
  policy_profit_sl_tp_hold_minutes AS policyProfitSlTpHoldMinutes,
  stocks_balance, stocks_loss_limit,
  enable_fds AS enableFds, enable_stocks AS enableStocks,
  enable_options AS enableOptions, enable_mcx AS enableMcx,
  enable_futures AS enableFutures, enable_crypto AS enableCrypto,
  enable_forex AS enableForex, enable_comex AS enableComex, enable_indices AS enableIndices, enable_us_stocks AS enableUsStocks,
  enable_withdrawals AS enableWithdrawals,
  enable_deposits AS enableDeposits,
  enable_limit_gtt AS enableLimitGtt,
  max_concurrent_sessions AS maxConcurrentSessions,
  visible_to_sales AS visibleToSales, visible_to_rm AS visibleToRm,
  assigned_sales_id AS assignedSalesId, assigned_rm_id AS assignedRmId,
  (SELECT s.name FROM users s WHERE s.id = users.assigned_sales_id LIMIT 1) AS assignedSalesName,
  (SELECT r.name FROM users r WHERE r.id = users.assigned_rm_id LIMIT 1) AS assignedRmName,
  signup_ip AS signupIp, signup_state AS signupState, signup_city AS signupCity, signup_country AS signupCountry,
  is_demo AS isDemo,
  (mpin_hash IS NOT NULL AND mpin_hash <> '') AS hasMpin,
  created_at AS createdAt, updated_at AS updatedAt, last_seen_at AS lastSeenAt
`;
const USER_FIELDS_NO_KYC = `
  id, name, email, phone, role, status,
  client_id AS clientId,
  own_refer_code AS ownReferCode, referred_by_code AS referredByCode, distributor_code AS distributorCode,
  last_ip AS lastIp, last_ip_at AS lastIpAt,
  ip_flagged AS ipFlagged, ip_flagged_at AS ipFlaggedAt, ip_flag_exempt AS ipFlagExempt,
  main_wallet_balance, admin_margin_hold AS adminMarginHold, referral_wallet_balance,
  bonus_wallet_balance, bonus_usage_percent,
  options_balance, options_loss_limit, loss_limit_percent, brokerage_amount AS brokerageAmount,
  policy_profit_exit_hold_minutes AS policyProfitExitHoldMinutes,
  policy_profit_sl_tp_hold_minutes AS policyProfitSlTpHoldMinutes,
  stocks_balance, stocks_loss_limit,
  enable_fds AS enableFds, enable_stocks AS enableStocks,
  enable_options AS enableOptions, enable_mcx AS enableMcx,
  enable_futures AS enableFutures, enable_crypto AS enableCrypto,
  enable_forex AS enableForex, enable_comex AS enableComex, enable_indices AS enableIndices, enable_us_stocks AS enableUsStocks,
  enable_withdrawals AS enableWithdrawals,
  enable_deposits AS enableDeposits,
  enable_limit_gtt AS enableLimitGtt,
  max_concurrent_sessions AS maxConcurrentSessions,
  visible_to_sales AS visibleToSales, visible_to_rm AS visibleToRm,
  assigned_sales_id AS assignedSalesId, assigned_rm_id AS assignedRmId,
  (SELECT s.name FROM users s WHERE s.id = users.assigned_sales_id LIMIT 1) AS assignedSalesName,
  (SELECT r.name FROM users r WHERE r.id = users.assigned_rm_id LIMIT 1) AS assignedRmName,
  signup_ip AS signupIp, signup_state AS signupState, signup_city AS signupCity, signup_country AS signupCountry,
  (mpin_hash IS NOT NULL AND mpin_hash <> '') AS hasMpin,
  created_at AS createdAt, updated_at AS updatedAt, last_seen_at AS lastSeenAt
`;

async function enrichAdminUser(u) {
  if (!u) return null;
  if (u.hasMpin != null) {
    u.hasMpin = Boolean(Number(u.hasMpin));
  }
  if (u.visibleToSales != null) {
    u.visibleToSales = Boolean(Number(u.visibleToSales));
  }
  if (u.visibleToRm != null) {
    u.visibleToRm = Boolean(Number(u.visibleToRm));
  }
  if (!u.clientId) {
    try {
      u.clientId = await ensureUserClientId(u.id);
    } catch {
      /* ignore */
    }
  }
  const appSettings = await query(
    "SELECT `value` FROM app_settings WHERE `key` = 'app_loss_limit_percent' LIMIT 1"
  );
  const appLossLimitPercent = appSettings?.[0]?.value ? Number(appSettings[0].value) : 0;
  const userRow = {
    main_wallet_balance: u.main_wallet_balance,
    loss_limit_percent: u.loss_limit_percent,
  };
  const [lossLimit, effectiveLossLimitPercent, wallet, tradingPolicy, brokerage, effectiveMaxConcurrentSessions] = await Promise.all([
    getEffectiveLossLimit(userRow, appLossLimitPercent),
    getEffectiveLossLimitPercent(userRow, appLossLimitPercent),
    getWalletSummary(u.id, u.main_wallet_balance),
    getTradingPolicySettings(u.id),
    getUserBrokerageConfig(u.id).catch(() => null),
    getEffectiveMaxConcurrentSessions(u.id),
  ]);
  return {
    ...u,
    ipFlagged: !!Number(u.ipFlagged),
    ipFlagExempt: !!Number(u.ipFlagExempt),
    lossLimit,
    effectiveLossLimitPercent,
    margin_used: wallet.margin_used,
    margin_available: wallet.margin_available,
    effectivePolicyExitHoldMinutes: tradingPolicy.profitExitHoldMinutes,
    effectivePolicySlTpHoldMinutes: tradingPolicy.profitSlTpHoldMinutes,
    effectiveMaxConcurrentSessions,
    brokerage,
    brokerageAmount: brokerage?.amount ?? u.brokerageAmount ?? null,
  };
}

/* ─── GET /api/admin/users ───────────────────────────────────── */
router.get('/users', requireAdmin, async (req, res) => {
  try {
    const { status, search, page = 1, limit = 50, flagged, ip, role } = req.query;
    const isExport = req.query.export === '1' || req.query.export === 'true' || req.query.format === 'csv';
    const limitNum = Math.min(isExport ? 5000 : 100, Math.max(1, parseInt(limit, 10) || (isExport ? 5000 : 50)));
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const offsetNum = (pageNum - 1) * limitNum;

    let where = '1=1';
    const params = [];

    if (status && ['pending', 'approved', 'rejected', 'suspended'].includes(status)) {
      where += ' AND status = ?';
      params.push(status);
    }
    if (role && ['user', 'admin', 'super_admin', 'distributor', 'sales', 'rm'].includes(role)) {
      where += ' AND role = ?';
      params.push(role);
    }
    if (flagged === '1' || flagged === 'true') {
      where += ' AND ip_flagged = 1';
    }
    if (ip) {
      where += ' AND last_ip = ?';
      params.push(String(ip).trim().slice(0, 45));
    }
    if (search) {
      where += ' AND (name LIKE ? OR email LIKE ? OR phone LIKE ? OR last_ip LIKE ? OR client_id LIKE ? OR CAST(id AS CHAR) = ?)';
      const s = `%${search}%`;
      params.push(s, s, s, s, s, search);
    }
    if (req.query.state) {
      where += ' AND signup_state = ?';
      params.push(String(req.query.state).trim().slice(0, 80));
    }
    if (req.query.city) {
      where += ' AND signup_city = ?';
      params.push(String(req.query.city).trim().slice(0, 80));
    }
    const dateFrom = String(req.query.from || req.query.dateFrom || '').trim();
    const dateTo = String(req.query.to || req.query.dateTo || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
      where += ` AND DATE(CONVERT_TZ(created_at, '+00:00', '+05:30')) >= ?`;
      params.push(dateFrom);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      where += ` AND DATE(CONVERT_TZ(created_at, '+00:00', '+05:30')) <= ?`;
      params.push(dateTo);
    }

    const depositFilter = String(req.query.deposit || req.query.deposited || '').toLowerCase();
    if (depositFilter === 'deposited' || depositFilter === 'has_deposited' || depositFilter === '1') {
      where += ` AND EXISTS (
        SELECT 1 FROM deposit_requests dr
        WHERE dr.user_id = users.id AND dr.status = 'completed'
      )`;
    } else if (depositFilter === 'never' || depositFilter === 'never_deposited' || depositFilter === '0') {
      where += ` AND NOT EXISTS (
        SELECT 1 FROM deposit_requests dr
        WHERE dr.user_id = users.id AND dr.status = 'completed'
      )`;
    }

    const demoFilter = String(req.query.demo || '').toLowerCase();
    if (demoFilter === '1' || demoFilter === 'true' || demoFilter === 'demo') {
      where += ' AND is_demo = 1';
    } else if (demoFilter === '0' || demoFilter === 'false' || demoFilter === 'real') {
      where += ' AND COALESCE(is_demo, 0) = 0';
    }

    let rows;
    let countRows;
    const limitClause = `LIMIT ${limitNum} OFFSET ${offsetNum}`;
    try {
      [rows, countRows] = await Promise.all([
        query(`SELECT ${USER_FIELDS} FROM users WHERE ${where} ORDER BY created_at DESC ${limitClause}`,
          params.length ? params : []),
        query(`SELECT COUNT(*) AS total FROM users WHERE ${where}`, params.length ? params : []),
      ]);
    } catch (dbErr) {
      if (dbErr?.message?.includes('kyc_status')) {
        [rows, countRows] = await Promise.all([
          query(`SELECT ${USER_FIELDS_NO_KYC} FROM users WHERE ${where} ORDER BY created_at DESC ${limitClause}`,
            params.length ? params : []),
          query(`SELECT COUNT(*) AS total FROM users WHERE ${where}`, params.length ? params : []),
        ]);
        rows = (rows || []).map((r) => ({ ...r, kyc_status: 0 }));
      } else if (dbErr?.code === 'ER_BAD_FIELD_ERROR') {
        return res.status(503).json({ error: 'Run migration 070: node backend/scripts/run-migration-070.js' });
      } else {
        throw dbErr;
      }
    }

    const appSettings = await query(
      "SELECT `value` FROM app_settings WHERE `key` = 'app_loss_limit_percent' LIMIT 1"
    );
    const appLossLimitPercent = appSettings?.[0]?.value ? Number(appSettings[0].value) : 0;

    const users = await Promise.all(
      (rows || []).map(async (u) => {
        const userRow = {
          main_wallet_balance: u.main_wallet_balance,
          loss_limit_percent: u.loss_limit_percent,
        };
        const lossLimit = await getEffectiveLossLimit(userRow, appLossLimitPercent);
        const effectiveLossLimitPercent = await getEffectiveLossLimitPercent(userRow, appLossLimitPercent);
        const wallet = await getWalletSummary(u.id, u.main_wallet_balance);
        return {
          ...u,
          isDemo: !!Number(u.isDemo),
          ipFlagged: !!Number(u.ipFlagged),
          ipFlagExempt: !!Number(u.ipFlagExempt),
          lossLimit,
          effectiveLossLimitPercent,
          margin_used: wallet.margin_used,
          margin_available: wallet.margin_available,
        };
      })
    );

    let withPresence = attachPresenceToUsers(users);
    if (req.query.online === '1' || req.query.online === 'true') {
      withPresence = withPresence.filter((u) => u.isOnline);
    } else if (req.query.online === '0' || req.query.online === 'false') {
      withPresence = withPresence.filter((u) => !u.isOnline);
    }

    res.json({
      users: withPresence,
      total: countRows?.[0]?.total ?? 0,
      page: pageNum,
      limit: limitNum,
      onlineCount: getOnlineCount(),
    });
  } catch (err) {
    console.error('Admin GET /users error:', err);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

function normalizePhoneDigits(v) {
  const digits = String(v || '').replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return digits;
}

/**
 * POST /api/admin/users
 * Admin-created trading client (bypasses public registration kill-switch).
 * Body: { name, email, phone, password, inviteCode?, status?, role? }
 */
router.post('/users', requireAdmin, async (req, res) => {
  try {
    const raw = req.body || {};
    const name = String(raw.name || '').trim();
    const emailVal = String(raw.email || '').trim().toLowerCase();
    const phoneNorm = normalizePhoneDigits(raw.phone);
    const password = String(raw.password || '');
    const inviteCode = normalizeReferCode(
      raw.inviteCode ?? raw.referredByCode ?? raw.refer_code ?? raw.ref ?? raw.distributorCode
    );
    const status = ['pending', 'approved', 'rejected', 'suspended'].includes(String(raw.status || '').toLowerCase())
      ? String(raw.status).toLowerCase()
      : 'approved';
    const role = ['user', 'sales', 'rm'].includes(String(raw.role || '').toLowerCase())
      ? String(raw.role).toLowerCase()
      : 'user';

    if (!name) return res.status(400).json({ error: 'Name is required' });
    if (!emailVal || !validateEmail(emailVal)) {
      return res.status(400).json({ error: 'Enter a valid email address' });
    }
    if (phoneNorm.length !== 10) {
      return res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number' });
    }
    if (!password || password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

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

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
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

      const [insertResult] = await conn.execute(
        `INSERT INTO users
          (name, email, phone, email_or_phone, password_hash, role, status, client_id,
           own_refer_code, referred_by_code, referred_by_user_id, distributor_code, distributor_user_id,
           visible_to_sales)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          name,
          emailVal,
          phoneNorm,
          emailVal,
          passwordHash,
          role,
          status,
          clientId,
          ownReferCode,
          referredByCode,
          referredByUserId,
          distributorCodeNorm,
          distributorUserId,
        ]
      );

      await conn.commit();

      emitUserRegisteredWebhook(insertResult.insertId).catch(() => {});

      const rows = await query(
        `SELECT id, name, email, phone, role, status, client_id AS clientId, own_refer_code AS ownReferCode,
                referred_by_code AS referredByCode, distributor_code AS distributorCode,
                created_at AS createdAt
         FROM users WHERE id = ?`,
        [insertResult.insertId]
      );

      return res.status(201).json({
        message: 'User created successfully',
        user: rows[0],
      });
    } catch (txErr) {
      await conn.rollback();
      throw txErr;
    } finally {
      conn.release();
    }
  } catch (err) {
    if (err?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Email or phone already exists' });
    }
    console.error('[admin/users POST]', err);
    res.status(500).json({ error: err.message || 'Failed to create user' });
  }
});

/* ─── GET /api/admin/users/ip-flag-groups ───────────────────── */
router.get('/users/ip-flag-groups', requireAdmin, async (req, res) => {
  try {
    const { search } = req.query;
    const { groups, totalFlagged, totalGroups } = await listFlaggedIpGroups({ search });

    const appSettings = await query(
      "SELECT `value` FROM app_settings WHERE `key` = 'app_loss_limit_percent' LIMIT 1"
    );
    const appLossLimitPercent = appSettings?.[0]?.value ? Number(appSettings[0].value) : 0;

    const enrichedGroups = await Promise.all(
      groups.map(async (group) => {
        const users = await Promise.all(
          group.users.map(async (u) => {
            const userRow = {
              main_wallet_balance: u.main_wallet_balance,
              loss_limit_percent: u.loss_limit_percent,
            };
            const lossLimit = await getEffectiveLossLimit(userRow, appLossLimitPercent);
            const effectiveLossLimitPercent = await getEffectiveLossLimitPercent(
              userRow,
              appLossLimitPercent
            );
            const wallet = await getWalletSummary(u.id, u.main_wallet_balance);
            return {
              ...u,
              lossLimit,
              effectiveLossLimitPercent,
              margin_used: wallet.margin_used,
              margin_available: wallet.margin_available,
            };
          })
        );
        return { ...group, users };
      })
    );

    res.json({
      groups: enrichedGroups,
      totalFlagged,
      totalGroups,
      total: totalFlagged,
    });
  } catch (err) {
    if (err?.code === 'ER_BAD_FIELD_ERROR') {
      return res.status(503).json({ error: 'Run migration 070: node backend/scripts/run-migration-070.js' });
    }
    console.error('Admin GET /users/ip-flag-groups error:', err);
    res.status(500).json({ error: 'Failed to fetch IP flag groups' });
  }
});

/* ─── POST /api/admin/users/ip-flags/reconcile ──────────────── */
router.post('/users/ip-flags/reconcile', requireAdmin, async (req, res) => {
  try {
    // Backfill last_ip from signup_ip where missing so historical signups can flag
    await query(
      `UPDATE users
       SET last_ip = signup_ip, last_ip_at = COALESCE(last_ip_at, created_at)
       WHERE role = 'user'
         AND (last_ip IS NULL OR last_ip = '')
         AND signup_ip IS NOT NULL
         AND signup_ip != ''`
    ).catch(() => {});
    const result = await reconcileAllIpFlags();
    res.json({ ok: true, ...result });
  } catch (err) {
    console.error('Admin POST /users/ip-flags/reconcile error:', err);
    res.status(500).json({ error: err.message || 'Failed to reconcile IP flags' });
  }
});

/* ─── POST /api/admin/users/:id/kick-sessions ───────────────── */
router.post('/users/:id/kick-sessions', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid user id' });
    }
    const rows = await query('SELECT id, name, role FROM users WHERE id = ? LIMIT 1', [id]);
    if (!rows?.[0]) return res.status(404).json({ error: 'User not found' });
    await kickUserSessions(id, {
      io: req.app.get('io'),
      reason: 'ADMIN_FORCE_LOGOUT',
    });
    res.json({
      ok: true,
      message: `All sessions closed for ${rows[0].name}. They must log in again.`,
    });
  } catch (err) {
    console.error('Admin POST /users/:id/kick-sessions error:', err);
    res.status(500).json({ error: err.message || 'Failed to close sessions' });
  }
});

const ADMIN_MPIN_RE = /^\d{4}$/;

function adminCredentialTargetError(adminRole, targetRole) {
  if (targetRole === 'super_admin') {
    return 'Cannot change credentials for a super admin account';
  }
  if (targetRole === 'admin' && adminRole !== 'super_admin') {
    return 'Only super admin can change credentials for admin accounts';
  }
  return null;
}

/* ─── POST /api/admin/users/:id/reset-password ───────────────── */
router.post('/users/:id/reset-password', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid user id' });
    }
    const newPassword = String(req.body?.newPassword || req.body?.password || '');
    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters' });
    }
    const rows = await query('SELECT id, name, role FROM users WHERE id = ? LIMIT 1', [id]);
    if (!rows?.[0]) return res.status(404).json({ error: 'User not found' });
    const denied = adminCredentialTargetError(req.admin.role, rows[0].role);
    if (denied) return res.status(403).json({ error: denied });

    const hash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    await query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, id]);
    await kickUserSessions(id, {
      io: req.app.get('io'),
      reason: 'ADMIN_FORCE_LOGOUT',
    });

    res.json({
      ok: true,
      message: `Password updated for ${rows[0].name}. All sessions were closed.`,
    });
  } catch (err) {
    console.error('Admin POST /users/:id/reset-password error:', err);
    res.status(500).json({ error: err.message || 'Failed to reset password' });
  }
});

/* ─── POST /api/admin/users/:id/mpin ─────────────────────────── */
router.post('/users/:id/mpin', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid user id' });
    }
    const mpin = String(req.body?.mpin || '');
    if (!ADMIN_MPIN_RE.test(mpin)) {
      return res.status(400).json({ error: 'MPIN must be exactly 4 digits' });
    }
    const rows = await query('SELECT id, name, role FROM users WHERE id = ? LIMIT 1', [id]);
    if (!rows?.[0]) return res.status(404).json({ error: 'User not found' });
    const denied = adminCredentialTargetError(req.admin.role, rows[0].role);
    if (denied) return res.status(403).json({ error: denied });

    const hash = await bcrypt.hash(mpin, SALT_ROUNDS);
    await query('UPDATE users SET mpin_hash = ? WHERE id = ?', [hash, id]);

    res.json({
      ok: true,
      hasMpin: true,
      message: `MPIN set for ${rows[0].name}`,
    });
  } catch (err) {
    if (err?.code === 'ER_BAD_FIELD_ERROR') {
      return res.status(503).json({ error: 'Run migration 116: node backend/scripts/run-migration-116.js' });
    }
    console.error('Admin POST /users/:id/mpin error:', err);
    res.status(500).json({ error: err.message || 'Failed to set MPIN' });
  }
});

/* ─── DELETE /api/admin/users/:id/mpin ───────────────────────── */
router.delete('/users/:id/mpin', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid user id' });
    }
    const rows = await query('SELECT id, name, role FROM users WHERE id = ? LIMIT 1', [id]);
    if (!rows?.[0]) return res.status(404).json({ error: 'User not found' });
    const denied = adminCredentialTargetError(req.admin.role, rows[0].role);
    if (denied) return res.status(403).json({ error: denied });

    await query('UPDATE users SET mpin_hash = NULL WHERE id = ?', [id]);

    res.json({
      ok: true,
      hasMpin: false,
      message: `MPIN removed for ${rows[0].name}`,
    });
  } catch (err) {
    if (err?.code === 'ER_BAD_FIELD_ERROR') {
      return res.status(503).json({ error: 'Run migration 116: node backend/scripts/run-migration-116.js' });
    }
    console.error('Admin DELETE /users/:id/mpin error:', err);
    res.status(500).json({ error: err.message || 'Failed to remove MPIN' });
  }
});

/* ─── GET /api/admin/users/:id ──────────────────────────────── */
router.get('/users/:id', requireAdmin, async (req, res) => {
  try {
    const rows = await query(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'User not found' });
    const user = await enrichAdminUser(rows[0]);
    res.json({ user: attachPresenceToUsers([user])[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

/* ─── GET /api/admin/users/:id/positions ────────────────────── */
router.get('/users/:id/positions', requireAdmin, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    if (!Number.isFinite(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Invalid user id' });
    }

    const statusFilter = String(req.query.status || 'open').toLowerCase();
    const positionStatus = statusFilter === 'closed' ? 'closed' : statusFilter === 'all' ? null : 'open';
    const closedLimit = Math.min(500, Math.max(1, Number(req.query.limit) || 200));

    const { getCryptoSpreadPrice, parseCryptoToken } = await import('../cryptoTickEngine.js');
    const { getInternationalSpreadPrice } = await import('../lib/internationalPosition.js');
    const { toLtpToken } = await import('../lib/internationalSymbol.js');
    const { unrealizedOptionPnl, unrealizedStockPnl } = await import('../lib/portfolioPnl.js');

    const statusClause = (alias) => (positionStatus ? ` AND ${alias}.status = ?` : '');
    const statusParams = positionStatus ? [positionStatus] : [];
    const closedOrderLimit = positionStatus === 'closed' ? ` ORDER BY updated_at DESC LIMIT ${closedLimit}` : '';

    const [options, stocks, cryptos, intls, usStocks] = await Promise.all([
      query(
        `SELECT op.id, op.instrument_token AS instrumentToken, op.display_name AS displayName,
                op.side, op.lots AS quantity, op.lot_size AS lotSize, op.avg_price AS avgPrice,
                op.margin_used AS marginUsed, op.brokerage, op.product_type AS productType, 'option' AS assetClass,
                op.status, op.updated_at AS updatedAt,
                NULL AS market, op.created_at AS createdAt,
                op.option_type AS optionType, op.strike_id AS strikeId,
                oi.is_mcx AS isMcx, oi.spread_deviation AS spreadDeviation,
                oi.option_spread_percent AS optionSpreadPercent, oi.option_spread_cap_rs AS optionSpreadCapRs
         FROM option_positions op
         LEFT JOIN option_instruments oi ON oi.id = op.option_instrument_id
         WHERE op.user_id = ?${statusClause('op')}${positionStatus === 'closed' ? closedOrderLimit : ''}`,
        positionStatus === 'closed' ? [userId, ...statusParams] : [userId, ...statusParams]
      ).catch(() => []),
      query(
        `SELECT sp.id, i.instrument_token AS instrumentToken, i.name AS displayName,
                sp.side, sp.quantity AS quantity, 1 AS lotSize, sp.avg_price AS avgPrice,
                sp.margin_used AS marginUsed, sp.product_type AS productType, 'stock' AS assetClass,
                sp.status, sp.updated_at AS updatedAt,
                NULL AS market, sp.created_at AS createdAt,
                i.spread_deviation AS spreadDeviation
         FROM stock_positions sp
         LEFT JOIN instruments i ON i.id = sp.instrument_id
         WHERE sp.user_id = ?${statusClause('sp')}${positionStatus === 'closed' ? ' AND sp.quantity >= 0' : ' AND sp.quantity > 0'}${positionStatus === 'closed' ? closedOrderLimit : ''}`,
        [userId, ...statusParams]
      ).catch(() => []),
      query(
        `SELECT cp.id, cp.instrument_token AS instrumentToken, cp.display_name AS displayName,
                cp.side, cp.lots AS quantity, cp.lot_size AS lotSize, cp.avg_price AS avgPrice,
                cp.margin_used AS marginUsed, cp.product_type AS productType, 'crypto' AS assetClass,
                cp.status, cp.updated_at AS updatedAt,
                NULL AS market, cp.created_at AS createdAt, cp.symbol,
                ci.spread_deviation AS spreadDeviation
         FROM crypto_positions cp
         LEFT JOIN crypto_instruments ci ON ci.id = cp.crypto_instrument_id
         WHERE cp.user_id = ?${statusClause('cp')}${positionStatus === 'closed' ? '' : ' AND cp.lots > 0'}${positionStatus === 'closed' ? closedOrderLimit : ''}`,
        [userId, ...statusParams]
      ).catch(() => []),
      query(
        `SELECT ip.id, ip.instrument_token AS instrumentToken, ip.display_name AS displayName,
                ip.side, ip.lots AS quantity, ip.lot_size AS lotSize, ip.avg_price AS avgPrice,
                ip.margin_used AS marginUsed, ip.product_type AS productType, 'intl' AS assetClass,
                ip.status, ip.updated_at AS updatedAt,
                ip.market AS market, ip.instrument_id AS instrumentId, ip.created_at AS createdAt
         FROM international_positions ip
         WHERE ip.user_id = ?${statusClause('ip')}${positionStatus === 'closed' ? '' : ' AND ip.lots > 0'}${positionStatus === 'closed' ? closedOrderLimit : ''}`,
        [userId, ...statusParams]
      ).catch(() => []),
      query(
        `SELECT usp.id, usi.symbol AS symbol, usi.name AS displayName,
                usp.side, usp.quantity AS quantity, 1 AS lotSize, usp.avg_price AS avgPrice,
                usp.margin_used AS marginUsed, usp.product_type AS productType, 'us_stock' AS assetClass,
                usp.status, usp.updated_at AS updatedAt,
                NULL AS market, usp.created_at AS createdAt,
                usi.spread_deviation AS spreadDeviation
         FROM us_stock_positions usp
         LEFT JOIN us_stocks_instruments usi ON usi.id = usp.us_stock_instrument_id
         WHERE usp.user_id = ?${statusClause('usp')}${positionStatus === 'closed' ? '' : ' AND usp.quantity > 0'}${positionStatus === 'closed' ? closedOrderLimit : ''}`,
        [userId, ...statusParams]
      ).catch(() => []),
    ]);

    const intlSpreadCache = new Map();
    const resolveIntlSpread = async (market, instrumentId) => {
      const key = `${market}:${instrumentId}`;
      if (intlSpreadCache.has(key)) return intlSpreadCache.get(key);
      const inst = await getInternationalInstrument(market, instrumentId).catch(() => null);
      const spread = Number(inst?.spreadDeviation) || 0;
      intlSpreadCache.set(key, spread);
      return spread;
    };

    const enrich = async (row) => {
      const side = row.side || 'BUY';
      const avgPrice = Number(row.avgPrice) || 0;
      const qtyLots = Number(row.quantity) || 0;
      const lotSize = Number(row.lotSize) || 1;
      const spreadDeviation = Number(row.spreadDeviation) || 0;
      const isClosed = row.status === 'closed';
      let ltp = null;

      if (!isClosed) {
        if (row.assetClass === 'option') {
          ltp = getOptionPositionMarkPrice(row);
        } else if (row.assetClass === 'stock') {
          ltp = getPositionMarkPrice(row.instrumentToken, spreadDeviation, side);
        } else if (row.assetClass === 'crypto') {
          const sym = parseCryptoToken(row.instrumentToken) || row.symbol;
          const markSide = side === 'SELL' ? 'BUY' : 'SELL';
          const raw = sym
            ? getCryptoSpreadPrice(sym, spreadDeviation, markSide)
            : getPositionMarkPrice(row.instrumentToken, spreadDeviation, side);
          ltp = raw != null && !Number.isNaN(Number(raw)) ? Number(raw) : null;
        } else if (row.assetClass === 'intl') {
          const markSide = side === 'SELL' ? 'BUY' : 'SELL';
          const intlSpread = await resolveIntlSpread(row.market, row.instrumentId);
          const raw = getInternationalSpreadPrice(row.instrumentToken, intlSpread, markSide);
          ltp = raw != null && !Number.isNaN(Number(raw)) ? Number(raw) : null;
        } else if (row.assetClass === 'us_stock') {
          const token = toLtpToken('stocks', row.symbol);
          const raw = getPositionMarkPrice(token, spreadDeviation, side);
          ltp = raw != null && !Number.isNaN(Number(raw)) ? Number(raw) : null;
        }
      }

      let pnl = null;
      if (!isClosed) {
        if (row.assetClass === 'stock' || row.assetClass === 'us_stock') {
          pnl = unrealizedStockPnl({ quantity: qtyLots, avgPrice, side }, ltp);
        } else {
          pnl = unrealizedOptionPnl({ lots: qtyLots, lotSize, avgPrice, side }, ltp);
        }
      }

      return {
        id: row.id,
        instrumentToken: row.instrumentToken || null,
        displayName: row.displayName,
        side,
        quantity: qtyLots,
        lots: qtyLots,
        lotSize,
        avgPrice,
        brokerage: Number(row.brokerage) || 0,
        marginUsed: Number(row.marginUsed) || 0,
        productType: row.productType,
        assetClass: row.assetClass,
        market: row.market,
        status: row.status || 'open',
        createdAt: row.createdAt,
        updatedAt: row.updatedAt || null,
        optionType: row.optionType ?? null,
        strikeId: row.strikeId ?? null,
        isMcx: !!(row.isMcx === 1 || row.isMcx === true),
        spreadDeviation,
        optionSpreadPercent: row.optionSpreadPercent != null ? Number(row.optionSpreadPercent) : null,
        optionSpreadCapRs: row.optionSpreadCapRs != null ? Number(row.optionSpreadCapRs) : null,
        ltp: ltp != null ? Math.round(ltp * 10000) / 10000 : null,
        pnl: pnl != null ? Math.round(pnl * 100) / 100 : null,
      };
    };

    const positions = (await Promise.all(
      [...options, ...stocks, ...cryptos, ...intls, ...usStocks].map(enrich)
    )).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const positionsWithGtt = await attachPendingGttMixedPositions(positions, query, { userIds: [userId] });
    const totalPnl = positionsWithGtt.reduce((s, p) => s + (p.pnl != null ? Number(p.pnl) : 0), 0);
    res.json({
      positions: positionsWithGtt,
      count: positionsWithGtt.length,
      totalPnl: Math.round(totalPnl * 100) / 100,
      status: positionStatus || 'all',
    });
  } catch (err) {
    console.error('[admin/users/:id/positions]', err);
    res.status(500).json({ error: 'Failed to fetch user positions' });
  }
});

/* ─── GET /api/admin/users/:id/manage ───────────────────────── */
router.get('/users/:id/manage', requireAdmin, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const rows = await query(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [userId]);
    if (!rows[0]) return res.status(404).json({ error: 'User not found' });
    const [user, instrumentAccess, blockedMap] = await Promise.all([
      enrichAdminUser(rows[0]),
      getUserInstrumentAccess(userId, rows[0]),
      getBlockedInstrumentMap(userId),
    ]);
    const blockedInstruments = Object.fromEntries(
      Object.entries(blockedMap).map(([market, set]) => [market, [...set]])
    );
    let ipPeers = [];
    if (user.lastIp) ipPeers = await listUsersOnIp(user.lastIp);
    res.json({ user, instrumentAccess, blockedInstruments, ipPeers });
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') {
      return res.status(503).json({ error: 'Run migration 072: node backend/scripts/run-migration-072.js' });
    }
    console.error('Admin GET /users/:id/manage error:', err);
    res.status(500).json({ error: 'Failed to fetch user management data' });
  }
});

/* ─── GET /api/admin/users/:id/funding-history ──────────────── */
/** Combined deposit + withdrawal rows, newest first. Query: page, limit (default 40). */
router.get('/users/:id/funding-history', requireAdmin, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    if (!Number.isFinite(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Invalid user id' });
    }
    const exists = await query('SELECT id FROM users WHERE id = ? LIMIT 1', [userId]);
    if (!exists.length) return res.status(404).json({ error: 'User not found' });

    const pageNum = Math.max(1, Number(req.query.page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
    const offset = (pageNum - 1) * limitNum;

    const countResult = await query(
      `SELECT
         (SELECT COUNT(*) FROM deposit_requests WHERE user_id = ?) +
         (SELECT COUNT(*) FROM withdrawal_requests WHERE user_id = ?) AS total`,
      [userId, userId]
    );
    const total = Number(countResult?.[0]?.total) || 0;

    const items = await query(
      `(
         SELECT
           CONCAT('dep-', dr.id) AS id,
           'deposit' AS kind,
           dr.id AS requestId,
           dr.amount,
           dr.status,
           dr.payment_reference AS reference,
           dr.screenshot_url AS screenshotUrl,
           NULL AS upiId,
           dr.rejection_note AS rejectionNote,
           dr.created_at AS createdAt,
           dr.completed_at AS completedAt,
           dr.completed_by AS completedById,
              admin.name AS completedByName,
              admin.email AS completedByEmail,
              admin.client_id AS completedByClientId
         FROM deposit_requests dr
         LEFT JOIN users admin ON admin.id = dr.completed_by
         WHERE dr.user_id = ?
       )
       UNION ALL
       (
         SELECT
           CONCAT('wd-', wr.id) AS id,
           'withdrawal' AS kind,
           wr.id AS requestId,
           wr.amount,
           wr.status,
           NULL AS reference,
           NULL AS screenshotUrl,
           wr.upi_id AS upiId,
           wr.rejection_note AS rejectionNote,
           wr.created_at AS createdAt,
           wr.completed_at AS completedAt,
           wr.completed_by AS completedById,
           admin.name AS completedByName,
           admin.email AS completedByEmail,
           admin.client_id AS completedByClientId
         FROM withdrawal_requests wr
         LEFT JOIN users admin ON admin.id = wr.completed_by
         WHERE wr.user_id = ?
       )
       ORDER BY createdAt DESC
       LIMIT ${limitNum} OFFSET ${offset}`,
      [userId, userId]
    );

    const mapped = (items || []).map((r) => ({
      ...r,
      amount: Number(r.amount) || 0,
      displayRef:
        r.kind === 'deposit'
          ? (r.reference || `DEP${String(r.requestId).padStart(6, '0')}`)
          : (r.upiId || `WD${String(r.requestId).padStart(6, '0')}`),
    }));

    const totalPages = Math.ceil(total / limitNum) || 1;
    res.json({
      items: mapped,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages,
        hasMore: pageNum < totalPages,
      },
    });
  } catch (err) {
    console.error('[admin/users/:id/funding-history]', err);
    res.status(500).json({ error: 'Failed to fetch funding history' });
  }
});

/* ─── GET /api/admin/users/:id/referrals ────────────────────── */
router.get('/users/:id/referrals', requireAdmin, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
    const limit = Math.min(100, Math.max(1, Math.floor(Number(req.query.limit) || 50)));
    const offset = (page - 1) * limit;
    const earningsPage = Math.max(1, Math.floor(Number(req.query.earningsPage) || 1));
    const earningsLimit = Math.min(100, Math.max(1, Math.floor(Number(req.query.earningsLimit) || 50)));
    const earningsOffset = (earningsPage - 1) * earningsLimit;
    const search = String(req.query.search || '').trim();
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Invalid user id' });
    }

    const referrerRows = await query(
      `SELECT own_refer_code AS ownReferCode, referred_by_code AS referredByCode,
              referral_wallet_balance AS referralWalletBalance
       FROM users WHERE id = ? LIMIT 1`,
      [userId]
    );
    if (!referrerRows[0]) return res.status(404).json({ error: 'User not found' });
    const ownReferCode = referrerRows[0].ownReferCode;
    const referralWhere = `(
      u.referred_by_user_id = ?
      OR (? IS NOT NULL AND u.referred_by_code = ?)
    )`;
    const searchWhere = search
      ? ` AND (u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ? OR u.client_id LIKE ?)`
      : '';
    const baseParams = [userId, ownReferCode, ownReferCode];
    const searchParams = search ? Array(4).fill(`%${search}%`) : [];

    const settings = await getReferralSettings();

    const [
      countRows,
      referredUsers,
      totalEarningsRows,
      rewardedCountRows,
      pendingTransferRows,
      earningsCountRows,
      earningsRows,
      transferRows,
    ] = await Promise.all([
      query(
        `SELECT COUNT(*) AS total FROM users u WHERE ${referralWhere}${searchWhere}`,
        [...baseParams, ...searchParams]
      ),
      query(
        `SELECT u.id, u.name, u.email, u.phone, u.status, u.kyc_status AS kycStatus,
                u.main_wallet_balance AS mainWalletBalance, u.created_at AS createdAt,
                u.last_seen_at AS lastSeenAt,
                COALESCE(rr.rewardCount, 0) AS rewardCount,
                COALESCE(rr.totalCommission, 0) AS totalCommission,
                rr.firstRewardAt, rr.lastRewardAt
         FROM users u
         LEFT JOIN (
           SELECT referred_user_id, COUNT(*) AS rewardCount,
                  SUM(commission_amount) AS totalCommission,
                  MIN(created_at) AS firstRewardAt,
                  MAX(created_at) AS lastRewardAt
           FROM referral_rewards
           WHERE referrer_user_id = ?
           GROUP BY referred_user_id
         ) rr ON rr.referred_user_id = u.id
         WHERE ${referralWhere}${searchWhere}
         ORDER BY u.created_at DESC, u.id DESC
         LIMIT ${limit} OFFSET ${offset}`,
        [userId, ...baseParams, ...searchParams]
      ),
      query(
        'SELECT COALESCE(SUM(commission_amount), 0) AS total FROM referral_rewards WHERE referrer_user_id = ?',
        [userId]
      ),
      query(
        'SELECT COUNT(*) AS cnt FROM referral_rewards WHERE referrer_user_id = ?',
        [userId]
      ),
      query(
        `SELECT COALESCE(SUM(amount), 0) AS total FROM referral_transfer_requests
         WHERE user_id = ? AND status = 'pending'`,
        [userId]
      ).catch(() => [{ total: 0 }]),
      query(
        'SELECT COUNT(*) AS total FROM referral_rewards WHERE referrer_user_id = ?',
        [userId]
      ),
      query(
        `SELECT rr.id, rr.deposit_amount AS depositAmount, rr.commission_percent AS commissionPercent,
                rr.commission_amount AS commissionAmount, rr.commission_cap AS commissionCap,
                rr.created_at AS createdAt, rr.referred_user_id AS referredUserId,
                u.name AS referredUserName, u.email AS referredUserEmail, u.phone AS referredUserPhone
         FROM referral_rewards rr
         JOIN users u ON u.id = rr.referred_user_id
         WHERE rr.referrer_user_id = ?
         ORDER BY rr.created_at DESC
         LIMIT ${earningsLimit} OFFSET ${earningsOffset}`,
        [userId]
      ),
      query(
        `SELECT id, amount, status, rejection_note AS rejectionNote,
                created_at AS createdAt, completed_at AS completedAt
         FROM referral_transfer_requests
         WHERE user_id = ?
         ORDER BY created_at DESC LIMIT 30`,
        [userId]
      ).catch(() => []),
    ]);

    const total = Number(countRows?.[0]?.total) || 0;
    const earningsTotal = Number(earningsCountRows?.[0]?.total) || 0;
    res.json({
      summary: {
        ownReferCode: ownReferCode || null,
        referredByCode: referrerRows[0].referredByCode || null,
        referralWalletBalance: Number(referrerRows[0].referralWalletBalance) || 0,
        referralCount: total,
        totalEarnings: Number(totalEarningsRows?.[0]?.total) || 0,
        rewardedDepositsCount: Number(rewardedCountRows?.[0]?.cnt) || 0,
        pendingTransferAmount: Number(pendingTransferRows?.[0]?.total) || 0,
        commissionPercent: settings.commissionPercent,
        commissionCap: settings.commissionCap,
        requiresApproval: settings.requiresApproval,
      },
      referralCount: total,
      referredUsers: attachPresenceToUsers(referredUsers || []).map((u) => ({
        ...u,
        mainWalletBalance: Number(u.mainWalletBalance) || 0,
        rewardCount: Number(u.rewardCount) || 0,
        totalCommission: Number(u.totalCommission) || 0,
        firstRewardAt: u.firstRewardAt || null,
        lastRewardAt: u.lastRewardAt || null,
      })),
      pagination: {
        page,
        limit,
        total,
        hasMore: offset + referredUsers.length < total,
      },
      earnings: (earningsRows || []).map((r) => ({
        id: r.id,
        referredUserId: r.referredUserId,
        referredUserName: r.referredUserName,
        referredUserEmail: r.referredUserEmail || null,
        referredUserPhone: r.referredUserPhone || null,
        depositAmount: Number(r.depositAmount) || 0,
        commissionPercent: Number(r.commissionPercent) || 0,
        commissionAmount: Number(r.commissionAmount) || 0,
        commissionCap: r.commissionCap != null ? Number(r.commissionCap) : null,
        createdAt: r.createdAt,
      })),
      earningsPagination: {
        page: earningsPage,
        limit: earningsLimit,
        total: earningsTotal,
        hasMore: earningsOffset + (earningsRows?.length || 0) < earningsTotal,
      },
      transfers: (transferRows || []).map((r) => ({
        id: r.id,
        amount: Number(r.amount) || 0,
        status: r.status,
        rejectionNote: r.rejectionNote || null,
        createdAt: r.createdAt,
        completedAt: r.completedAt || null,
        reference: `RTR${String(r.id).padStart(6, '0')}`,
      })),
    });
  } catch (err) {
    console.error('[admin/users/:id/referrals]', err);
    res.status(500).json({ error: 'Failed to fetch referred users' });
  }
});

/* ─── GET /api/admin/crm-notes — cross-user CRM feed (search + pagination) ─── */
router.get('/crm-notes', requireAdmin, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(10, parseInt(req.query.limit, 10) || 30));
    const offset = (page - 1) * limit;
    const search = String(req.query.search || '').trim();
    const type = String(req.query.type || 'all').toLowerCase();
    const authorRole = String(req.query.authorRole || req.query.role || '').toLowerCase();
    const status = String(req.query.status || '').toLowerCase();
    const from = String(req.query.from || req.query.dateFrom || '').trim();
    const to = String(req.query.to || req.query.dateTo || '').trim();
    const authorId = parseInt(req.query.authorId || req.query.staffId || '', 10) || 0;
    const clientUserId = parseInt(req.query.clientUserId || req.query.userId || '', 10) || 0;
    const assignedSalesId = parseInt(req.query.assignedSalesId || '', 10) || 0;
    const assignedRmId = parseInt(req.query.assignedRmId || '', 10) || 0;
    const sortDir = String(req.query.sort || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';

    // Tables mix collations (users vs staff_follow_ups); normalize for UNION ALL.
    const uni = (expr) => `CONVERT(CAST(${expr} AS CHAR) USING utf8mb4) COLLATE utf8mb4_unicode_ci`;
    const uniNull = () => `CAST(NULL AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_unicode_ci`;
    const assignSelect = `
               cu.assigned_sales_id AS assignedSalesId,
               ${uni('sales_staff.name')} AS assignedSalesName,
               cu.assigned_rm_id AS assignedRmId,
               ${uni('rm_staff.name')} AS assignedRmName,
               cu.visible_to_sales AS visibleToSales,
               cu.visible_to_rm AS visibleToRm,
               CASE WHEN EXISTS (
                 SELECT 1 FROM deposit_requests dr
                 WHERE dr.user_id = cu.id AND dr.status = 'completed'
               ) THEN 1 ELSE 0 END AS clientHasDeposited`;
    const clientStaffJoins = `
        LEFT JOIN users sales_staff ON sales_staff.id = cu.assigned_sales_id
        LEFT JOIN users rm_staff ON rm_staff.id = cu.assigned_rm_id`;

    const like = search ? `%${search.replace(/[%_\\]/g, '\\$&')}%` : null;
    const unions = [];
    const unionParams = [];

    const pushSearch = (fields) => {
      if (!like) return '';
      unionParams.push(...fields.map(() => like));
      return ` AND (${fields.map((f) => `${f} LIKE ?`).join(' OR ')})`;
    };

    const pushAuthorRole = (alias = 'u') => {
      if (!authorRole || !['sales', 'rm', 'admin', 'super_admin'].includes(authorRole)) return '';
      unionParams.push(authorRole);
      return ` AND ${alias}.role = ?`;
    };

    const pushAuthorId = (col) => {
      if (!authorId) return '';
      unionParams.push(authorId);
      return ` AND ${col} = ?`;
    };

    const pushClientUserId = (col) => {
      if (!clientUserId) return '';
      unionParams.push(clientUserId);
      return ` AND ${col} = ?`;
    };

    const pushAssignedSales = () => {
      if (!assignedSalesId) return '';
      unionParams.push(assignedSalesId);
      return ' AND cu.assigned_sales_id = ?';
    };

    const pushAssignedRm = () => {
      if (!assignedRmId) return '';
      unionParams.push(assignedRmId);
      return ' AND cu.assigned_rm_id = ?';
    };

    const pushDate = (col) => {
      let clause = '';
      if (from) {
        unionParams.push(from);
        clause += ` AND DATE(CONVERT_TZ(${col}, '+00:00', '+05:30')) >= ?`;
      }
      if (to) {
        unionParams.push(to);
        clause += ` AND DATE(CONVERT_TZ(${col}, '+00:00', '+05:30')) <= ?`;
      }
      return clause;
    };

    if (type === 'all' || type === 'comment' || type === 'comments') {
      let where = ' WHERE 1=1';
      where += pushSearch(['uc.comment', 'cu.name', 'cu.email', 'cu.client_id', 'u.name']);
      where += pushAuthorRole('u');
      where += pushAuthorId('uc.author_id');
      where += pushClientUserId('uc.user_id');
      where += pushAssignedSales();
      where += pushAssignedRm();
      where += pushDate('uc.created_at');
      unions.push(`
        SELECT ${uni("'comment'")} AS kind, uc.id AS itemId, uc.user_id AS userId,
               ${uni('cu.name')} AS clientName, ${uni('cu.email')} AS clientEmail, ${uni('cu.client_id')} AS clientId,
               ${uni('uc.comment')} AS body, ${uniNull()} AS summary, ${uniNull()} AS status,
               ${uniNull()} AS scheduledDate, ${uniNull()} AS scheduledTime, NULL AS isOverdue,
               NULL AS followUpId, uc.author_id AS authorId,
               ${uni('u.name')} AS authorName, ${uni('u.role')} AS authorRole,
               ${assignSelect},
               uc.created_at AS createdAt
        FROM user_comments uc
        JOIN users u ON u.id = uc.author_id
        JOIN users cu ON cu.id = uc.user_id
        ${clientStaffJoins}
        ${where}
      `);
    }

    if (type === 'all' || type === 'follow_up' || type === 'followups' || type === 'follow_ups') {
      let where = ' WHERE 1=1';
      if (status && ['pending', 'completed', 'cancelled', 'overdue'].includes(status)) {
        if (status === 'overdue') {
          where += ` AND f.status = 'pending' AND f.scheduled_date < DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'))`;
        } else {
          unionParams.push(status);
          where += ' AND f.status = ?';
        }
      }
      where += pushSearch(['f.summary', 'cu.name', 'cu.email', 'cu.client_id', 'c.name']);
      where += pushAuthorRole('c');
      where += pushAuthorId('f.creator_id');
      where += pushClientUserId('f.user_id');
      where += pushAssignedSales();
      where += pushAssignedRm();
      where += pushDate('f.created_at');
      unions.push(`
        SELECT ${uni("'follow_up'")} AS kind, f.id AS itemId, f.user_id AS userId,
               ${uni('cu.name')} AS clientName, ${uni('cu.email')} AS clientEmail, ${uni('cu.client_id')} AS clientId,
               ${uni('f.summary')} AS body, ${uni('f.summary')} AS summary, ${uni('f.status')} AS status,
               ${uni("DATE_FORMAT(f.scheduled_date, '%Y-%m-%d')")} AS scheduledDate,
               ${uni("TIME_FORMAT(f.scheduled_time, '%H:%i')")} AS scheduledTime,
               CASE WHEN f.status = 'pending' AND f.scheduled_date < DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30')) THEN 1 ELSE 0 END AS isOverdue,
               f.id AS followUpId, f.creator_id AS authorId,
               ${uni('c.name')} AS authorName, ${uni('c.role')} AS authorRole,
               ${assignSelect},
               f.created_at AS createdAt
        FROM staff_follow_ups f
        JOIN users c ON c.id = f.creator_id
        JOIN users cu ON cu.id = f.user_id
        ${clientStaffJoins}
        ${where}
      `);
    }

    if (type === 'all' || type === 'activity' || type === 'activity_note' || type === 'activity_notes') {
      let where = ' WHERE a.note IS NOT NULL AND TRIM(a.note) <> \'\'';
      where += pushSearch(['a.note', 'cu.name', 'cu.email', 'cu.client_id', 'u.name', 'f.summary']);
      where += pushAuthorRole('u');
      where += pushAuthorId('a.actor_id');
      where += pushClientUserId('f.user_id');
      where += pushAssignedSales();
      where += pushAssignedRm();
      where += pushDate('a.created_at');
      unions.push(`
        SELECT ${uni("'activity'")} AS kind, a.id AS itemId, f.user_id AS userId,
               ${uni('cu.name')} AS clientName, ${uni('cu.email')} AS clientEmail, ${uni('cu.client_id')} AS clientId,
               ${uni('a.note')} AS body, ${uni('f.summary')} AS summary, ${uni('f.status')} AS status,
               ${uni("DATE_FORMAT(f.scheduled_date, '%Y-%m-%d')")} AS scheduledDate,
               ${uni("TIME_FORMAT(f.scheduled_time, '%H:%i')")} AS scheduledTime,
               CASE WHEN f.status = 'pending' AND f.scheduled_date < DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30')) THEN 1 ELSE 0 END AS isOverdue,
               f.id AS followUpId, a.actor_id AS authorId,
               ${uni('u.name')} AS authorName, ${uni('u.role')} AS authorRole,
               ${assignSelect},
               a.created_at AS createdAt
        FROM staff_follow_up_activity a
        JOIN staff_follow_ups f ON f.id = a.follow_up_id
        JOIN users u ON u.id = a.actor_id
        JOIN users cu ON cu.id = f.user_id
        ${clientStaffJoins}
        ${where}
      `);
    }

    if (!unions.length) {
      return res.json({ items: [], page, limit, total: 0, hasMore: false });
    }

    const feedSql = `
      SELECT * FROM (${unions.join(' UNION ALL ')}) AS crm_feed
      ORDER BY createdAt ${sortDir}
      LIMIT ${limit} OFFSET ${offset}
    `;
    const countSql = `
      SELECT COUNT(*) AS total FROM (${unions.join(' UNION ALL ')}) AS crm_feed
    `;
    const queryParams = [...unionParams];
    const countParams = [...unionParams];

    const [rows, countRows] = await Promise.all([
      query(feedSql, queryParams),
      query(countSql, countParams),
    ]);
    const total = Number(countRows?.[0]?.total) || 0;

    res.json({
      items: rows || [],
      page,
      limit,
      total,
      hasMore: offset + (rows?.length || 0) < total,
    });
  } catch (err) {
    console.error('[admin/crm-notes]', err);
    res.status(500).json({ error: 'Failed to fetch CRM notes' });
  }
});

/* ─── GET /api/admin/users/:id/comments ─────────────────────── */
router.get('/users/:id/comments', requireAdmin, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    if (!Number.isFinite(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Invalid user id' });
    }
    const exists = await query('SELECT id FROM users WHERE id = ? LIMIT 1', [userId]);
    if (!exists.length) return res.status(404).json({ error: 'User not found' });

    const comments = await query(
      `SELECT uc.id, uc.comment, uc.created_at AS createdAt,
              uc.author_id AS authorId, u.name AS authorName, u.role AS authorRole
       FROM user_comments uc
       JOIN users u ON u.id = uc.author_id
       WHERE uc.user_id = ?
       ORDER BY uc.created_at DESC`,
      [userId]
    );
    res.json({ comments: comments || [] });
  } catch (err) {
    console.error('[admin/users/:id/comments]', err);
    res.status(500).json({ error: 'Failed to fetch user comments' });
  }
});

/* ─── GET /api/admin/users/:id/follow-ups ───────────────────── */
router.get('/users/:id/follow-ups', requireAdmin, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    if (!Number.isFinite(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Invalid user id' });
    }
    const exists = await query('SELECT id FROM users WHERE id = ? LIMIT 1', [userId]);
    if (!exists.length) return res.status(404).json({ error: 'User not found' });

    const rows = await query(
      `SELECT f.id, f.user_id AS userId, f.creator_id AS creatorId,
              DATE_FORMAT(f.scheduled_date, '%Y-%m-%d') AS scheduledDate,
              TIME_FORMAT(f.scheduled_time, '%H:%i') AS scheduledTime,
              f.summary, f.status, f.completed_at AS completedAt,
              f.created_at AS createdAt, f.updated_at AS updatedAt,
              c.name AS creatorName, c.role AS creatorRole, c.email AS creatorEmail,
              CASE
                WHEN f.status = 'pending'
                 AND f.scheduled_date < DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'))
                THEN 1 ELSE 0
              END AS isOverdue,
              (
                SELECT a.note FROM staff_follow_up_activity a
                WHERE a.follow_up_id = f.id AND a.note IS NOT NULL AND TRIM(a.note) <> ''
                ORDER BY a.created_at DESC, a.id DESC LIMIT 1
              ) AS latestNote
       FROM staff_follow_ups f
       JOIN users c ON c.id = f.creator_id
       WHERE f.user_id = ?
       ORDER BY
         CASE WHEN f.status = 'pending' THEN 0 ELSE 1 END,
         CASE WHEN f.status = 'pending' THEN f.scheduled_date END ASC,
         CASE WHEN f.status = 'pending' THEN f.scheduled_time END ASC,
         CASE WHEN f.status <> 'pending' THEN f.scheduled_date END DESC,
         f.id DESC
       LIMIT 200`,
      [userId]
    );
    res.json({ followUps: rows || [] });
  } catch (err) {
    console.error('[admin/users/:id/follow-ups]', err);
    res.status(500).json({ error: 'Failed to fetch follow-ups' });
  }
});

/* ─── GET /api/admin/users/:id/follow-ups/:followUpId/activity ─ */
router.get('/users/:id/follow-ups/:followUpId/activity', requireAdmin, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const followUpId = Number(req.params.followUpId);
    if (!Number.isFinite(userId) || userId <= 0 || !Number.isFinite(followUpId) || followUpId <= 0) {
      return res.status(400).json({ error: 'Invalid id' });
    }
    const followUpRows = await query(
      `SELECT f.id, f.user_id AS userId, f.creator_id AS creatorId,
              DATE_FORMAT(f.scheduled_date, '%Y-%m-%d') AS scheduledDate,
              TIME_FORMAT(f.scheduled_time, '%H:%i') AS scheduledTime,
              f.summary, f.status, f.completed_at AS completedAt,
              f.created_at AS createdAt,
              c.name AS creatorName, c.role AS creatorRole
       FROM staff_follow_ups f
       JOIN users c ON c.id = f.creator_id
       WHERE f.id = ? AND f.user_id = ?
       LIMIT 1`,
      [followUpId, userId]
    );
    const followUp = followUpRows?.[0];
    if (!followUp) return res.status(404).json({ error: 'Follow-up not found' });

    const activity = await query(
      `SELECT a.id, a.action, a.note,
              DATE_FORMAT(a.from_scheduled_date, '%Y-%m-%d') AS fromScheduledDate,
              TIME_FORMAT(a.from_scheduled_time, '%H:%i') AS fromScheduledTime,
              DATE_FORMAT(a.to_scheduled_date, '%Y-%m-%d') AS toScheduledDate,
              TIME_FORMAT(a.to_scheduled_time, '%H:%i') AS toScheduledTime,
              a.created_at AS createdAt, u.name AS actorName, u.role AS actorRole
       FROM staff_follow_up_activity a
       JOIN users u ON u.id = a.actor_id
       WHERE a.follow_up_id = ?
       ORDER BY a.created_at DESC, a.id DESC`,
      [followUpId]
    );
    res.json({ followUp, activity: activity || [] });
  } catch (err) {
    console.error('[admin/users/:id/follow-ups/activity]', err);
    res.status(500).json({ error: 'Failed to fetch follow-up activity' });
  }
});

/* ─── PATCH /api/admin/users/:id/profile ────────────────────── */
router.patch('/users/:id/profile', requireAdmin, async (req, res) => {
  try {
    const allowed = [
      'name', 'email', 'phone', 'distributor_code', 'referred_by_code', 'own_refer_code',
      'visible_to_sales', 'visible_to_rm', 'assigned_rm_id', 'is_demo',
    ];
    if (req.body.assigned_sales_id !== undefined) {
      return res.status(400).json({ error: 'Sales assignment is disabled. All sales staff see all clients.' });
    }
    const updates = [];
    const params = [];
    for (const key of allowed) {
      if (req.body[key] === undefined) continue;
      let val = req.body[key];
      if (['visible_to_sales', 'visible_to_rm', 'is_demo'].includes(key)) {
        val = val ? 1 : 0;
      } else if (key === 'assigned_rm_id') {
        if (val === null || val === '' || val === 0 || val === '0') {
          val = null;
        } else {
          val = Number(val);
          if (!Number.isFinite(val) || val <= 0) {
            return res.status(400).json({ error: 'Invalid assigned_rm_id' });
          }
          const staffRows = await query(
            `SELECT id, role, status FROM users WHERE id = ? LIMIT 1`,
            [val]
          );
          const staff = staffRows?.[0];
          if (!staff || staff.role !== 'rm' || staff.status !== 'approved') {
            return res.status(400).json({ error: 'Selected RM is invalid or inactive' });
          }
        }
        updates.push('visible_to_rm = ?');
        params.push(val ? 1 : 0);
      } else {
        if (val === null || val === '') val = null;
        else val = String(val).trim();
        if (key.includes('code') && val) val = val.toUpperCase();
      }
      updates.push(`${key} = ?`);
      params.push(val);
    }
    if (!updates.length) return res.status(400).json({ error: 'No profile fields provided' });
    params.push(req.params.id);
    await query(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);
    const rows = await query(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'User not found' });
    res.json({ user: await enrichAdminUser(rows[0]) });
  } catch (err) {
    console.error('Admin PATCH /users/:id/profile error:', err);
    if (err?.code === 'ER_BAD_FIELD_ERROR') {
      return res.status(503).json({ error: 'Run migration 113: node backend/scripts/run-migration-113.js' });
    }
    res.status(500).json({ error: err.message || 'Failed to update profile' });
  }
});

/* ─── GET /api/admin/staff-options ───────────────────────────── */
router.get('/staff-options', requireAdmin, async (req, res) => {
  try {
    const role = String(req.query.role || '').toLowerCase();
    if (role && !['sales', 'rm', 'all'].includes(role)) {
      return res.status(400).json({ error: 'role must be sales, rm, or all' });
    }
    const roles = !role || role === 'all' ? ['sales', 'rm'] : [role];
    const placeholders = roles.map(() => '?').join(', ');
    const rows = await query(
      `SELECT id, name, email, phone, role, client_id AS clientId, status
       FROM users
       WHERE role IN (${placeholders}) AND status = 'approved'
       ORDER BY role ASC, name ASC
       LIMIT 500`,
      roles
    );
    res.json({ staff: rows || [] });
  } catch (err) {
    console.error('[admin/staff-options]', err);
    res.status(500).json({ error: 'Failed to load staff list' });
  }
});

/* ─── GET /api/admin/users/:id/instrument-access ────────────── */
router.get('/users/:id/instrument-access', requireAdmin, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const rows = await query('SELECT id FROM users WHERE id = ? LIMIT 1', [userId]);
    if (!rows[0]) return res.status(404).json({ error: 'User not found' });
    const instrumentAccess = await getUserInstrumentAccess(userId);
    res.json(instrumentAccess);
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') {
      return res.status(503).json({ error: 'Run migration 072' });
    }
    res.status(500).json({ error: 'Failed to fetch instrument access' });
  }
});

/* ─── PATCH /api/admin/users/:id/instrument-access ──────────── */
router.patch('/users/:id/instrument-access', requireAdmin, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const rows = await query('SELECT id FROM users WHERE id = ? LIMIT 1', [userId]);
    if (!rows[0]) return res.status(404).json({ error: 'User not found' });

    if (req.body?.market) {
      const blockedIds = await replaceMarketBlocks(userId, req.body.market, req.body.blockedIds || []);
      if (req.body.lotLimits != null) {
        await replaceMarketLotLimits(userId, req.body.market, req.body.lotLimits);
      }
      await purgeInaccessibleWatchlistItems(userId);
      const instrumentAccess = await getUserInstrumentAccess(userId);
      return res.json({ ok: true, market: req.body.market, blockedIds, instrumentAccess });
    }

    return res.status(400).json({ error: 'market is required' });
  } catch (err) {
    if (err?.status) return res.status(err.status).json({ error: err.message });
    if (err?.code === 'ER_NO_SUCH_TABLE') {
      return res.status(503).json({ error: 'Run migration 072' });
    }
    console.error('Admin PATCH /users/:id/instrument-access error:', err);
    res.status(500).json({ error: err.message || 'Failed to update instrument access' });
  }
});


/* ─── GET /api/admin/instrument-lot-limits ──────────────────── */
router.get('/instrument-lot-limits', requireAdmin, async (req, res) => {
  try {
    const market = String(req.query.market || '').trim();
    if (market) {
      const data = await getGlobalInstrumentLotLimits(market);
      return res.json(data);
    }
    const summary = await getGlobalInstrumentLotLimitsAll();
    res.json(summary);
  } catch (err) {
    if (err?.status) return res.status(err.status).json({ error: err.message });
    if (err?.code === 'ER_NO_SUCH_TABLE') {
      return res.status(503).json({ error: 'Run migration 133: node backend/scripts/run-migration-133.js' });
    }
    console.error('[admin/instrument-lot-limits GET]', err);
    res.status(500).json({ error: 'Failed to fetch global lot limits' });
  }
});

/* ─── PATCH /api/admin/instrument-lot-limits ────────────────── */
router.patch('/instrument-lot-limits', requireAdmin, async (req, res) => {
  try {
    const market = String(req.body?.market || '').trim();
    if (!market) return res.status(400).json({ error: 'market is required' });
    await replaceGlobalMarketLotLimits(market, req.body.lotLimits || {});
    const data = await getGlobalInstrumentLotLimits(market);
    res.json({ ok: true, ...data });
  } catch (err) {
    if (err?.status) return res.status(err.status).json({ error: err.message });
    if (err?.code === 'ER_NO_SUCH_TABLE') {
      return res.status(503).json({ error: 'Run migration 133' });
    }
    console.error('[admin/instrument-lot-limits PATCH]', err);
    res.status(500).json({ error: err.message || 'Failed to save global lot limits' });
  }
});


/* ─── GET /api/admin/users/:id/report ───────────────────────── */
router.get('/users/:id/report', requireAdmin, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const {
      scope = 'all',
      from,
      to,
      format,
      page = 1,
      limit = 50,
      category = 'all',
    } = req.query;
    if (!['all', 'range'].includes(String(scope))) {
      return res.status(400).json({ error: 'Report scope must be all or range' });
    }
    const report = await fetchUserFullReport(query, userId, {
      scope,
      from,
      to,
      page,
      limit,
      category,
      paginate: format !== 'csv',
    });

    if (format === 'csv') {
      const csv = reportToCsv(report);
      const safeName = String(report.user?.name || 'user').replace(/[^\w.-]+/g, '_');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="user-${userId}-${safeName}-report.csv"`);
      return res.send(csv);
    }

    res.json(report);
  } catch (err) {
    if (err?.status) return res.status(err.status).json({ error: err.message });
    console.error('Admin GET /users/:id/report error:', err);
    res.status(500).json({ error: 'Failed to generate user report' });
  }
});

/* ─── DELETE /api/admin/users/:id/trading-records ───────────── */
router.delete('/users/:id/trading-records', requireAdminUsersDestructive, async (req, res) => {
  const userId = Number(req.params.id);
  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(400).json({ error: 'Invalid user id' });
  }
  if (req.body?.confirmation !== 'CLEAR TRADING HISTORY') {
    return res.status(400).json({ error: 'Type CLEAR TRADING HISTORY to confirm' });
  }

  let conn;
  try {
    await verifyDestructivePassword(req.body?.password, req.admin.userId);
    conn = await getConnection();
    await conn.beginTransaction();
    const result = await clearUserTradingHistory(conn, userId, req.admin);
    await conn.commit();
    res.json({
      message: `Past trading records for ${result.target.name} were cleared`,
      counts: result.counts,
      preserved: result.preserved,
    });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    console.error('[admin/clear-trading-records]', err);
    res.status(err?.status || 500).json({ error: err?.message || 'Failed to clear trading records' });
  } finally {
    conn?.release();
  }
});

/* ─── DELETE /api/admin/users/:id ───────────────────────────── */
router.delete('/users/:id', requireAdminUsersDestructive, async (req, res) => {
  const userId = Number(req.params.id);
  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(400).json({ error: 'Invalid user id' });
  }
  if (req.body?.confirmation !== 'DELETE ACCOUNT') {
    return res.status(400).json({ error: 'Type DELETE ACCOUNT to confirm' });
  }

  let conn;
  try {
    await verifyDestructivePassword(req.body?.password, req.admin.userId);
    conn = await getConnection();
    await conn.beginTransaction();
    const result = await deleteUserAccount(conn, userId, req.admin);
    await conn.commit();
    res.json({
      message: `${result.target.name}'s account and all related history were permanently deleted`,
      counts: result.counts,
    });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    console.error('[admin/delete-user-account]', err);
    res.status(err?.status || 500).json({ error: err?.message || 'Failed to delete user account' });
  } finally {
    conn?.release();
  }
});

/**
 * POST /api/admin/users/:id/impersonate
 * Super admin only — mint a short-lived user session token to open the trading app as that user.
 */
router.post('/users/:id/impersonate', requireSuperAdmin, async (req, res) => {
  try {
    const targetId = Number(req.params.id);
    if (!Number.isFinite(targetId) || targetId <= 0) {
      return res.status(400).json({ error: 'Invalid user id' });
    }
    if (targetId === req.admin.userId) {
      return res.status(400).json({ error: 'You are already logged in as this account' });
    }

    const rows = await query(
      `SELECT id, name, email, phone, role, status,
              own_refer_code AS ownReferCode
       FROM users WHERE id = ? LIMIT 1`,
      [targetId]
    );
    const user = rows?.[0];
    if (!user) return res.status(404).json({ error: 'User not found' });

    if (user.role === 'admin' || user.role === 'super_admin') {
      return res.status(403).json({ error: 'Cannot login as another admin. Use a client / distributor / staff account.' });
    }
    if (user.status !== 'approved') {
      return res.status(403).json({
        error: `Account status is "${user.status}". Only approved accounts can be opened.`,
      });
    }

    const jwtPayload = {
      userId: user.id,
      role: user.role,
      email: user.email,
      impersonation: true,
      impersonatedBy: req.admin.userId,
    };
    if (user.role === 'distributor') {
      jwtPayload.distributorId = user.id;
      jwtPayload.code = String(user.ownReferCode || '').trim().toUpperCase();
    }

    const token = jwt.sign(jwtPayload, JWT_SECRET, { expiresIn: '2h' });
    const { ownReferCode, ...rest } = user;
    const safeUser = {
      ...rest,
      ...(user.role === 'distributor'
        ? { code: jwtPayload.code, ownReferCode }
        : {}),
    };

    res.json({
      ok: true,
      token,
      user: safeUser,
      impersonation: {
        by: req.admin.userId,
        targetUserId: user.id,
        expiresIn: '2h',
      },
    });
  } catch (err) {
    console.error('[admin/users/impersonate]', err);
    res.status(500).json({ error: err.message || 'Failed to start impersonation' });
  }
});

/* ─── PATCH /api/admin/users/:id/status ─────────────────────── */
router.patch('/users/:id/status', requireAdmin, async (req, res) => {
  try {
    const status = String(req.body?.status || '').toLowerCase();
    if (!['pending', 'approved', 'rejected', 'suspended'].includes(status)) {
      return res.status(400).json({
        error: 'Invalid status. Use pending, approved, rejected, or suspended.',
      });
    }
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Invalid user id' });
    }

    const existing = await query(
      `SELECT id, status, role FROM users WHERE id = ? LIMIT 1`,
      [userId]
    );
    const current = existing?.[0];
    if (!current) return res.status(404).json({ error: 'User not found' });

    // Protect staff/admin accounts from accidental client suspend tooling
    if (
      ['admin', 'super_admin'].includes(String(current.role)) &&
      status !== 'approved' &&
      status !== 'rejected'
    ) {
      return res.status(400).json({
        error: 'Admin accounts can only be set to approved or rejected',
      });
    }

    const fromStatus = current.status != null ? String(current.status) : null;
    const note = String(req.body?.note || '').trim().slice(0, 255) || null;
    const actorId = Number(req.admin?.userId) || null;

    await query('UPDATE users SET status = ? WHERE id = ?', [status, userId]);

    try {
      await query(
        `INSERT INTO user_status_events (user_id, from_status, to_status, actor_id, note)
         VALUES (?, ?, ?, ?, ?)`,
        [userId, fromStatus, status, actorId, note]
      );
    } catch (logErr) {
      console.warn('[admin/status] status event log skipped:', logErr?.message || logErr);
    }

    // Suspend / reject / pending: kill active sessions immediately.
    if (status !== 'approved') {
      await kickUserSessions(userId, { io: req.app.get('io'), reason: 'ACCOUNT_BLOCKED' });
    }

    const rows = await query(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [userId]);
    const u = rows[0];
    res.json({
      user: u
        ? { ...u, ipFlagged: !!Number(u.ipFlagged), ipFlagExempt: !!Number(u.ipFlagExempt) }
        : null,
      statusChange: { from: fromStatus, to: status },
    });
  } catch (err) {
    console.error('[admin/users/:id/status]', err);
    res.status(500).json({ error: 'Failed to update status' });
  }
});

/* ─── GET /api/admin/users/:id/status-history ───────────────── */
router.get('/users/:id/status-history', requireAdmin, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Invalid user id' });
    }
    const rows = await query(
      `SELECT e.id, e.user_id AS userId, e.from_status AS fromStatus, e.to_status AS toStatus,
              e.actor_id AS actorId, e.note, e.created_at AS createdAt,
              a.name AS actorName, a.email AS actorEmail
       FROM user_status_events e
       LEFT JOIN users a ON a.id = e.actor_id
       WHERE e.user_id = ?
       ORDER BY e.id DESC
       LIMIT 50`,
      [userId]
    ).catch(() => []);
    res.json({ events: rows || [] });
  } catch (err) {
    console.error('[admin/users/:id/status-history]', err);
    res.status(500).json({ error: 'Failed to load status history' });
  }
});

/* ─── PATCH /api/admin/users/:id/ip-flag ─────────────────────── */
router.patch('/users/:id/ip-flag', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const action = String(req.body?.action || '').toLowerCase();
    if (!['clear_temp', 'clear_permanent', 'revoke_exempt'].includes(action)) {
      return res.status(400).json({
        error: 'action must be clear_temp, clear_permanent, or revoke_exempt',
      });
    }

    const existing = await query('SELECT id FROM users WHERE id = ? LIMIT 1', [id]);
    if (!existing?.[0]) return res.status(404).json({ error: 'User not found' });

    if (action === 'clear_temp') await clearIpFlagTemporary(id);
    else if (action === 'clear_permanent') await clearIpFlagPermanent(id);
    else await revokeIpFlagExempt(id);

    const rows = await query(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [id]);
    const u = rows[0];
    let sharedUsers = [];
    if (u?.lastIp) sharedUsers = await listUsersOnIp(u.lastIp);
    res.json({
      ok: true,
      user: {
        ...u,
        ipFlagged: !!Number(u.ipFlagged),
        ipFlagExempt: !!Number(u.ipFlagExempt),
      },
      sharedUsers,
    });
  } catch (err) {
    if (err?.code === 'ER_BAD_FIELD_ERROR') {
      return res.status(503).json({ error: 'Run migration 070: node backend/scripts/run-migration-070.js' });
    }
    console.error('Admin PATCH /users/:id/ip-flag error:', err);
    res.status(500).json({ error: err.message || 'Failed to update IP flag' });
  }
});

/* ─── GET /api/admin/users/:id/ip-peers ──────────────────────── */
router.get('/users/:id/ip-peers', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const rows = await query('SELECT last_ip AS lastIp FROM users WHERE id = ? LIMIT 1', [id]);
    const ip = rows?.[0]?.lastIp;
    if (!ip) return res.json({ ip: null, users: [] });
    const users = await listUsersOnIp(ip);
    res.json({ ip, users });
  } catch (err) {
    if (err?.code === 'ER_BAD_FIELD_ERROR') {
      return res.status(503).json({ error: 'Run migration 070' });
    }
    res.status(500).json({ error: err.message || 'Failed to fetch IP peers' });
  }
});

/* ─── PATCH /api/admin/users/:id/role ───────────────────────── */
router.patch('/users/:id/role', requireAdmin, async (req, res) => {
  try {
    const { role } = req.body;
    const allowed = ['user', 'admin', 'super_admin', 'distributor', 'sales', 'rm'];
    if (!allowed.includes(role)) {
      return res.status(400).json({ error: 'Invalid role value' });
    }
    // Only super_admin can create/promote admins
    if ((role === 'admin' || role === 'super_admin') && req.admin.role !== 'super_admin') {
      return res.status(403).json({ error: 'Only super admin can assign admin roles' });
    }
    const targetId = Number(req.params.id);
    const existing = await query('SELECT id, role FROM users WHERE id = ? LIMIT 1', [targetId]);
    if (!existing?.length) return res.status(404).json({ error: 'User not found' });
    if (
      (existing[0].role === 'admin' || existing[0].role === 'super_admin') &&
      req.admin.role !== 'super_admin'
    ) {
      return res.status(403).json({ error: 'Only super admin can change admin accounts' });
    }

    await query('UPDATE users SET role = ? WHERE id = ?', [role, targetId]);
    if (role === 'admin') {
      await ensureDefaultPermissions(targetId);
    }
    const rows = await query(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [targetId]);
    res.json({ user: rows[0] });
  } catch (err) {
    console.error('[admin/role]', err);
    res.status(500).json({ error: 'Failed to update role' });
  }
});

/* ─── PATCH /api/admin/users/:id/kyc ─────────────────────────── */
router.patch('/users/:id/kyc', requireAdmin, async (req, res) => {
  try {
    const { kyc_status } = req.body;
    const val = Number(kyc_status);
    if (val !== 0 && val !== 1) {
      return res.status(400).json({ error: 'kyc_status must be 0 or 1' });
    }
    await query('UPDATE users SET kyc_status = ? WHERE id = ?', [val, req.params.id]);
    const rows = await query(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [req.params.id]);
    res.json({ user: rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update KYC status' });
  }
});

/* ─── GET /api/admin/kyc-requests ─────────────────────────────── */
router.get('/kyc-requests', requireAdmin, async (req, res) => {
  try {
    const { status } = req.query;
    const isExport = req.query.export === '1' || req.query.export === 'true';
    let where = '1=1';
    const params = [];
    if (status && ['pending', 'verified', 'rejected'].includes(status)) {
      where += ' AND kr.status = ?';
      params.push(status);
    }
    const dateFrom = String(req.query.from || req.query.dateFrom || '').trim();
    const dateTo = String(req.query.to || req.query.dateTo || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
      where += ` AND DATE(CONVERT_TZ(kr.created_at, '+00:00', '+05:30')) >= ?`;
      params.push(dateFrom);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      where += ` AND DATE(CONVERT_TZ(kr.created_at, '+00:00', '+05:30')) <= ?`;
      params.push(dateTo);
    }
    const limitNum = isExport ? 5000 : 100;
    const rows = await query(
      `SELECT kr.id, kr.user_id, kr.full_name AS fullName, kr.aadhaar_front_url AS aadhaarFrontUrl,
       kr.aadhaar_back_url AS aadhaarBackUrl, kr.pan_url AS panUrl, kr.selfie_url AS selfieUrl,
       kr.status, kr.created_at AS createdAt, u.email, u.phone
       FROM kyc_requests kr
       JOIN users u ON u.id = kr.user_id
       WHERE ${where}
       ORDER BY kr.created_at DESC
       LIMIT ${limitNum}`,
      params
    );
    res.json({ kycRequests: rows || [] });
  } catch (err) {
    console.error('[admin/kyc-requests]', err);
    res.status(500).json({ error: err.message || 'Failed to fetch KYC requests' });
  }
});

/* ─── PATCH /api/admin/kyc-requests/:id ───────────────────────── */
router.patch('/kyc-requests/:id', requireAdmin, async (req, res) => {
  try {
    const { action } = req.body; // 'approve' | 'reject'
    if (!action || !['approve', 'reject'].includes(action)) {
      return res.status(400).json({ error: 'action must be approve or reject' });
    }
    const rows = await query(
      'SELECT id, user_id, status FROM kyc_requests WHERE id = ?',
      [req.params.id]
    );
    const kyc = rows?.[0];
    if (!kyc) return res.status(404).json({ error: 'KYC request not found' });
    if (kyc.status !== 'pending') {
      return res.status(400).json({ error: 'KYC request is not pending' });
    }
    const newStatus = action === 'approve' ? 'verified' : 'rejected';
    await query(
      'UPDATE kyc_requests SET status = ?, verified_at = CURRENT_TIMESTAMP, verified_by = ? WHERE id = ?',
      [newStatus, req.admin.userId, req.params.id]
    );
    if (action === 'approve') {
      await query('UPDATE users SET kyc_status = 1 WHERE id = ?', [kyc.user_id]);
    }
    res.json({ ok: true, status: newStatus });
  } catch (err) {
    console.error('[admin/kyc-requests PATCH]', err);
    res.status(500).json({ error: err.message || 'Failed to process KYC' });
  }
});

/* ─── GET /api/admin/positions/timeline ───────────────────────── */
router.get('/positions/timeline', requireAdmin, async (req, res) => {
  try {
    const refType = String(req.query.refType || '').trim();
    const refId = Number(req.query.refId);
    const userId = req.query.userId != null ? Number(req.query.userId) : null;
    const data = await fetchPositionTimeline({ refType, refId, userId });
    res.json(data);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error('[admin/positions/timeline]', err);
    res.status(500).json({ error: err.message || 'Failed to load position timeline' });
  }
});

/* ─── GET /api/admin/option-positions ─────────────────────────── */
router.get('/option-positions', requireAdmin, async (req, res) => {
  try {
    const { user_id: userId } = req.query;
    let where = "op.status = 'open'";
    const params = [];
    if (userId) {
      where += ' AND op.user_id = ?';
      params.push(userId);
    }
    const rows = await query(
      `SELECT op.id, op.user_id AS userId, op.instrument_token AS instrumentToken,
              op.display_name AS displayName, op.option_instrument_id AS optionInstrumentId,
              op.strike_id AS strikeId, op.strike_price AS strikePrice, op.option_type AS optionType,
              op.side, op.lots, op.lot_size AS lotSize, op.avg_price AS avgPrice, op.brokerage,
              op.margin_used AS marginUsed, op.created_at AS createdAt,
              oi.spread_deviation AS spreadDeviation,
              oi.is_mcx AS isMcx,
              oi.option_spread_percent AS optionSpreadPercent,
              oi.option_spread_cap_rs AS optionSpreadCapRs,
              u.name AS userName, u.email AS userEmail, u.client_id AS clientId,
              u.main_wallet_balance AS mainWalletBalance, u.loss_limit_percent AS lossLimitPercent,
              u.last_seen_at AS lastSeenAt
       FROM option_positions op
       JOIN users u ON u.id = op.user_id
       LEFT JOIN option_instruments oi ON oi.id = op.option_instrument_id
       WHERE ${where}
       ORDER BY u.name, op.display_name`,
      params
    );

    const getUserIds = await query(
      `SELECT DISTINCT op.user_id AS userId, u.name AS userName, u.email AS userEmail, u.client_id AS clientId,
              u.main_wallet_balance AS mainWalletBalance, u.loss_limit_percent AS lossLimitPercent,
              u.last_seen_at AS lastSeenAt
       FROM option_positions op
       JOIN users u ON u.id = op.user_id
       WHERE op.status = 'open'
       ORDER BY u.name`
    );
    const usersWithPositions = await enrichUsersWithLossLimits(getUserIds);

    const positions = (rows || []).map((r) => {
      const lots = Number(r.lots) || 0;
      const lotSize = Number(r.lotSize) || 1;
      const avgPrice = Number(r.avgPrice) || 0;
      const qty = lots * lotSize;
      const spreadDeviation = Number(r.spreadDeviation) || 0;
      const isMcx = !!(r.isMcx === 1 || r.isMcx === true);
      const ltpNum = getOptionPositionMarkPrice(r);
      let pnl = null;
      if (ltpNum != null) {
        pnl = r.side === 'SELL' ? (avgPrice - ltpNum) * qty : (ltpNum - avgPrice) * qty;
      }
      return {
        id: r.id,
        userId: r.userId,
        userName: r.userName,
        userEmail: r.userEmail,
        clientId: r.clientId,
        instrumentToken: r.instrumentToken,
        displayName: r.displayName,
        optionInstrumentId: r.optionInstrumentId,
        strikeId: r.strikeId,
        strikePrice: r.strikePrice,
        optionType: r.optionType,
        isMcx,
        side: r.side,
        lots,
        lotSize,
        quantity: r.side === 'SELL' ? -qty : qty,
        avgPrice,
        brokerage: Number(r.brokerage) || 0,
        marginUsed: Number(r.marginUsed) || 0,
        spreadDeviation,
        optionSpreadPercent: r.optionSpreadPercent != null ? Number(r.optionSpreadPercent) : null,
        optionSpreadCapRs: r.optionSpreadCapRs != null ? Number(r.optionSpreadCapRs) : null,
        ltp: ltpNum,
        pnl,
        ...mapAdminPositionPresence(r),
      };
    });
    const gttMap = await fetchPendingExitGttMap(query);
    res.json({ positions: attachPendingGttToPositions(positions, gttMap, 'option'), usersWithPositions });
  } catch (err) {
    console.error('[admin/option-positions]', err);
    res.status(500).json({ error: 'Failed to fetch option positions' });
  }
});

/* ─── PATCH /api/admin/option-positions/:id ───────────────────── */
router.patch('/option-positions/:id', requireAdmin, async (req, res) => {
  try {
    const positionId = Number(req.params.id);
    const { lots, avgPrice, brokerage, marginUsed } = req.body || {};

    if (!positionId) {
      return res.status(400).json({ error: 'Invalid position id' });
    }

    const updates = [];
    const params = [];

    if (lots != null) {
      const lotsNum = Number(lots);
      if (Number.isNaN(lotsNum) || lotsNum <= 0) {
        return res.status(400).json({ error: 'lots must be a positive number' });
      }
      updates.push('lots = ?');
      params.push(lotsNum);
    }

    if (avgPrice != null) {
      const avgPriceNum = Number(avgPrice);
      if (avgPriceNum <= 0 || !Number.isFinite(avgPriceNum)) {
        return res.status(400).json({ error: 'avgPrice must be a positive number' });
      }
      updates.push('avg_price = ?');
      params.push(avgPriceNum);
    }

    if (brokerage != null) {
      const brokerageNum = Number(brokerage);
      if (brokerageNum < 0 || !Number.isFinite(brokerageNum)) {
        return res.status(400).json({ error: 'brokerage must be a non-negative number' });
      }
      updates.push('brokerage = ?');
      params.push(brokerageNum);
    }

    if (marginUsed != null) {
      const marginNum = Number(marginUsed);
      if (marginNum < 0 || !Number.isFinite(marginNum)) {
        return res.status(400).json({ error: 'marginUsed must be a non-negative number' });
      }
      updates.push('margin_used = ?');
      params.push(marginNum);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'Provide at least one of lots, avgPrice, brokerage, or marginUsed' });
    }

    const existing = await query(
      `SELECT id, user_id AS userId, display_name AS displayName, lots, avg_price AS avgPrice, status
       FROM option_positions WHERE id = ?`,
      [positionId]
    );
    if (!existing || existing.length === 0) {
      return res.status(404).json({ error: 'Position not found' });
    }

    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(positionId);

    await query(`UPDATE option_positions SET ${updates.join(', ')} WHERE id = ?`, params);

    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/option-positions PATCH]', err);
    res.status(500).json({ error: err.message || 'Failed to update position' });
  }
});

/* ─── POST /api/admin/option-positions/:id/close ──────────────── */
router.post('/option-positions/:id/close', requireAdmin, async (req, res) => {
  try {
    const positionId = Number(req.params.id);
    const { lots, price } = req.body || {};

    if (!positionId) {
      return res.status(400).json({ error: 'Invalid position id' });
    }

    const posRows = await query(
      'SELECT id, user_id AS userId FROM option_positions WHERE id = ? AND status = ?',
      [positionId, 'open']
    );
    if (!posRows || posRows.length === 0) {
      return res.status(404).json({ error: 'Position not found or already closed' });
    }
    const userId = posRows[0].userId;

    const conn = await getConnection();
    try {
      await conn.beginTransaction();
      const result = await closeOptionPosition(conn, {
        positionId,
        userId,
        lots,
        price,
        skipMarketCheck: true,
        skipPolicyCheck: true,

        adminNote: '(Admin close)',
      });
      await conn.commit();
      res.json({ ok: true, ...result });
    } catch (err) {
      await conn.rollback();
      if (err.status) {
        const body = { error: err.message };
        if (err.loss_limit != null) {
          body.loss_limit = err.loss_limit;
          body.loss = err.loss;
        }
        return res.status(err.status).json(body);
      }
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('[admin/option-positions close]', err);
    res.status(500).json({ error: err.message || 'Failed to close position' });
  }
});

/* ─── GET /api/admin/stock-positions ──────────────────────────── */
router.get('/stock-positions', requireAdmin, async (req, res) => {
  try {
    const { user_id: userId } = req.query;
    let where = "sp.status = 'open' AND sp.quantity > 0";
    const params = [];
    if (userId) {
      where += ' AND sp.user_id = ?';
      params.push(userId);
    }
    const rows = await query(
      `SELECT sp.id, sp.user_id AS userId, sp.instrument_id AS instrumentId,
              sp.quantity, sp.avg_price AS avgPrice, sp.side, sp.margin_used AS marginUsed,
              sp.created_at AS createdAt,
              i.name AS displayName, i.instrument_token AS instrumentToken,
              i.spread_deviation AS spreadDeviation,
              u.name AS userName, u.email AS userEmail, u.client_id AS clientId,
              u.main_wallet_balance AS mainWalletBalance, u.loss_limit_percent AS lossLimitPercent,
              u.last_seen_at AS lastSeenAt
       FROM stock_positions sp
       JOIN instruments i ON i.id = sp.instrument_id
       JOIN users u ON u.id = sp.user_id
       WHERE ${where}
       ORDER BY u.name, i.name`,
      params
    );

    const getUserIds = await query(
      `SELECT DISTINCT sp.user_id AS userId, u.name AS userName, u.email AS userEmail, u.client_id AS clientId,
              u.main_wallet_balance AS mainWalletBalance, u.loss_limit_percent AS lossLimitPercent,
              u.last_seen_at AS lastSeenAt
       FROM stock_positions sp
       JOIN users u ON u.id = sp.user_id
       WHERE sp.status = 'open' AND sp.quantity > 0
       ORDER BY u.name`
    );
    const usersWithPositions = await enrichUsersWithLossLimits(getUserIds);

    const positions = (rows || []).map((r) => {
      const quantity = Number(r.quantity) || 0;
      const avgPrice = Number(r.avgPrice) || 0;
      const side = r.side || 'BUY';
      const spreadDeviation = Number(r.spreadDeviation) || 0;
      const ltpNum = getPositionMarkPrice(r.instrumentToken, spreadDeviation, side);
      let pnl = null;
      if (ltpNum != null) {
        pnl = side === 'SELL' ? (avgPrice - ltpNum) * quantity : (ltpNum - avgPrice) * quantity;
      }
      return {
        id: r.id,
        userId: r.userId,
        userName: r.userName,
        userEmail: r.userEmail,
        clientId: r.clientId,
        instrumentId: r.instrumentId,
        instrumentToken: r.instrumentToken,
        displayName: r.displayName,
        side,
        quantity,
        avgPrice,
        marginUsed: Number(r.marginUsed) || 0,
        spreadDeviation,
        ltp: ltpNum,
        pnl,
        ...mapAdminPositionPresence(r),
      };
    });
    const gttMap = await fetchPendingExitGttMap(query);
    res.json({ positions: attachPendingGttToPositions(positions, gttMap, 'stock'), usersWithPositions });
  } catch (err) {
    console.error('[admin/stock-positions]', err);
    res.status(500).json({ error: 'Failed to fetch stock positions' });
  }
});

/* ─── PATCH /api/admin/stock-positions/:id ────────────────────── */
router.patch('/stock-positions/:id', requireAdmin, async (req, res) => {
  try {
    const positionId = Number(req.params.id);
    const { quantity, avgPrice, marginUsed } = req.body || {};

    if (!positionId) {
      return res.status(400).json({ error: 'Invalid position id' });
    }

    const updates = [];
    const params = [];

    if (quantity != null) {
      const qtyNum = Math.floor(Number(quantity));
      if (!Number.isInteger(qtyNum) || qtyNum <= 0) {
        return res.status(400).json({ error: 'quantity must be a positive integer' });
      }
      updates.push('quantity = ?');
      params.push(qtyNum);
    }

    if (avgPrice != null) {
      const avgPriceNum = Number(avgPrice);
      if (avgPriceNum <= 0 || !Number.isFinite(avgPriceNum)) {
        return res.status(400).json({ error: 'avgPrice must be a positive number' });
      }
      updates.push('avg_price = ?');
      params.push(avgPriceNum);
    }

    if (marginUsed != null) {
      const marginNum = Number(marginUsed);
      if (marginNum < 0 || !Number.isFinite(marginNum)) {
        return res.status(400).json({ error: 'marginUsed must be a non-negative number' });
      }
      updates.push('margin_used = ?');
      params.push(marginNum);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'Provide at least one of quantity, avgPrice, or marginUsed' });
    }

    const existing = await query(
      `SELECT sp.id, sp.user_id AS userId, sp.quantity, sp.avg_price AS avgPrice, sp.margin_used AS marginUsed,
              i.name AS displayName, sp.status
       FROM stock_positions sp
       JOIN instruments i ON i.id = sp.instrument_id
       WHERE sp.id = ?`,
      [positionId]
    );
    if (!existing || existing.length === 0) {
      return res.status(404).json({ error: 'Position not found' });
    }

    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(positionId);

    await query(`UPDATE stock_positions SET ${updates.join(', ')} WHERE id = ?`, params);

    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/stock-positions PATCH]', err);
    res.status(500).json({ error: err.message || 'Failed to update position' });
  }
});

/* ─── POST /api/admin/stock-positions/:id/close ───────────────── */
router.post('/stock-positions/:id/close', requireAdmin, async (req, res) => {
  try {
    const positionId = Number(req.params.id);
    const { quantity, price } = req.body || {};

    if (!positionId) {
      return res.status(400).json({ error: 'Invalid position id' });
    }

    const qtyNum = Math.floor(Number(quantity));
    const priceNum = Number(price);
    if (!Number.isInteger(qtyNum) || qtyNum <= 0) {
      return res.status(400).json({ error: 'quantity must be a positive integer' });
    }
    if (priceNum <= 0 || !Number.isFinite(priceNum)) {
      return res.status(400).json({ error: 'price must be a positive number' });
    }

    const posRows = await query(
      `SELECT sp.id, sp.user_id AS userId, sp.quantity, sp.avg_price AS avgPrice,
              sp.margin_used AS marginUsed, sp.bonus_margin_used AS bonusMarginUsed, sp.side, i.name AS instrumentName
       FROM stock_positions sp
       JOIN instruments i ON i.id = sp.instrument_id
       WHERE sp.id = ? AND sp.status = 'open'`,
      [positionId]
    );
    if (!posRows || posRows.length === 0) {
      return res.status(404).json({ error: 'Position not found or already closed' });
    }
    const pos = posRows[0];
    const availableQty = Number(pos.quantity) || 0;
    if (qtyNum > availableQty) {
      return res.status(400).json({ error: `Cannot close more than ${availableQty} share(s)` });
    }

    const conn = await getConnection();
    try {
      await conn.beginTransaction();

      const [users] = await conn.execute(
        'SELECT id, main_wallet_balance, stocks_balance, loss_limit_percent FROM users WHERE id = ? FOR UPDATE',
        [pos.userId]
      );
      const user = users[0];
      if (!user) {
        await conn.rollback();
        return res.status(404).json({ error: 'User not found' });
      }

      const paper = await isPaperMode();
      const side = pos.side || 'BUY';
      let result;
      if (side === 'SELL') {
        result = await closeStockShort(conn, {
          userId: pos.userId,
          user,
          positionId,
          instrumentName: pos.instrumentName,
          availableQty,
          avgPrice: Number(pos.avgPrice) || 0,
          positionMarginUsed: Number(pos.marginUsed) || 0,
          positionBonusMarginUsed: Number(pos.bonusMarginUsed ?? pos.bonus_margin_used) || 0,
          closeQty: qtyNum,
          prc: priceNum,
          paper,

        });
      } else {
        result = await closeStockLong(conn, {
          userId: pos.userId,
          user,
          positionId,
          instrumentName: pos.instrumentName,
          availableQty,
          avgPrice: Number(pos.avgPrice) || 0,
          positionMarginUsed: Number(pos.marginUsed) || 0,
          positionBonusMarginUsed: Number(pos.bonusMarginUsed ?? pos.bonus_margin_used) || 0,
          closeQty: qtyNum,
          prc: priceNum,
          paper,

        });
      }

      await conn.commit();
      res.json({ ok: true, ...result });
    } catch (err) {
      await conn.rollback();
      if (err.status) {
        const body = { error: err.message };
        if (err.loss_limit != null) {
          body.loss_limit = err.loss_limit;
          body.loss = err.loss;
        }
        return res.status(err.status).json(body);
      }
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('[admin/stock-positions close]', err);
    res.status(500).json({ error: err.message || 'Failed to close position' });
  }
});

function mapAdminPositionPresence(r) {
  return {
    userIsOnline: isUserOnline(r.userId, r.lastSeenAt),
    userLastSeenAt: r.lastSeenAt || null,
    createdAt: r.createdAt || null,
  };
}

async function enrichUsersWithLossLimits(userRows) {
  const appSettings = await query(
    "SELECT `value` FROM app_settings WHERE `key` = 'app_loss_limit_percent' LIMIT 1"
  );
  const appLossLimitPercent = appSettings?.[0]?.value ? Number(appSettings[0].value) : 0;
  return Promise.all(
    (userRows || []).map(async (row) => {
      const userRow = {
        main_wallet_balance: row.mainWalletBalance,
        loss_limit_percent: row.lossLimitPercent,
      };
      const lossLimit = await getEffectiveLossLimit(userRow, appLossLimitPercent);
      const pct = await getEffectiveLossLimitPercent(userRow, appLossLimitPercent);

      let marginLevel = null;
      let balanceLossPct = null;
      let equity = null;
      let marginUsed = null;
      let inMarginCall = false;
      let atLiquidationRisk = false;
      let marginCallLevel = 120;
      try {
        const risk = await getUserMarginRiskSummary(
          row.userId,
          Number(row.mainWalletBalance) || 0,
          { loss_limit_percent: row.lossLimitPercent }
        );
        marginLevel = risk.margin_level;
        balanceLossPct = risk.balance_loss_pct;
        equity = risk.equity;
        marginUsed = risk.margin_used;
        inMarginCall = !!risk.in_margin_call;
        atLiquidationRisk = !!risk.at_liquidation_risk;
        marginCallLevel = risk.margin_call_level ?? 120;
      } catch (_) {}

      return {
        userId: row.userId,
        userName: row.userName,
        userEmail: row.userEmail,
        clientId: row.clientId ?? null,
        lastSeenAt: row.lastSeenAt || null,
        isOnline: isUserOnline(row.userId, row.lastSeenAt),
        lossLimit,
        lossLimitPercent: pct,
        marginLevel,
        balanceLossPct,
        equity,
        marginUsed,
        mainWalletBalance: Number(row.mainWalletBalance) || 0,
        inMarginCall,
        atLiquidationRisk,
        marginCallLevel,
      };
    })
  );
}

/* ─── GET /api/admin/users-margin-risk ─────────────────────────── */
router.get('/users-margin-risk', requireAdmin, async (req, res) => {
  try {
    const raw = String(req.query.user_ids || req.query.userIds || '').trim();
    if (!raw) return res.json({ users: [] });

    const userIds = [...new Set(
      raw.split(',').map((s) => parseInt(s.trim(), 10)).filter((n) => Number.isFinite(n) && n > 0)
    )];
    if (!userIds.length) return res.json({ users: [] });

    const placeholders = userIds.map(() => '?').join(',');
    const rows = await query(
      `SELECT u.id AS userId, u.name AS userName, u.email AS userEmail,
              u.client_id AS clientId, u.main_wallet_balance AS mainWalletBalance,
              u.loss_limit_percent AS lossLimitPercent
       FROM users u
       WHERE u.id IN (${placeholders})`,
      userIds
    );

    const users = await enrichUsersWithLossLimits(rows);
    res.json({ users });
  } catch (err) {
    console.error('[admin/users-margin-risk]', err);
    res.status(500).json({ error: 'Failed to fetch user margin risk' });
  }
});

/* ─── GET /api/admin/crypto-positions ─────────────────────────── */
router.get('/crypto-positions', requireAdmin, async (req, res) => {
  try {
    const { user_id: userId } = req.query;
    let where = "cp.status = 'open' AND cp.lots > 0";
    const params = [];
    if (userId) {
      where += ' AND cp.user_id = ?';
      params.push(userId);
    }
    const rows = await query(
      `SELECT cp.id, cp.user_id AS userId, cp.crypto_instrument_id AS instrumentId,
              cp.instrument_token AS instrumentToken, cp.display_name AS displayName,
              cp.symbol, cp.side, cp.lots, cp.lot_size AS lotSize, cp.avg_price AS avgPrice,
              cp.margin_used AS marginUsed, cp.product_type AS productType, cp.created_at AS createdAt,
              ci.spread_deviation AS spreadDeviation,
              u.name AS userName, u.email AS userEmail, u.client_id AS clientId,
              u.main_wallet_balance AS mainWalletBalance, u.loss_limit_percent AS lossLimitPercent,
              u.last_seen_at AS lastSeenAt
       FROM crypto_positions cp
       JOIN crypto_instruments ci ON ci.id = cp.crypto_instrument_id
       JOIN users u ON u.id = cp.user_id
       WHERE ${where}
       ORDER BY u.name, cp.display_name`,
      params
    );
    const getUserIds = await query(
      `SELECT DISTINCT cp.user_id AS userId, u.name AS userName, u.email AS userEmail, u.client_id AS clientId,
              u.main_wallet_balance AS mainWalletBalance, u.loss_limit_percent AS lossLimitPercent,
              u.last_seen_at AS lastSeenAt
       FROM crypto_positions cp
       JOIN users u ON u.id = cp.user_id
       WHERE cp.status = 'open' AND cp.lots > 0
       ORDER BY u.name`
    );
    const usersWithPositions = await enrichUsersWithLossLimits(getUserIds);

    const positions = (rows || []).map((r) => {
      const lots = Number(r.lots) || 0;
      const lotSize = Number(r.lotSize) || 1;
      const quantity = lots * lotSize;
      const avgPrice = Number(r.avgPrice) || 0;
      const side = r.side || 'BUY';
      const spreadDeviation = Number(r.spreadDeviation) || 0;
      const token = r.instrumentToken || `crypto:${String(r.symbol || '').toUpperCase()}`;
      const ltpNum = getPositionMarkPrice(token, spreadDeviation, side);
      let pnl = null;
      if (ltpNum != null) {
        pnl = side === 'SELL' ? (avgPrice - ltpNum) * quantity : (ltpNum - avgPrice) * quantity;
      }
      return {
        id: r.id,
        kind: 'crypto',
        market: 'crypto',
        userId: r.userId,
        userName: r.userName,
        userEmail: r.userEmail,
        clientId: r.clientId,
        instrumentId: r.instrumentId,
        instrumentToken: r.instrumentToken,
        displayName: r.displayName,
        symbol: r.symbol,
        side,
        lots,
        lotSize,
        quantity,
        avgPrice,
        marginUsed: Number(r.marginUsed) || 0,
        spreadDeviation: Number(r.spreadDeviation) || 0,
        productType: r.productType || 'intraday',
        ltp: ltpNum,
        pnl,
        currency: 'USD',
        ...mapAdminPositionPresence(r),
      };
    });
    const gttMap = await fetchPendingExitGttMap(query);
    res.json({ positions: attachPendingGttToPositions(positions, gttMap, 'crypto'), usersWithPositions });
  } catch (err) {
    console.error('[admin/crypto-positions]', err);
    res.status(500).json({ error: 'Failed to fetch crypto positions' });
  }
});

/* ─── GET /api/admin/international-positions ──────────────────── */
router.get('/international-positions', requireAdmin, async (req, res) => {
  try {
    const { user_id: userId, market } = req.query;
    let where = "ip.status = 'open' AND ip.lots > 0";
    const params = [];
    if (userId) {
      where += ' AND ip.user_id = ?';
      params.push(userId);
    }
    const marketFilter = String(market || '').toLowerCase();
    if (marketFilter && ['forex', 'comex', 'indices'].includes(marketFilter)) {
      where += ' AND ip.market = ?';
      params.push(marketFilter);
    }
    const rows = await query(
      `SELECT ip.id, ip.user_id AS userId, ip.market, ip.instrument_id AS instrumentId,
              ip.instrument_token AS instrumentToken, ip.display_name AS displayName,
              ip.symbol, ip.side, ip.lots, ip.lot_size AS lotSize, ip.avg_price AS avgPrice,
              ip.margin_used AS marginUsed, ip.product_type AS productType, ip.created_at AS createdAt,
              u.name AS userName, u.email AS userEmail, u.client_id AS clientId,
              u.main_wallet_balance AS mainWalletBalance, u.loss_limit_percent AS lossLimitPercent,
              u.last_seen_at AS lastSeenAt
       FROM international_positions ip
       JOIN users u ON u.id = ip.user_id
       WHERE ${where}
       ORDER BY u.name, ip.market, ip.display_name`,
      params
    );
    const getUserIds = await query(
      `SELECT DISTINCT ip.user_id AS userId, u.name AS userName, u.email AS userEmail, u.client_id AS clientId,
              u.main_wallet_balance AS mainWalletBalance, u.loss_limit_percent AS lossLimitPercent,
              u.last_seen_at AS lastSeenAt
       FROM international_positions ip
       JOIN users u ON u.id = ip.user_id
       WHERE ip.status = 'open' AND ip.lots > 0
       ORDER BY u.name`
    );
    const usersWithPositions = await enrichUsersWithLossLimits(getUserIds);

    const { getInternationalInstrument, getInternationalSpreadPrice } = await import(
      '../lib/internationalPosition.js'
    );

    const positions = await Promise.all(
      (rows || []).map(async (r) => {
        const lots = Number(r.lots) || 0;
        const lotSize = Number(r.lotSize) || 1;
        const quantity = lots * lotSize;
        const avgPrice = Number(r.avgPrice) || 0;
        const side = r.side || 'BUY';
        let spreadDeviation = 0;
        try {
          const inst = await getInternationalInstrument(r.market, r.instrumentId);
          spreadDeviation = Number(inst?.spreadDeviation) || 0;
        } catch (_) {}
        const markSide = side === 'SELL' ? 'BUY' : 'SELL';
        const ltp = getInternationalSpreadPrice(r.instrumentToken, spreadDeviation, markSide);
        const ltpNum = ltp != null && !isNaN(Number(ltp)) ? Number(ltp) : null;
        let pnl = null;
        if (ltpNum != null) {
          pnl = side === 'SELL' ? (avgPrice - ltpNum) * quantity : (ltpNum - avgPrice) * quantity;
        }
        return {
          id: r.id,
          kind: 'international',
          market: r.market,
          userId: r.userId,
          userName: r.userName,
          userEmail: r.userEmail,
          clientId: r.clientId,
          instrumentId: r.instrumentId,
          instrumentToken: r.instrumentToken,
          displayName: r.displayName,
          symbol: r.symbol,
          side,
          lots,
          lotSize,
          quantity,
          avgPrice,
          marginUsed: Number(r.marginUsed) || 0,
          spreadDeviation,
          productType: r.productType || 'intraday',
          ltp: ltpNum,
          pnl,
          currency: 'USD',
          ...mapAdminPositionPresence(r),
        };
      })
    );
    const gttMap = await fetchPendingExitGttMap(query);
    res.json({ positions: attachPendingGttToPositions(positions, gttMap, 'intl'), usersWithPositions });
  } catch (err) {
    console.error('[admin/international-positions]', err);
    res.status(500).json({ error: 'Failed to fetch international positions' });
  }
});

/* ─── GET /api/admin/us-stock-positions ───────────────────────── */
router.get('/us-stock-positions', requireAdmin, async (req, res) => {
  try {
    const { user_id: userId } = req.query;
    let where = "sp.status = 'open' AND sp.quantity > 0";
    const params = [];
    if (userId) {
      where += ' AND sp.user_id = ?';
      params.push(userId);
    }
    const rows = await query(
      `SELECT sp.id, sp.user_id AS userId, sp.us_stock_instrument_id AS instrumentId,
              sp.quantity, sp.avg_price AS avgPrice, sp.side, sp.margin_used AS marginUsed,
              sp.product_type AS productType, sp.created_at AS createdAt,
              i.name AS displayName, i.symbol, i.spread_deviation AS spreadDeviation,
              u.name AS userName, u.email AS userEmail, u.client_id AS clientId,
              u.main_wallet_balance AS mainWalletBalance, u.loss_limit_percent AS lossLimitPercent,
              u.last_seen_at AS lastSeenAt
       FROM us_stock_positions sp
       JOIN us_stocks_instruments i ON i.id = sp.us_stock_instrument_id
       JOIN users u ON u.id = sp.user_id
       WHERE ${where}
       ORDER BY u.name, i.name`,
      params
    );
    const getUserIds = await query(
      `SELECT DISTINCT sp.user_id AS userId, u.name AS userName, u.email AS userEmail, u.client_id AS clientId,
              u.main_wallet_balance AS mainWalletBalance, u.loss_limit_percent AS lossLimitPercent,
              u.last_seen_at AS lastSeenAt
       FROM us_stock_positions sp
       JOIN users u ON u.id = sp.user_id
       WHERE sp.status = 'open' AND sp.quantity > 0
       ORDER BY u.name`
    );
    const usersWithPositions = await enrichUsersWithLossLimits(getUserIds);

    const { toLtpToken } = await import('../lib/internationalSymbol.js');
    const { getSpreadAwarePrice } = await import('../lib/spreadMarketPrice.js');

    const positions = (rows || []).map((r) => {
      const quantity = Number(r.quantity) || 0;
      const avgPrice = Number(r.avgPrice) || 0;
      const side = r.side || 'BUY';
      const instrumentToken = toLtpToken('stocks', r.symbol);
      const spreadDeviation = Number(r.spreadDeviation) || 0;
      const markSide = side === 'SELL' ? 'BUY' : 'SELL';
      const ltp = getSpreadAwarePrice(instrumentToken, spreadDeviation, markSide);
      const ltpNum = ltp != null && !isNaN(Number(ltp)) ? Number(ltp) : null;
      let pnl = null;
      if (ltpNum != null) {
        pnl = side === 'SELL' ? (avgPrice - ltpNum) * quantity : (ltpNum - avgPrice) * quantity;
      }
      return {
        id: r.id,
        kind: 'us_stock',
        market: 'us_stock',
        userId: r.userId,
        userName: r.userName,
        userEmail: r.userEmail,
        clientId: r.clientId,
        instrumentId: r.instrumentId,
        instrumentToken,
        displayName: r.displayName,
        symbol: r.symbol,
        side,
        quantity,
        avgPrice,
        marginUsed: Number(r.marginUsed) || 0,
        spreadDeviation,
        productType: r.productType || 'intraday',
        ltp: ltpNum,
        pnl,
        currency: 'USD',
        ...mapAdminPositionPresence(r),
      };
    });
    const gttMap = await fetchPendingExitGttMap(query);
    res.json({ positions: attachPendingGttToPositions(positions, gttMap, 'us_stock'), usersWithPositions });
  } catch (err) {
    console.error('[admin/us-stock-positions]', err);
    res.status(500).json({ error: 'Failed to fetch US stock positions' });
  }
});

/* ─── PATCH /api/admin/crypto-positions/:id ───────────────────── */
router.patch('/crypto-positions/:id', requireAdmin, async (req, res) => {
  try {
    const positionId = Number(req.params.id);
    const { lots, avgPrice, marginUsed } = req.body || {};
    if (!positionId) return res.status(400).json({ error: 'Invalid position id' });

    const updates = [];
    const params = [];
    if (lots != null) {
      const lotsNum = Number(lots);
      if (!Number.isFinite(lotsNum) || lotsNum <= 0) {
        return res.status(400).json({ error: 'lots must be a positive number' });
      }
      updates.push('lots = ?');
      params.push(lotsNum);
    }
    if (avgPrice != null) {
      const avgPriceNum = Number(avgPrice);
      if (!Number.isFinite(avgPriceNum) || avgPriceNum <= 0) {
        return res.status(400).json({ error: 'avgPrice must be a positive number' });
      }
      updates.push('avg_price = ?');
      params.push(avgPriceNum);
    }
    if (marginUsed != null) {
      const marginNum = Number(marginUsed);
      if (!Number.isFinite(marginNum) || marginNum < 0) {
        return res.status(400).json({ error: 'marginUsed must be a non-negative number' });
      }
      updates.push('margin_used = ?');
      params.push(marginNum);
    }
    if (updates.length === 0) {
      return res.status(400).json({ error: 'Provide at least one of lots, avgPrice, or marginUsed' });
    }

    const existing = await query(
      `SELECT id, user_id AS userId, display_name AS displayName, lots, avg_price AS avgPrice, status
       FROM crypto_positions WHERE id = ?`,
      [positionId]
    );
    if (!existing?.length) return res.status(404).json({ error: 'Position not found' });

    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(positionId);
    await query(`UPDATE crypto_positions SET ${updates.join(', ')} WHERE id = ?`, params);

    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/crypto-positions PATCH]', err);
    res.status(500).json({ error: err.message || 'Failed to update position' });
  }
});

/* ─── PATCH /api/admin/international-positions/:id ────────────── */
router.patch('/international-positions/:id', requireAdmin, async (req, res) => {
  try {
    const positionId = Number(req.params.id);
    const { lots, avgPrice, marginUsed } = req.body || {};
    if (!positionId) return res.status(400).json({ error: 'Invalid position id' });

    const updates = [];
    const params = [];
    if (lots != null) {
      const lotsNum = Number(lots);
      if (!Number.isFinite(lotsNum) || lotsNum <= 0) {
        return res.status(400).json({ error: 'lots must be a positive number' });
      }
      updates.push('lots = ?');
      params.push(lotsNum);
    }
    if (avgPrice != null) {
      const avgPriceNum = Number(avgPrice);
      if (!Number.isFinite(avgPriceNum) || avgPriceNum <= 0) {
        return res.status(400).json({ error: 'avgPrice must be a positive number' });
      }
      updates.push('avg_price = ?');
      params.push(avgPriceNum);
    }
    if (marginUsed != null) {
      const marginNum = Number(marginUsed);
      if (!Number.isFinite(marginNum) || marginNum < 0) {
        return res.status(400).json({ error: 'marginUsed must be a non-negative number' });
      }
      updates.push('margin_used = ?');
      params.push(marginNum);
    }
    if (updates.length === 0) {
      return res.status(400).json({ error: 'Provide at least one of lots, avgPrice, or marginUsed' });
    }

    const existing = await query(
      `SELECT id, user_id AS userId, display_name AS displayName, market, lots, avg_price AS avgPrice, status
       FROM international_positions WHERE id = ?`,
      [positionId]
    );
    if (!existing?.length) return res.status(404).json({ error: 'Position not found' });

    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(positionId);
    await query(`UPDATE international_positions SET ${updates.join(', ')} WHERE id = ?`, params);

    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/international-positions PATCH]', err);
    res.status(500).json({ error: err.message || 'Failed to update position' });
  }
});

/* ─── PATCH /api/admin/us-stock-positions/:id ─────────────────── */
router.patch('/us-stock-positions/:id', requireAdmin, async (req, res) => {
  try {
    const positionId = Number(req.params.id);
    const { quantity, avgPrice, marginUsed } = req.body || {};
    if (!positionId) return res.status(400).json({ error: 'Invalid position id' });

    const updates = [];
    const params = [];
    if (quantity != null) {
      const qtyNum = Math.floor(Number(quantity));
      if (!Number.isInteger(qtyNum) || qtyNum <= 0) {
        return res.status(400).json({ error: 'quantity must be a positive integer' });
      }
      updates.push('quantity = ?');
      params.push(qtyNum);
    }
    if (avgPrice != null) {
      const avgPriceNum = Number(avgPrice);
      if (!Number.isFinite(avgPriceNum) || avgPriceNum <= 0) {
        return res.status(400).json({ error: 'avgPrice must be a positive number' });
      }
      updates.push('avg_price = ?');
      params.push(avgPriceNum);
    }
    if (marginUsed != null) {
      const marginNum = Number(marginUsed);
      if (!Number.isFinite(marginNum) || marginNum < 0) {
        return res.status(400).json({ error: 'marginUsed must be a non-negative number' });
      }
      updates.push('margin_used = ?');
      params.push(marginNum);
    }
    if (updates.length === 0) {
      return res.status(400).json({ error: 'Provide at least one of quantity, avgPrice, or marginUsed' });
    }

    const existing = await query(
      `SELECT sp.id, sp.user_id AS userId, sp.quantity, sp.avg_price AS avgPrice, sp.status, i.name AS displayName
       FROM us_stock_positions sp
       JOIN us_stocks_instruments i ON i.id = sp.us_stock_instrument_id
       WHERE sp.id = ?`,
      [positionId]
    );
    if (!existing?.length) return res.status(404).json({ error: 'Position not found' });

    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(positionId);
    await query(`UPDATE us_stock_positions SET ${updates.join(', ')} WHERE id = ?`, params);

    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/us-stock-positions PATCH]', err);
    res.status(500).json({ error: err.message || 'Failed to update position' });
  }
});

/* ─── POST /api/admin/crypto-positions/:id/close ──────────────── */
router.post('/crypto-positions/:id/close', requireAdmin, async (req, res) => {
  try {
    const positionId = Number(req.params.id);
    const lots = req.body?.lots ?? req.body?.quantity;
    const price = req.body?.price;
    if (!positionId) return res.status(400).json({ error: 'Invalid position id' });
    const priceNum = Number(price);
    if (!(priceNum > 0) || !Number.isFinite(priceNum)) {
      return res.status(400).json({ error: 'price must be a positive number' });
    }

    const posRows = await query(
      `SELECT id, user_id AS userId, lots, display_name AS displayName, side
       FROM crypto_positions WHERE id = ? AND status = 'open'`,
      [positionId]
    );
    if (!posRows?.length) return res.status(404).json({ error: 'Position not found or already closed' });
    const pos = posRows[0];

    const conn = await getConnection();
    try {
      await conn.beginTransaction();
      const result = await closeCryptoPosition(conn, {
        positionId,
        userId: pos.userId,
        lots,
        price: priceNum,
        skipPolicyCheck: true,
        adminNote: ' (Admin close)',
      });
      await conn.commit();
      res.json({ ok: true, ...result });
    } catch (err) {
      await conn.rollback();
      if (err.status) return res.status(err.status).json({ error: err.message });
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('[admin/crypto-positions close]', err);
    res.status(500).json({ error: err.message || 'Failed to close crypto position' });
  }
});

/* ─── POST /api/admin/international-positions/:id/close ───────── */
router.post('/international-positions/:id/close', requireAdmin, async (req, res) => {
  try {
    const positionId = Number(req.params.id);
    const lots = req.body?.lots ?? req.body?.quantity;
    const price = req.body?.price;
    if (!positionId) return res.status(400).json({ error: 'Invalid position id' });
    const priceNum = Number(price);
    if (!(priceNum > 0) || !Number.isFinite(priceNum)) {
      return res.status(400).json({ error: 'price must be a positive number' });
    }

    const posRows = await query(
      `SELECT id, user_id AS userId, lots, display_name AS displayName, side, market
       FROM international_positions WHERE id = ? AND status = 'open'`,
      [positionId]
    );
    if (!posRows?.length) return res.status(404).json({ error: 'Position not found or already closed' });
    const pos = posRows[0];
    const segment = segmentForMarket(pos.market);

    const conn = await getConnection();
    try {
      await conn.beginTransaction();
      const result = await closeInternationalPosition(conn, {
        positionId,
        userId: pos.userId,
        lots,
        price: priceNum,
        segment,
        skipPolicyCheck: true,
      });
      await conn.commit();
      res.json({ ok: true, ...result });
    } catch (err) {
      await conn.rollback();
      if (err.status) return res.status(err.status).json({ error: err.message });
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('[admin/international-positions close]', err);
    res.status(500).json({ error: err.message || 'Failed to close international position' });
  }
});

/* ─── POST /api/admin/us-stock-positions/:id/close ────────────── */
router.post('/us-stock-positions/:id/close', requireAdmin, async (req, res) => {
  try {
    const positionId = Number(req.params.id);
    const { quantity, price } = req.body || {};
    if (!positionId) return res.status(400).json({ error: 'Invalid position id' });

    const qtyNum = Math.floor(Number(quantity));
    const priceNum = Number(price);
    if (!Number.isInteger(qtyNum) || qtyNum <= 0) {
      return res.status(400).json({ error: 'quantity must be a positive integer' });
    }
    if (!(priceNum > 0) || !Number.isFinite(priceNum)) {
      return res.status(400).json({ error: 'price must be a positive number' });
    }

    const posRows = await query(
      `SELECT usp.id, usp.user_id AS userId, usp.quantity, usp.avg_price AS avgPrice,
              usp.margin_used AS marginUsed, usp.side, usp.created_at AS createdAt,
              i.name AS instrumentName
       FROM us_stock_positions usp
       LEFT JOIN us_stocks_instruments i ON i.id = usp.us_stock_instrument_id
       WHERE usp.id = ? AND usp.status = 'open'`,
      [positionId]
    );
    if (!posRows?.length) return res.status(404).json({ error: 'Position not found or already closed' });
    const pos = posRows[0];
    const availableQty = Number(pos.quantity) || 0;
    if (qtyNum > availableQty) {
      return res.status(400).json({ error: `Cannot close more than ${availableQty} share(s)` });
    }

    const conn = await getConnection();
    try {
      await conn.beginTransaction();
      const [users] = await conn.execute(
        'SELECT id, main_wallet_balance, loss_limit_percent FROM users WHERE id = ? FOR UPDATE',
        [pos.userId]
      );
      const user = users[0];
      if (!user) {
        await conn.rollback();
        return res.status(404).json({ error: 'User not found' });
      }

      const side = pos.side || 'BUY';
      const common = {
        userId: pos.userId,
        user,
        positionId,
        instrumentName: pos.instrumentName || 'US Stock',
        availableQty,
        avgPrice: Number(pos.avgPrice) || 0,
        positionMarginUsed: Number(pos.marginUsed) || 0,
        positionBonusMarginUsed: Number(pos.bonusMarginUsed ?? pos.bonus_margin_used) || 0,
        closeQty: qtyNum,
        prc: priceNum,
        skipPolicyCheck: true,
        createdAt: pos.createdAt,
      };
      const result = side === 'SELL'
        ? await closeUsStockShort(conn, common)
        : await closeUsStockLong(conn, common);

      await conn.commit();
      res.json({ ok: true, ...result });
    } catch (err) {
      await conn.rollback();
      if (err.status) return res.status(err.status).json({ error: err.message });
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('[admin/us-stock-positions close]', err);
    res.status(500).json({ error: err.message || 'Failed to close US stock position' });
  }
});

const EXECUTED_ORDER_TYPES = [
  'stock_buy',
  'stock_sell',
  'option_buy',
  'option_sell',
  'option_close',
  'option_gtt_exec',
  'portfolio_square_off',
  'crypto_close',
  'intl_close',
  'us_stock_buy',
  'us_stock_sell',
];

/* ─── GET /api/admin/pending-orders ─────────────────────────── */
router.get('/pending-orders', requireAdmin, async (req, res) => {
  try {
    const result = await fetchAdminPendingOrders(query, {
      userId: req.query.user_id ? Number(req.query.user_id) : null,
      search: req.query.search || '',
      kind: req.query.kind || 'all',
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json(result);
  } catch (err) {
    console.error('[admin/pending-orders]', err);
    res.status(500).json({ error: 'Failed to fetch pending orders' });
  }
});

/* ─── GET /api/admin/orders ─────────────────────────────────── */
router.get('/orders', requireAdmin, async (req, res) => {
  try {
    const { user_id: userId, search, page = 1, limit = 20 } = req.query;
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const offset = (pageNum - 1) * limitNum;

    const placeholders = EXECUTED_ORDER_TYPES.map(() => '?').join(', ');
    let where = `tl.type IN (${placeholders})`;
    const params = [...EXECUTED_ORDER_TYPES];

    if (userId) {
      where += ' AND tl.user_id = ?';
      params.push(userId);
    }
    if (search && String(search).trim()) {
      const term = `%${String(search).trim()}%`;
      where += ` AND (tl.title LIKE ? OR tl.description LIKE ? OR u.name LIKE ? OR u.email LIKE ?
        OR u.client_id LIKE ? OR CAST(u.id AS CHAR) LIKE ?)`;
      params.push(term, term, term, term, term, term);
    }

    const [countRows, rows] = await Promise.all([
      query(
        `SELECT COUNT(*) AS total FROM transaction_log tl
         JOIN users u ON u.id = tl.user_id
         WHERE ${where}`,
        params
      ),
      query(
        `SELECT tl.id, tl.user_id AS userId, tl.type, tl.title, tl.description, tl.amount, tl.created_at AS createdAt,
                u.name AS userName, u.email AS userEmail, u.client_id AS clientId
         FROM transaction_log tl
         JOIN users u ON u.id = tl.user_id
         WHERE ${where}
         ORDER BY tl.created_at DESC
         LIMIT ${limitNum} OFFSET ${offset}`,
        params
      ),
    ]);

    const total = Number(countRows?.[0]?.total) || 0;
    const orders = (rows || []).map((r) => ({
      id: r.id,
      userId: r.userId,
      userName: r.userName,
      userEmail: r.userEmail,
      clientId: r.clientId,
      type: r.type,
      title: r.title,
      description: r.description,
      amount: r.amount != null ? Number(r.amount) : null,
      createdAt: r.createdAt,
    }));

    const usersWithOrders = await query(
      `SELECT DISTINCT tl.user_id AS userId, u.name AS userName, u.email AS userEmail, u.client_id AS clientId
       FROM transaction_log tl
       JOIN users u ON u.id = tl.user_id
       WHERE tl.type IN (${placeholders})
       ORDER BY u.name`,
      EXECUTED_ORDER_TYPES
    );

    res.json({
      orders,
      usersWithOrders: usersWithOrders || [],
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum) || 1,
      },
    });
  } catch (err) {
    console.error('[admin/orders]', err);
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

/* ─── GET /api/admin/trade-history ──────────────────────────── */
router.get('/trade-history', requireAdmin, async (req, res) => {
  try {
    const { fetchAdminTradeHistory } = await import('../lib/tradeHistory.js');
    const result = await fetchAdminTradeHistory(query, {
      userId: req.query.user_id || null,
      search: req.query.search || '',
      status: req.query.status || 'all',
      segment: req.query.segment || 'all',
      dateFrom: req.query.date_from || req.query.from || null,
      dateTo: req.query.date_to || req.query.to || null,
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json(result);
  } catch (err) {
    console.error('[admin/trade-history]', err);
    res.status(500).json({ error: 'Failed to fetch trade history' });
  }
});

/* ─── PATCH /api/admin/users/bulk-wallet ─────────────────────── */
router.patch('/users/bulk-wallet', requireAdmin, async (req, res) => {
  try {
    const rawIds = Array.isArray(req.body?.user_ids) ? req.body.user_ids : [];
    const userIds = [...new Set(rawIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))];
    if (userIds.length === 0) {
      return res.status(400).json({ error: 'Select at least one user' });
    }
    if (userIds.length > 200) {
      return res.status(400).json({ error: 'Cannot update more than 200 users at once' });
    }

    if (req.body?.loss_limit_percent === undefined) {
      return res.status(400).json({ error: 'loss_limit_percent is required' });
    }

    let lossLimit = req.body.loss_limit_percent;
    if (lossLimit === null || lossLimit === '') {
      lossLimit = null;
    } else {
      lossLimit = parseFloat(lossLimit);
      if (Number.isNaN(lossLimit) || lossLimit < 0) {
        return res.status(400).json({ error: 'Invalid value for loss_limit_percent' });
      }
      if (lossLimit > 1000) {
        return res.status(400).json({ error: 'loss_limit_percent (liquidation margin level) cannot exceed 1000' });
      }
    }

    const placeholders = userIds.map(() => '?').join(', ');
    const result = await query(
      `UPDATE users SET loss_limit_percent = ? WHERE id IN (${placeholders})`,
      [lossLimit, ...userIds]
    );

    res.json({
      ok: true,
      updated: result?.affectedRows ?? userIds.length,
      userIds,
      loss_limit_percent: lossLimit,
    });
  } catch (err) {
    console.error('Admin PATCH /users/bulk-wallet error:', err);
    res.status(500).json({ error: 'Failed to update loss limits' });
  }
});

/* ─── PATCH /api/admin/users/:id/wallet ─────────────────────── */
router.patch('/users/:id/wallet', requireAdmin, async (req, res) => {
  try {
    const allowed = [
      'referral_wallet_balance',
      'distributor_wallet_balance',
      'bonus_usage_percent',
      'loss_limit_percent',
      'max_concurrent_sessions',
      'policy_profit_exit_hold_minutes',
      'policy_profit_sl_tp_hold_minutes',
    ];
    const updates = [];
    const params = [];

    for (const key of allowed) {
      if (req.body[key] === undefined) continue;
      let val = req.body[key];
      if (key.startsWith('policy_')) {
        if (val === null || val === '') {
          val = null;
        } else {
          val = Math.floor(Number(val));
          if (Number.isNaN(val) || val < 0) {
            return res.status(400).json({ error: `Invalid value for ${key}` });
          }
        }
      } else if (key === 'max_concurrent_sessions') {
        if (val === null || val === '') {
          val = null;
        } else {
          val = Math.floor(Number(val));
          if (Number.isNaN(val) || val < 0) {
            return res.status(400).json({ error: 'max_concurrent_sessions must be 0 (unlimited) or a positive integer' });
          }
        }
      } else if (key === 'bonus_usage_percent') {
        if (val === null || val === '') {
          val = null;
        } else {
          val = parseFloat(val);
          if (isNaN(val) || val < 0 || val > 100) {
            return res.status(400).json({ error: 'bonus_usage_percent must be between 0 and 100, or blank for global default' });
          }
        }
      } else if (val === null || val === '') {
        val = null;
      } else {
        val = parseFloat(val);
        if (isNaN(val) || val < 0) return res.status(400).json({ error: `Invalid value for ${key}` });
        if (key === 'loss_limit_percent' && val > 1000) {
          return res.status(400).json({ error: 'loss_limit_percent (liquidation margin level) cannot exceed 1000' });
        }
      }
      updates.push(`${key} = ?`);
      params.push(val);
    }

    if (updates.length === 0) return res.status(400).json({ error: 'No wallet fields provided' });

    params.push(req.params.id);
    await query(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);
    if (req.body.bonus_usage_percent !== undefined) {
      invalidateBonusWalletCache();
    }
    const rows = await query(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [req.params.id]);
    const u = rows[0];
    const appSettings = await query(
      "SELECT `value` FROM app_settings WHERE `key` = 'app_loss_limit_percent' LIMIT 1"
    );
    const appLossLimitPercent = appSettings?.[0]?.value ? Number(appSettings[0].value) : 0;
    const userRow = { main_wallet_balance: u.main_wallet_balance, loss_limit_percent: u.loss_limit_percent };
    const lossLimit = await getEffectiveLossLimit(userRow, appLossLimitPercent);
    const effectiveLossLimitPercent = await getEffectiveLossLimitPercent(userRow, appLossLimitPercent);
    const tradingPolicy = await getTradingPolicySettings(req.params.id);
    res.json({
      user: {
        ...u,
        lossLimit,
        effectiveLossLimitPercent,
        effectivePolicyExitHoldMinutes: tradingPolicy.profitExitHoldMinutes,
        effectivePolicySlTpHoldMinutes: tradingPolicy.profitSlTpHoldMinutes,
      },
    });
  } catch (err) {
    console.error('Admin PATCH /wallet error:', err);
    res.status(500).json({ error: 'Failed to update wallet' });
  }
});

/* ─── POST /api/admin/users/:id/balance-adjustments ─────────── */
router.post('/users/:id/balance-adjustments', requireAdmin, async (req, res) => {
  const userId = Number(req.params.id);
  const action = String(req.body?.action || '').trim().toLowerCase();
  const amount = Number(req.body?.amount);
  const note = String(req.body?.note || '').trim();

  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(400).json({ error: 'Invalid user id' });
  }
  if (!['add', 'deduct'].includes(action)) {
    return res.status(400).json({ error: 'Action must be add or deduct' });
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ error: 'Amount must be greater than zero' });
  }
  if (!note) {
    return res.status(400).json({ error: 'A note explaining this balance adjustment is required' });
  }
  if (note.length > 255) {
    return res.status(400).json({ error: 'Note must be 255 characters or less' });
  }

  const roundedAmount = Math.round(amount * 100) / 100;
  const conn = await getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.execute(
      `SELECT id, name, main_wallet_balance AS balance
       FROM users WHERE id = ? LIMIT 1 FOR UPDATE`,
      [userId]
    );
    const target = rows?.[0];
    if (!target) {
      await conn.rollback();
      return res.status(404).json({ error: 'User not found' });
    }

    const balanceBefore = Number(target.balance) || 0;
    if (action === 'deduct' && roundedAmount > balanceBefore) {
      await conn.rollback();
      return res.status(400).json({
        error: `Cannot deduct more than the available balance (₹${balanceBefore.toFixed(2)})`,
      });
    }
    const signedAmount = action === 'add' ? roundedAmount : -roundedAmount;
    const balanceAfter = Math.round((balanceBefore + signedAmount) * 100) / 100;

    await conn.execute(
      `UPDATE users SET main_wallet_balance = ? WHERE id = ?`,
      [balanceAfter, userId]
    );
    await conn.execute(
      `INSERT INTO transaction_log
        (user_id, type, title, description, amount, ref_type, metadata)
       VALUES (?, ?, ?, ?, ?, 'admin_balance_adjustment', ?)`,
      [
        userId,
        action === 'add' ? 'admin_balance_credit' : 'admin_balance_debit',
        action === 'add' ? 'Balance added by admin' : 'Balance deducted by admin',
        note,
        signedAmount,
        JSON.stringify({
          adminUserId: Number(req.admin?.userId) || null,
          adminRole: req.admin?.role || 'admin',
          note,
          balanceBefore,
          balanceAfter,
        }),
      ]
    );
    await conn.commit();

    const updated = await query(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [userId]);
    res.status(201).json({
      user: updated[0],
      adjustment: {
        action,
        amount: roundedAmount,
        signedAmount,
        note,
        balanceBefore,
        balanceAfter,
      },
    });
  } catch (err) {
    await conn.rollback();
    console.error('[admin/balance-adjustments]', err);
    res.status(500).json({ error: 'Failed to adjust balance' });
  } finally {
    conn.release();
  }
});

/* ─── POST /api/admin/users/:id/bonus-adjustments ───────────── */
router.post('/users/:id/bonus-adjustments', requireAdmin, async (req, res) => {
  const userId = Number(req.params.id);
  const action = String(req.body?.action || '').trim().toLowerCase();
  const amount = Number(req.body?.amount);
  const note = String(req.body?.note || '').trim();

  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(400).json({ error: 'Invalid user id' });
  }
  if (!['add', 'deduct'].includes(action)) {
    return res.status(400).json({ error: 'Action must be add or deduct' });
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ error: 'Amount must be greater than zero' });
  }
  if (!note) {
    return res.status(400).json({ error: 'A note explaining this bonus adjustment is required' });
  }
  if (note.length > 255) {
    return res.status(400).json({ error: 'Note must be 255 characters or less' });
  }

  const roundedAmount = Math.round(amount * 100) / 100;
  const conn = await getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.execute(
      `SELECT id, name, bonus_wallet_balance AS balance
       FROM users WHERE id = ? LIMIT 1 FOR UPDATE`,
      [userId]
    );
    const target = rows?.[0];
    if (!target) {
      await conn.rollback();
      return res.status(404).json({ error: 'User not found' });
    }

    const balanceBefore = Number(target.balance) || 0;
    if (action === 'deduct' && roundedAmount > balanceBefore) {
      await conn.rollback();
      return res.status(400).json({
        error: `Cannot deduct more than the available bonus balance (₹${balanceBefore.toFixed(2)})`,
      });
    }
    const signedAmount = action === 'add' ? roundedAmount : -roundedAmount;
    const balanceAfter = Math.round((balanceBefore + signedAmount) * 100) / 100;

    await conn.execute(
      `UPDATE users SET bonus_wallet_balance = ? WHERE id = ?`,
      [balanceAfter, userId]
    );
    await conn.execute(
      `INSERT INTO transaction_log
        (user_id, type, title, description, amount, ref_type, metadata)
       VALUES (?, ?, ?, ?, ?, 'admin_bonus_adjustment', ?)`,
      [
        userId,
        action === 'add' ? 'admin_bonus_credit' : 'admin_bonus_debit',
        action === 'add' ? 'Bonus added by admin' : 'Bonus deducted by admin',
        note,
        signedAmount,
        JSON.stringify({
          adminUserId: Number(req.admin?.userId) || null,
          adminRole: req.admin?.role || 'admin',
          note,
          balanceBefore,
          balanceAfter,
        }),
      ]
    );
    await conn.commit();

    const updated = await query(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [userId]);
    res.status(201).json({
      user: updated[0],
      adjustment: {
        action,
        amount: roundedAmount,
        signedAmount,
        note,
        balanceBefore,
        balanceAfter,
      },
    });
  } catch (err) {
    await conn.rollback();
    console.error('[admin/bonus-adjustments]', err);
    res.status(500).json({ error: 'Failed to adjust bonus balance' });
  } finally {
    conn.release();
  }
});

/* ─── POST /api/admin/users/:id/margin-adjustments ────────────── */
router.post('/users/:id/margin-adjustments', requireAdmin, async (req, res) => {
  const userId = Number(req.params.id);
  const action = String(req.body?.action || '').trim().toLowerCase();
  const amount = Number(req.body?.amount);
  const note = String(req.body?.note || '').trim();

  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(400).json({ error: 'Invalid user id' });
  }
  if (!['block', 'release'].includes(action)) {
    return res.status(400).json({ error: 'Action must be block or release' });
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ error: 'Amount must be greater than zero' });
  }
  if (!note) {
    return res.status(400).json({ error: 'A note explaining this margin adjustment is required' });
  }
  if (note.length > 255) {
    return res.status(400).json({ error: 'Note must be 255 characters or less' });
  }

  const roundedAmount = Math.round(amount * 100) / 100;
  const conn = await getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.execute(
      `SELECT id, name, admin_margin_hold AS adminMarginHold
       FROM users WHERE id = ? LIMIT 1 FOR UPDATE`,
      [userId]
    );
    const target = rows?.[0];
    if (!target) {
      await conn.rollback();
      return res.status(404).json({ error: 'User not found' });
    }

    const holdBefore = Number(target.adminMarginHold) || 0;
    if (action === 'release' && roundedAmount > holdBefore) {
      await conn.rollback();
      return res.status(400).json({
        error: `Cannot release more than the current admin margin hold (₹${holdBefore.toFixed(2)})`,
      });
    }
    const holdAfter = Math.round(
      (action === 'block' ? holdBefore + roundedAmount : holdBefore - roundedAmount) * 100
    ) / 100;

    await conn.execute(
      `UPDATE users SET admin_margin_hold = ? WHERE id = ?`,
      [holdAfter, userId]
    );
    await conn.execute(
      `INSERT INTO transaction_log
        (user_id, type, title, description, amount, ref_type, metadata)
       VALUES (?, ?, ?, ?, ?, 'admin_margin_adjustment', ?)`,
      [
        userId,
        action === 'block' ? 'admin_margin_block' : 'admin_margin_release',
        action === 'block' ? 'Margin blocked by admin' : 'Margin released by admin',
        note,
        action === 'block' ? -roundedAmount : roundedAmount,
        JSON.stringify({
          adminUserId: Number(req.admin?.userId) || null,
          adminRole: req.admin?.role || 'admin',
          note,
          holdBefore,
          holdAfter,
        }),
      ]
    );
    await conn.commit();

    const updated = await query(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [userId]);
    res.status(201).json({
      user: updated[0],
      adjustment: {
        action,
        amount: roundedAmount,
        note,
        holdBefore,
        holdAfter,
      },
    });
  } catch (err) {
    await conn.rollback();
    console.error('[admin/margin-adjustments]', err);
    res.status(500).json({ error: 'Failed to adjust margin hold' });
  } finally {
    conn.release();
  }
});

/* ─── PATCH /api/admin/users/:id/controls ───────────────────── */
router.patch('/users/:id/controls', requireAdmin, async (req, res) => {
  try {
    const allowed = [
      'enable_fds', 'enable_stocks', 'enable_options', 'enable_mcx', 'enable_futures', 'enable_crypto',
      'enable_forex', 'enable_comex', 'enable_indices', 'enable_us_stocks', 'enable_withdrawals',
      'enable_deposits', 'enable_limit_gtt',
    ];
    const updates = [];
    const params = [];

    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        const val = req.body[key] === true || req.body[key] === 1 || req.body[key] === '1' ? 1 : 0;
        updates.push(`${key} = ?`);
        params.push(val);
      }
    }

    if (updates.length === 0) return res.status(400).json({ error: 'No controls fields provided' });

    const userId = Number(req.params.id);
    const disableLimitGtt = req.body.enable_limit_gtt !== undefined
      && !(req.body.enable_limit_gtt === true || req.body.enable_limit_gtt === 1 || req.body.enable_limit_gtt === '1');
    const conn = await getConnection();
    let cancelledOrders = { option: 0, market: 0, cryptoLegacy: 0 };
    try {
      await conn.beginTransaction();
      const [users] = await conn.execute(
        'SELECT id FROM users WHERE id = ? LIMIT 1 FOR UPDATE',
        [userId]
      );
      if (!users[0]) {
        await conn.rollback();
        return res.status(404).json({ error: 'User not found' });
      }
      params.push(userId);
      await conn.execute(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);
      if (disableLimitGtt) {
        const [optionResult] = await conn.execute(
          "UPDATE option_gtt_orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND status = 'pending'",
          [userId]
        );
        const [marketResult] = await conn.execute(
          "UPDATE market_gtt_orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND status = 'pending'",
          [userId]
        );
        const [cryptoResult] = await conn.execute(
          "UPDATE crypto_gtt_orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND status = 'pending'",
          [userId]
        );
        cancelledOrders = {
          option: Number(optionResult.affectedRows) || 0,
          market: Number(marketResult.affectedRows) || 0,
          cryptoLegacy: Number(cryptoResult.affectedRows) || 0,
        };
      }
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
    await purgeInaccessibleWatchlistItems(userId);
    const rows = await query(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [req.params.id]);
    res.json({ user: rows[0], cancelledOrders });
  } catch (err) {
    console.error('Admin PATCH /controls error:', err);
    res.status(500).json({ error: 'Failed to update user controls' });
  }
});

/* ─── GET /api/admin/users/:id/brokerage ─────────────────────── */
router.get('/users/:id/brokerage', requireAdmin, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    if (!Number.isFinite(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Invalid user id' });
    }
    const rows = await query('SELECT id FROM users WHERE id = ?', [userId]);
    if (!rows?.length) return res.status(404).json({ error: 'User not found' });
    const brokerage = await getUserBrokerageConfig(userId);
    res.json({ brokerage });
  } catch (err) {
    console.error('Admin GET /brokerage error:', err);
    res.status(500).json({ error: 'Failed to fetch brokerage settings' });
  }
});

/* ─── PATCH /api/admin/users/:id/brokerage ───────────────────── */
router.patch('/users/:id/brokerage', requireAdmin, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    if (!Number.isFinite(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Invalid user id' });
    }
    const rows = await query('SELECT id FROM users WHERE id = ?', [userId]);
    if (!rows?.length) return res.status(404).json({ error: 'User not found' });

    const body = req.body || {};
    let brokerage;
    if ('amount' in body || 'brokerage_amount' in body || 'brokerageAmount' in body) {
      const raw = body.amount ?? body.brokerage_amount ?? body.brokerageAmount;
      brokerage = await setUserBrokerageAmount(userId, raw === '' ? null : raw);
    } else if (Array.isArray(body.segments)) {
      brokerage = await replaceUserBrokerageSettings(userId, body.segments);
    } else {
      brokerage = await setUserBrokerageAmount(userId, null);
    }
    res.json({ brokerage });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error('Admin PATCH /brokerage error:', err);
    res.status(500).json({ error: 'Failed to update brokerage settings' });
  }
});

/* ─── GET /api/admin/users/:id/leverage ──────────────────────── */
router.get('/users/:id/leverage', requireAdmin, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    if (!Number.isFinite(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Invalid user id' });
    }
    const rows = await query('SELECT id FROM users WHERE id = ?', [userId]);
    if (!rows?.length) return res.status(404).json({ error: 'User not found' });
    const leverage = await getUserLeverageConfig(userId);
    res.json({ leverage });
  } catch (err) {
    console.error('Admin GET /leverage error:', err);
    res.status(500).json({ error: 'Failed to fetch leverage settings' });
  }
});

/* ─── PATCH /api/admin/users/:id/leverage ────────────────────── */
router.patch('/users/:id/leverage', requireAdmin, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    if (!Number.isFinite(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Invalid user id' });
    }
    const rows = await query('SELECT id FROM users WHERE id = ?', [userId]);
    if (!rows?.length) return res.status(404).json({ error: 'User not found' });

    const body = req.body || {};
    let leverage;
    if (body.clear === true || body.reset === true) {
      leverage = await clearUserLeverageSettings(userId);
    } else if (Array.isArray(body.segments)) {
      leverage = await replaceUserLeverageSettings(userId, body.segments);
    } else {
      return res.status(400).json({ error: 'Provide segments array or clear: true' });
    }
    res.json({ leverage });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error('Admin PATCH /leverage error:', err);
    res.status(500).json({ error: 'Failed to update leverage settings' });
  }
});

/* ─── GET /api/admin/deposit-requests ─────────────────────────── */
async function queryFundingPeriodSummary(tableName, alias, dateFrom, dateTo) {
  let where = '1=1';
  const params = [];
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
    where += ` AND DATE(CONVERT_TZ(${alias}.created_at, '+00:00', '+05:30')) >= ?`;
    params.push(dateFrom);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
    where += ` AND DATE(CONVERT_TZ(${alias}.created_at, '+00:00', '+05:30')) <= ?`;
    params.push(dateTo);
  }
  const rows = await query(
    `SELECT status, COUNT(*) AS cnt, COALESCE(SUM(amount), 0) AS total
     FROM ${tableName} ${alias}
     WHERE ${where}
     GROUP BY status`,
    params
  ).catch(() => []);
  const summary = {
    completed: { count: 0, total: 0 },
    pending: { count: 0, total: 0 },
    rejected: { count: 0, total: 0 },
    all: { count: 0, total: 0 },
  };
  for (const row of rows || []) {
    const st = row.status;
    const cnt = Number(row.cnt) || 0;
    const total = Number(row.total) || 0;
    if (summary[st]) {
      summary[st].count = cnt;
      summary[st].total = total;
    }
    summary.all.count += cnt;
    summary.all.total += total;
  }
  return summary;
}

router.get('/deposit-requests', requireAdmin, async (req, res) => {
  try {
    const { status } = req.query;
    const isExport = req.query.export === '1' || req.query.export === 'true';
    let where = '1=1';
    const params = [];
    if (status && ['pending', 'completed', 'rejected'].includes(status)) {
      where += ' AND dr.status = ?';
      params.push(status);
    }
    const dateFrom = String(req.query.from || req.query.dateFrom || '').trim();
    const dateTo = String(req.query.to || req.query.dateTo || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
      where += ` AND DATE(CONVERT_TZ(dr.created_at, '+00:00', '+05:30')) >= ?`;
      params.push(dateFrom);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      where += ` AND DATE(CONVERT_TZ(dr.created_at, '+00:00', '+05:30')) <= ?`;
      params.push(dateTo);
    }
    const limitNum = isExport ? 5000 : 100;
    const rows = await query(
      `SELECT dr.id, dr.user_id AS userId, u.name, u.email, u.ip_flagged AS ipFlagged, dr.amount, dr.status, dr.payment_reference AS paymentReference, dr.screenshot_url AS screenshotUrl,
              dr.payment_method AS paymentMethod, dr.payment_account_label AS paymentAccountLabel, dr.usdt_amount AS usdtAmount,
              dr.rejection_note AS rejectionNote,
              dr.created_at AS createdAt, dr.completed_at AS completedAt,
              dr.completed_by AS completedById,
              admin.name AS completedByName,
              admin.email AS completedByEmail,
              admin.role AS completedByRole,
              admin.client_id AS completedByClientId
       FROM deposit_requests dr
       JOIN users u ON u.id = dr.user_id
       LEFT JOIN users admin ON admin.id = dr.completed_by
       WHERE ${where}
       ORDER BY dr.created_at DESC
       LIMIT ${limitNum}`,
      params
    );
    const requests = (rows || []).map((r) => ({
      ...r,
      ipFlagged: !!Number(r.ipFlagged),
      reference: `DEP${String(r.id).padStart(6, '0')}`,
      amount: Number(r.amount) || 0,
    }));
    const countRows = await query(
      `SELECT status, COUNT(*) AS cnt FROM deposit_requests GROUP BY status`
    ).catch(() => []);
    const statusCounts = { pending: 0, completed: 0, rejected: 0 };
    for (const row of countRows || []) {
      if (row.status in statusCounts) statusCounts[row.status] = Number(row.cnt) || 0;
    }
    const periodSummary = await queryFundingPeriodSummary('deposit_requests', 'dr', dateFrom, dateTo);
    res.json({
      depositRequests: requests,
      statusCounts,
      periodSummary,
      period: { from: dateFrom || null, to: dateTo || null },
    });
  } catch (err) {
    console.error('Admin GET /deposit-requests error:', err);
    res.status(500).json({ error: 'Failed to fetch deposit requests' });
  }
});

/* ─── PATCH /api/admin/deposit-requests/:id ─────────────────────── */
router.patch('/deposit-requests/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { action, rejectionNote } = req.body || {};
    if (!['approve', 'reject'].includes(action)) {
      return res.status(400).json({ error: 'action must be approve or reject' });
    }

    const conn = await getConnection();
    try {
      await conn.beginTransaction();

      const [rows] = await conn.execute(
        'SELECT id, user_id, amount, status FROM deposit_requests WHERE id = ? FOR UPDATE',
        [id]
      );
      const dr = rows?.[0];
      if (!dr || dr.status !== 'pending') {
        await conn.rollback();
        return res.status(400).json({ error: 'Deposit request not found or already processed' });
      }

      const userId = dr.user_id;
      const amount = Number(dr.amount) || 0;

      if (action === 'approve') {
        await conn.execute(
          'UPDATE users SET main_wallet_balance = main_wallet_balance + ? WHERE id = ?',
          [amount, userId]
        );
        await conn.execute(
          `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
           VALUES (?, 'wallet_deposit', 'Add Money', ?, ?, 'deposit_request', ?)`,
          [userId, `Deposit ₹${amount.toFixed(2)} credited to main wallet`, amount, id]
        );
        await processFirstDepositReferralReward(conn, {
          depositorUserId: userId,
          depositRequestId: id,
          depositAmount: amount,
        });
        await processDistributorDepositCommission(conn, {
          depositorUserId: userId,
          depositRequestId: id,
          depositAmount: amount,
        });
      }

      const note = action === 'reject' ? String(rejectionNote || '').trim().slice(0, 255) || null : null;
      await conn.execute(
        `UPDATE deposit_requests SET status = ?, completed_at = CURRENT_TIMESTAMP, completed_by = ?, rejection_note = ? WHERE id = ?`,
        [action === 'approve' ? 'completed' : 'rejected', req.admin.userId, note, id]
      );

      await conn.commit();

      emitDepositWebhook(id, action === 'approve' ? 'deposit.approved' : 'deposit.rejected', { action }).catch(() => {});

      const [updated] = await conn.execute(
        'SELECT id, amount, status, completed_at AS completedAt, rejection_note AS rejectionNote FROM deposit_requests WHERE id = ?',
        [id]
      );
      res.json({
        ok: true,
        depositRequest: {
          ...updated[0],
          amount: Number(updated[0]?.amount) || 0,
        },
      });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('Admin PATCH /deposit-requests error:', err);
    res.status(500).json({ error: err.message || 'Failed to process deposit request' });
  }
});

/* ─── GET /api/admin/withdrawal-requests ───────────────────────── */
router.get('/withdrawal-requests', requireAdmin, async (req, res) => {
  try {
    const { status } = req.query;
    const isExport = req.query.export === '1' || req.query.export === 'true';
    let where = '1=1';
    const params = [];
    if (status && ['pending', 'completed', 'rejected'].includes(status)) {
      where += ' AND wr.status = ?';
      params.push(status);
    }
    const dateFrom = String(req.query.from || req.query.dateFrom || '').trim();
    const dateTo = String(req.query.to || req.query.dateTo || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
      where += ` AND DATE(CONVERT_TZ(wr.created_at, '+00:00', '+05:30')) >= ?`;
      params.push(dateFrom);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      where += ` AND DATE(CONVERT_TZ(wr.created_at, '+00:00', '+05:30')) <= ?`;
      params.push(dateTo);
    }
    const limitNum = isExport ? 5000 : 100;
    const rows = await query(
      `SELECT wr.id, wr.user_id AS userId, u.name, u.email, u.ip_flagged AS ipFlagged, wr.amount, wr.upi_id AS upiId, wr.account_name AS accountName,
              wr.status, wr.rejection_note AS rejectionNote, wr.created_at AS createdAt, wr.completed_at AS completedAt,
              wr.completed_by AS completedById,
              admin.name AS completedByName,
              admin.email AS completedByEmail,
              admin.role AS completedByRole,
              admin.client_id AS completedByClientId
       FROM withdrawal_requests wr
       JOIN users u ON u.id = wr.user_id
       LEFT JOIN users admin ON admin.id = wr.completed_by
       WHERE ${where}
       ORDER BY wr.created_at DESC
       LIMIT ${limitNum}`,
      params
    );
    const requests = (rows || []).map((r) => ({
      ...r,
      ipFlagged: !!Number(r.ipFlagged),
      reference: `WDR${String(r.id).padStart(6, '0')}`,
      amount: Number(r.amount) || 0,
    }));
    const countRows = await query(
      `SELECT status, COUNT(*) AS cnt FROM withdrawal_requests GROUP BY status`
    ).catch(() => []);
    const statusCounts = { pending: 0, completed: 0, rejected: 0 };
    for (const row of countRows || []) {
      if (row.status in statusCounts) statusCounts[row.status] = Number(row.cnt) || 0;
    }
    const periodSummary = await queryFundingPeriodSummary('withdrawal_requests', 'wr', dateFrom, dateTo);
    res.json({
      withdrawalRequests: requests,
      statusCounts,
      periodSummary,
      period: { from: dateFrom || null, to: dateTo || null },
    });
  } catch (err) {
    console.error('Admin GET /withdrawal-requests error:', err);
    res.status(500).json({ error: 'Failed to fetch withdrawal requests' });
  }
});

/* ─── PATCH /api/admin/withdrawal-requests/:id ─────────────────── */
router.patch('/withdrawal-requests/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { action, rejectionNote } = req.body || {};
    if (!['approve', 'reject'].includes(action)) {
      return res.status(400).json({ error: 'action must be approve or reject' });
    }

    const conn = await getConnection();
    try {
      await conn.beginTransaction();

      const [rows] = await conn.execute(
        'SELECT id, user_id, amount, status FROM withdrawal_requests WHERE id = ? FOR UPDATE',
        [id]
      );
      const wr = rows?.[0];
      if (!wr || wr.status !== 'pending') {
        await conn.rollback();
        return res.status(400).json({ error: 'Withdrawal request not found or already processed' });
      }

      const userId = wr.user_id;
      const amount = Number(wr.amount) || 0;

      if (action === 'approve') {
        await conn.execute(
          `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
           VALUES (?, 'wallet_withdraw', 'Withdrawal', ?, ?, 'withdrawal_request', ?)`,
          [userId, `Withdrawal ₹${amount.toFixed(2)} sent to UPI`, -amount, id]
        );
      } else {
        await conn.execute(
          'UPDATE users SET main_wallet_balance = main_wallet_balance + ? WHERE id = ?',
          [amount, userId]
        );
      }

      const note = action === 'reject' ? String(rejectionNote || '').trim().slice(0, 255) || null : null;
      await conn.execute(
        `UPDATE withdrawal_requests SET status = ?, completed_at = CURRENT_TIMESTAMP, completed_by = ?, rejection_note = ? WHERE id = ?`,
        [action === 'approve' ? 'completed' : 'rejected', req.admin.userId, note, id]
      );

      await conn.commit();

      emitWithdrawalWebhook(id, action === 'approve' ? 'withdrawal.approved' : 'withdrawal.rejected', { action }).catch(() => {});

      const [updated] = await conn.execute(
        'SELECT id, amount, status, completed_at AS completedAt, rejection_note AS rejectionNote FROM withdrawal_requests WHERE id = ?',
        [id]
      );
      res.json({
        ok: true,
        withdrawalRequest: {
          ...updated[0],
          amount: Number(updated[0]?.amount) || 0,
        },
      });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('Admin PATCH /withdrawal-requests error:', err);
    res.status(500).json({ error: err.message || 'Failed to process withdrawal request' });
  }
});

/* ─── GET /api/admin/referral-transfer-requests ──────────────── */
router.get('/referral-transfer-requests', requireAdmin, async (req, res) => {
  try {
    const { status } = req.query;
    const isExport = req.query.export === '1' || req.query.export === 'true';
    let where = '1=1';
    const params = [];
    if (status && ['pending', 'completed', 'rejected'].includes(status)) {
      where += ' AND r.status = ?';
      params.push(status);
    }
    const dateFrom = String(req.query.from || req.query.dateFrom || '').trim();
    const dateTo = String(req.query.to || req.query.dateTo || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
      where += ` AND DATE(CONVERT_TZ(r.created_at, '+00:00', '+05:30')) >= ?`;
      params.push(dateFrom);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      where += ` AND DATE(CONVERT_TZ(r.created_at, '+00:00', '+05:30')) <= ?`;
      params.push(dateTo);
    }
    const limitNum = isExport ? 5000 : 200;
    const rows = await query(
      `SELECT r.id, r.user_id AS userId, r.amount, r.status,
              r.rejection_note AS rejectionNote, r.created_at AS createdAt, r.completed_at AS completedAt,
              u.name, u.email, u.phone,
              u.referral_wallet_balance AS referralWalletBalance, u.main_wallet_balance AS mainWalletBalance
       FROM referral_transfer_requests r
       JOIN users u ON u.id = r.user_id
       WHERE ${where}
       ORDER BY r.created_at DESC
       LIMIT ${limitNum}`,
      params
    );
    res.json({
      transferRequests: (rows || []).map((r) => ({
        ...r,
        amount: Number(r.amount) || 0,
        referralWalletBalance: Number(r.referralWalletBalance) || 0,
        mainWalletBalance: Number(r.mainWalletBalance) || 0,
        reference: `RTR${String(r.id).padStart(6, '0')}`,
      })),
    });
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') {
      return res.json({ transferRequests: [] });
    }
    console.error('[admin/referral-transfer-requests]', err);
    res.status(500).json({ error: 'Failed to fetch referral transfers' });
  }
});

router.patch('/referral-transfer-requests/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { action, rejectionNote } = req.body || {};
    if (!['approve', 'reject'].includes(action)) {
      return res.status(400).json({ error: 'action must be approve or reject' });
    }

    const conn = await getConnection();
    try {
      await conn.beginTransaction();
      const [rows] = await conn.execute(
        'SELECT id, user_id, amount, status FROM referral_transfer_requests WHERE id = ? FOR UPDATE',
        [id]
      );
      const tr = rows?.[0];
      if (!tr || tr.status !== 'pending') {
        await conn.rollback();
        return res.status(400).json({ error: 'Transfer request not found or already processed' });
      }
      const userId = tr.user_id;
      const amount = Number(tr.amount) || 0;

      if (action === 'approve') {
        await conn.execute(
          'UPDATE users SET main_wallet_balance = main_wallet_balance + ? WHERE id = ?',
          [amount, userId]
        );
        await conn.execute(
          `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id, metadata)
           VALUES (?, 'referral_to_main', 'Referral → Main wallet', ?, ?, 'referral_transfer_request', ?, ?)`,
          [
            userId,
            `[Referral] ₹${amount.toFixed(2)} credited to main wallet (admin approved)`,
            amount,
            id,
            JSON.stringify({ wallet: 'main', label: 'Referral → Main', mode: 'approved' }),
          ]
        );
      } else {
        await conn.execute(
          'UPDATE users SET referral_wallet_balance = referral_wallet_balance + ? WHERE id = ?',
          [amount, userId]
        );
        await conn.execute(
          `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id, metadata)
           VALUES (?, 'referral_transfer_refund', 'Referral transfer rejected', ?, ?, 'referral_transfer_request', ?, ?)`,
          [
            userId,
            `[Referral] ₹${amount.toFixed(2)} returned to referral wallet`,
            amount,
            id,
            JSON.stringify({ wallet: 'referral', label: 'Referral transfer rejected' }),
          ]
        );
      }

      const note = action === 'reject' ? String(rejectionNote || '').trim().slice(0, 255) || null : null;
      await conn.execute(
        `UPDATE referral_transfer_requests
         SET status = ?, completed_at = CURRENT_TIMESTAMP, completed_by = ?, rejection_note = ?
         WHERE id = ?`,
        [action === 'approve' ? 'completed' : 'rejected', req.admin.userId, note, id]
      );
      await conn.commit();

      const [updated] = await conn.execute(
        'SELECT id, amount, status, completed_at AS completedAt, rejection_note AS rejectionNote FROM referral_transfer_requests WHERE id = ?',
        [id]
      );
      res.json({
        ok: true,
        transferRequest: {
          ...updated[0],
          amount: Number(updated[0]?.amount) || 0,
          reference: `RTR${String(id).padStart(6, '0')}`,
        },
      });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('[admin/referral-transfer-requests PATCH]', err);
    res.status(500).json({ error: err.message || 'Failed to process transfer' });
  }
});

/* ─── GET /api/admin/distributor-withdrawal-requests ─────────── */
router.get('/distributor-withdrawal-requests', requireAdmin, async (req, res) => {
  try {
    const { status } = req.query;
    const isExport = req.query.export === '1' || req.query.export === 'true';
    let where = '1=1';
    const params = [];
    if (status && ['pending', 'completed', 'rejected'].includes(status)) {
      where += ' AND w.status = ?';
      params.push(status);
    }
    const dateFrom = String(req.query.from || req.query.dateFrom || '').trim();
    const dateTo = String(req.query.to || req.query.dateTo || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
      where += ` AND DATE(CONVERT_TZ(w.created_at, '+00:00', '+05:30')) >= ?`;
      params.push(dateFrom);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      where += ` AND DATE(CONVERT_TZ(w.created_at, '+00:00', '+05:30')) <= ?`;
      params.push(dateTo);
    }
    const limitNum = isExport ? 5000 : 200;
    const rows = await query(
      `SELECT w.id, w.user_id AS userId, w.amount, w.upi_id AS upiId, w.account_name AS accountName,
              w.status, w.rejection_note AS rejectionNote, w.created_at AS createdAt, w.completed_at AS completedAt,
              u.name, u.email, u.phone,
              u.distributor_wallet_balance AS distributorWalletBalance, u.own_refer_code AS distributorCode
       FROM distributor_withdrawal_requests w
       JOIN users u ON u.id = w.user_id
       WHERE ${where}
       ORDER BY w.created_at DESC
       LIMIT ${limitNum}`,
      params
    );
    res.json({
      withdrawalRequests: (rows || []).map((r) => ({
        ...r,
        amount: Number(r.amount) || 0,
        distributorWalletBalance: Number(r.distributorWalletBalance) || 0,
        reference: `DWR${String(r.id).padStart(6, '0')}`,
      })),
    });
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') {
      return res.json({ withdrawalRequests: [] });
    }
    console.error('[admin/distributor-withdrawal-requests]', err);
    res.status(500).json({ error: 'Failed to fetch distributor withdrawals' });
  }
});

router.patch('/distributor-withdrawal-requests/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { action, rejectionNote } = req.body || {};
    if (!['approve', 'reject'].includes(action)) {
      return res.status(400).json({ error: 'action must be approve or reject' });
    }

    const conn = await getConnection();
    try {
      await conn.beginTransaction();
      const [rows] = await conn.execute(
        'SELECT id, user_id, amount, status, upi_id FROM distributor_withdrawal_requests WHERE id = ? FOR UPDATE',
        [id]
      );
      const wr = rows?.[0];
      if (!wr || wr.status !== 'pending') {
        await conn.rollback();
        return res.status(400).json({ error: 'Withdrawal request not found or already processed' });
      }
      const userId = wr.user_id;
      const amount = Number(wr.amount) || 0;

      if (action === 'approve') {
        await conn.execute(
          `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id, metadata)
           VALUES (?, 'distributor_withdraw', 'Distributor payout', ?, ?, 'distributor_withdrawal_request', ?, ?)`,
          [
            userId,
            `[Distributor] Payout ₹${amount.toFixed(2)} sent to ${wr.upi_id || 'UPI'}`,
            -amount,
            id,
            JSON.stringify({ wallet: 'distributor', label: 'Distributor payout' }),
          ]
        );
      } else {
        await conn.execute(
          'UPDATE users SET distributor_wallet_balance = distributor_wallet_balance + ? WHERE id = ?',
          [amount, userId]
        );
        await conn.execute(
          `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id, metadata)
           VALUES (?, 'distributor_withdraw_refund', 'Distributor withdraw rejected', ?, ?, 'distributor_withdrawal_request', ?, ?)`,
          [
            userId,
            `[Distributor] ₹${amount.toFixed(2)} returned to distributor wallet`,
            amount,
            id,
            JSON.stringify({ wallet: 'distributor', label: 'Distributor withdraw rejected' }),
          ]
        );
      }

      const note = action === 'reject' ? String(rejectionNote || '').trim().slice(0, 255) || null : null;
      await conn.execute(
        `UPDATE distributor_withdrawal_requests
         SET status = ?, completed_at = CURRENT_TIMESTAMP, completed_by = ?, rejection_note = ?
         WHERE id = ?`,
        [action === 'approve' ? 'completed' : 'rejected', req.admin.userId, note, id]
      );
      await conn.commit();

      const [updated] = await conn.execute(
        'SELECT id, amount, status, completed_at AS completedAt, rejection_note AS rejectionNote FROM distributor_withdrawal_requests WHERE id = ?',
        [id]
      );
      res.json({
        ok: true,
        withdrawalRequest: {
          ...updated[0],
          amount: Number(updated[0]?.amount) || 0,
          reference: `DWR${String(id).padStart(6, '0')}`,
        },
      });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('[admin/distributor-withdrawal-requests PATCH]', err);
    res.status(500).json({ error: err.message || 'Failed to process withdrawal' });
  }
});

/* ─── GET /api/admin/nav-counts (sidebar badges) ─────────────── */
router.get('/nav-counts', requireAdmin, async (req, res) => {
  try {
    const [
      userRows,
      chatUnread,
      depositRows,
      withdrawalRows,
      kycRows,
      referralTransferRows,
      distWithdrawRows,
      latestDepositRows,
      latestWithdrawalRows,
    ] = await Promise.all([
      query("SELECT COUNT(*) AS cnt FROM users WHERE status = 'pending'"),
      countUnreadForIdentity({ role: 'admin', id: 0 }).catch(() => 0),
      query("SELECT COUNT(*) AS cnt FROM deposit_requests WHERE status = 'pending'"),
      query("SELECT COUNT(*) AS cnt FROM withdrawal_requests WHERE status = 'pending'"),
      query("SELECT COUNT(*) AS cnt FROM kyc_requests WHERE status = 'pending'"),
      query("SELECT COUNT(*) AS cnt FROM referral_transfer_requests WHERE status = 'pending'").catch(() => [{ cnt: 0 }]),
      query("SELECT COUNT(*) AS cnt FROM distributor_withdrawal_requests WHERE status = 'pending'").catch(() => [{ cnt: 0 }]),
      query(
        `SELECT dr.id, dr.amount, dr.status, u.name AS userName, u.client_id AS clientId, u.ip_flagged AS ipFlagged
         FROM deposit_requests dr
         LEFT JOIN users u ON u.id = dr.user_id
         ORDER BY dr.id DESC LIMIT 1`
      ).catch(() => []),
      query(
        `SELECT wr.id, wr.amount, wr.status, u.name AS userName, u.client_id AS clientId, u.ip_flagged AS ipFlagged
         FROM withdrawal_requests wr
         LEFT JOIN users u ON u.id = wr.user_id
         ORDER BY wr.id DESC LIMIT 1`
      ).catch(() => []),
    ]);

    const latestDeposit = latestDepositRows?.[0]
      ? {
          id: Number(latestDepositRows[0].id) || 0,
          amount: Number(latestDepositRows[0].amount) || 0,
          status: latestDepositRows[0].status || null,
          userName: latestDepositRows[0].userName || null,
          clientId: latestDepositRows[0].clientId || null,
          ipFlagged: !!Number(latestDepositRows[0].ipFlagged),
        }
      : null;
    const latestWithdrawal = latestWithdrawalRows?.[0]
      ? {
          id: Number(latestWithdrawalRows[0].id) || 0,
          amount: Number(latestWithdrawalRows[0].amount) || 0,
          status: latestWithdrawalRows[0].status || null,
          userName: latestWithdrawalRows[0].userName || null,
          clientId: latestWithdrawalRows[0].clientId || null,
          ipFlagged: !!Number(latestWithdrawalRows[0].ipFlagged),
        }
      : null;

    res.json({
      users: Number(userRows?.[0]?.cnt) || 0,
      chat: Number(chatUnread) || 0,
      depositRequests: Number(depositRows?.[0]?.cnt) || 0,
      withdrawalRequests: Number(withdrawalRows?.[0]?.cnt) || 0,
      kycRequests: Number(kycRows?.[0]?.cnt) || 0,
      referralTransfers: Number(referralTransferRows?.[0]?.cnt) || 0,
      distributorWithdrawals: Number(distWithdrawRows?.[0]?.cnt) || 0,
      latestDepositRequest: latestDeposit,
      latestWithdrawalRequest: latestWithdrawal,
    });
  } catch (err) {
    console.error('[admin/nav-counts]', err);
    res.status(500).json({ error: 'Failed to fetch nav counts' });
  }
});

/* ─── GET /api/admin/analytics/financial ─────────────────────── */
router.get('/analytics/financial', requireAdmin, async (req, res) => {
  try {
    const period = ['today', '7d', '30d'].includes(req.query.period) ? req.query.period : 'today';
    const date = String(req.query.date || '').trim();
    const data = await fetchFinancialAnalytics(period, { date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null });
    res.json({ ok: true, ...data });
  } catch (err) {
    console.error('[admin/analytics/financial]', err);
    res.status(500).json({ error: 'Failed to load financial analytics' });
  }
});

/* ─── Kite token helpers (dashboard) ─────────────────────────── */
router.get('/kite/status', requireAdmin, async (req, res) => {
  try {
    const rows = await query(
      `SELECT \`key\`, \`value\` FROM app_settings WHERE \`key\` IN ('kite_api_key', 'kite_api_secret', 'kite_access_token')`
    );
    const map = {};
    (rows || []).forEach(({ key, value }) => { map[key] = value ?? ''; });
    const apiKey = String(map.kite_api_key || '').trim();
    const apiSecret = String(map.kite_api_secret || '').trim();
    const token = String(map.kite_access_token || '').trim();
    const secretCheck = validateKiteApiSecret(apiSecret);
    const autoCfg = await getKiteAutoLoginSettings();
    res.json({
      callbackUrl: getKiteCallbackUrl(),
      hasApiKey: !!apiKey,
      hasApiSecret: !!apiSecret,
      apiSecretValid: secretCheck.ok,
      apiSecretError: secretCheck.ok ? null : secretCheck.error,
      hasAccessToken: !!token,
      accessToken: token || '',
      apiKeyPreview: apiKey ? `${apiKey.slice(0, 4)}…${apiKey.slice(-3)}` : '',
      tokenPreview: token ? `${token.slice(0, 6)}…${token.slice(-4)}` : '',
      loginUrl: apiKey
        ? `https://kite.zerodha.com/connect/login?api_key=${encodeURIComponent(apiKey)}&v=3`
        : null,
      tickRunning: tickEngine.isTickServiceRunning(),
      tickError: tickEngine.getLastError(),
      autoLogin: getKiteAutoLoginPublicStatus(autoCfg),
      autoRenewRunning: kiteTokenRenewal.isKiteTokenRenewalRunning(),
      autoRenewLastRun: kiteTokenRenewal.getKiteTokenRenewalLastRun(),
      autoRenewLastError: kiteTokenRenewal.getKiteTokenRenewalLastError(),
      autoRenewSkipReason: kiteTokenRenewal.getKiteTokenRenewalSkipReason(),
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load Kite status' });
  }
});

router.get('/kite/auto-login', requireAdmin, async (req, res) => {
  try {
    const cfg = await getKiteAutoLoginSettings();
    res.json({
      ...getKiteAutoLoginPublicStatus(cfg),
      running: kiteTokenRenewal.isKiteTokenRenewalRunning(),
      lastRun: kiteTokenRenewal.getKiteTokenRenewalLastRun(),
      lastError: kiteTokenRenewal.getKiteTokenRenewalLastError(),
      skipReason: kiteTokenRenewal.getKiteTokenRenewalSkipReason(),
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to load auto-login status' });
  }
});

router.patch('/kite/auto-login', requireAdmin, async (req, res) => {
  try {
    const status = await saveKiteAutoLoginSettings(req.body || {});
    res.json({ ok: true, ...status });
  } catch (err) {
    const code = err.status || 500;
    res.status(code).json({ error: err.message || 'Failed to save auto-login settings' });
  }
});

router.post('/kite/auto-login/test', requireAdmin, async (req, res) => {
  try {
    kiteTokenRenewal.setKiteRenewalIo(req.app.get('io'));
    const result = await kiteTokenRenewal.runKiteTokenRenewalNow({ force: true });
    if (!result.ok) {
      return res.status(400).json(result);
    }
    res.json({
      ok: true,
      message: 'Kite access token renewed successfully.',
      accessToken: result.accessToken,
      lastRun: result.lastRun,
      status: result.status,
    });
  } catch (err) {
    console.error('[admin/kite/auto-login/test]', err);
    res.status(err.status || 500).json({ error: err.message || 'Auto-login test failed' });
  }
});

router.post('/kite/access-token', requireAdmin, async (req, res) => {
  try {
    const accessToken = String(req.body?.access_token || req.body?.kite_access_token || '').trim();
    if (!accessToken) {
      return res.status(400).json({ error: 'Access token is required' });
    }
    const rows = await query("SELECT `value` FROM app_settings WHERE `key` = 'kite_api_key' LIMIT 1");
    const apiKey = String(rows?.[0]?.value || '').trim();
    const check = validateKiteCredentialPair(apiKey, accessToken);
    if (!check.ok) return res.status(400).json({ error: check.error });

    await query(
      `INSERT INTO app_settings (\`key\`, \`value\`) VALUES ('kite_access_token', ?)
       ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`)`,
      [accessToken]
    );

    try {
      const io = req.app.get('io');
      if (io && tickEngine.isTickServiceRunning()) {
        await tickEngine.stopTickService();
      }
      if (io) await tickEngine.startTickService(io);
    } catch (e) {
      console.warn('[admin/kite/access-token] tick restart:', e.message);
    }

    res.json({ ok: true, message: 'Access token saved. Tick service restarted.' });
  } catch (err) {
    console.error('[admin/kite/access-token]', err);
    res.status(500).json({ error: err.message || 'Failed to save token' });
  }
});

/* ─── GET /api/admin/analytics/users-by-state ─────────────────── */
router.get('/analytics/users-by-state', requireAdmin, async (req, res) => {
  try {
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const [ranklist, cityRanklist, unknownRows, totalRows, stateGroupRows, cityGroupRows] = await Promise.all([
      getUsersByStateRanklist(query, { limit }),
      getUsersByCityRanklist(query, { limit }),
      query(
        `SELECT COUNT(*) AS cnt FROM users
         WHERE role = 'user'
           AND (
             signup_state IS NULL OR TRIM(signup_state) = ''
             OR signup_city IS NULL OR TRIM(signup_city) = ''
           )`
      ).catch(() => [{ cnt: 0 }]),
      query(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'user'`).catch(() => [{ cnt: 0 }]),
      query(
        `SELECT COUNT(DISTINCT signup_state) AS cnt FROM users
         WHERE role = 'user' AND signup_state IS NOT NULL AND TRIM(signup_state) <> ''`
      ).catch(() => [{ cnt: 0 }]),
      query(
        `SELECT COUNT(*) AS cnt FROM (
           SELECT 1 FROM users
           WHERE role = 'user' AND signup_city IS NOT NULL AND TRIM(signup_city) <> ''
           GROUP BY signup_city, signup_state
         ) grouped`
      ).catch(() => [{ cnt: 0 }]),
    ]);
    const unknownCount = Number(unknownRows?.[0]?.cnt ?? 0);
    const totalUsers = Number(totalRows?.[0]?.cnt ?? 0);
    const totalStateGroups = Number(stateGroupRows?.[0]?.cnt ?? 0);
    const totalCityGroups = Number(cityGroupRows?.[0]?.cnt ?? 0);
    res.json({
      ranklist,
      cityRanklist,
      limit,
      totalStateGroups,
      totalCityGroups,
      unknownCount,
      totalUsers,
    });
  } catch (err) {
    if (err?.code === 'ER_BAD_FIELD_ERROR') {
      return res.json({
        ranklist: [],
        cityRanklist: [],
        limit: 20,
        totalStateGroups: 0,
        totalCityGroups: 0,
        unknownCount: 0,
        totalUsers: 0,
      });
    }
    console.error('[admin/analytics/users-by-state]', err);
    res.status(500).json({ error: 'Failed to load state analytics' });
  }
});

/* ─── GET /api/admin/stats ───────────────────────────────────── */
router.get('/stats', requireAdmin, async (req, res) => {
  try {
    const [
      totals,
      byStatus,
      flaggedRows,
      depositRows,
      withdrawalRows,
      kycRows,
      todayRows,
      openOpt,
      openStock,
      onlinePreview,
      depositedUserRows,
      neverDepositedUserRows,
      demoUserRows,
    ] = await Promise.all([
      query('SELECT COUNT(*) AS total, SUM(main_wallet_balance) AS totalWallet FROM users'),
      query('SELECT status, COUNT(*) AS count FROM users GROUP BY status'),
      query('SELECT COUNT(*) AS cnt FROM users WHERE ip_flagged = 1 AND role = \'user\'').catch(() => [{ cnt: 0 }]),
      query("SELECT COUNT(*) AS cnt FROM deposit_requests WHERE status = 'pending'").catch(() => [{ cnt: 0 }]),
      query("SELECT COUNT(*) AS cnt FROM withdrawal_requests WHERE status = 'pending'").catch(() => [{ cnt: 0 }]),
      query("SELECT COUNT(*) AS cnt FROM kyc_requests WHERE status = 'pending'").catch(() => [{ cnt: 0 }]),
      query("SELECT COUNT(*) AS cnt FROM users WHERE DATE(created_at) = CURDATE()").catch(() => [{ cnt: 0 }]),
      query("SELECT COUNT(*) AS cnt FROM option_positions WHERE status = 'open'").catch(() => [{ cnt: 0 }]),
      query("SELECT COUNT(*) AS cnt FROM stock_positions WHERE status = 'open'").catch(() => [{ cnt: 0 }]),
      (async () => {
        const ids = getOnlineUserIds().slice(0, 12);
        if (!ids.length) return [];
        try {
          const placeholders = ids.map(() => '?').join(',');
          return await query(
            `SELECT id, name, email, phone, role, last_seen_at AS lastSeenAt
             FROM users WHERE id IN (${placeholders}) ORDER BY FIELD(id, ${placeholders})`,
            [...ids, ...ids]
          );
        } catch {
          return [];
        }
      })(),
      query(
        `SELECT COUNT(DISTINCT u.id) AS cnt FROM users u
         INNER JOIN deposit_requests dr ON dr.user_id = u.id AND dr.status = 'completed'
         WHERE u.role = 'user'`
      ).catch(() => [{ cnt: 0 }]),
      query(
        `SELECT COUNT(*) AS cnt FROM users u
         WHERE u.role = 'user'
           AND NOT EXISTS (
             SELECT 1 FROM deposit_requests dr
             WHERE dr.user_id = u.id AND dr.status = 'completed'
           )`
      ).catch(() => [{ cnt: 0 }]),
      query(
        `SELECT COUNT(*) AS cnt FROM users u
         WHERE u.role = 'user' AND COALESCE(u.is_demo, 0) = 1`
      ).catch(() => [{ cnt: 0 }]),
    ]);

    const statusMap = { pending: 0, approved: 0, rejected: 0, suspended: 0 };
    byStatus.forEach(({ status, count }) => { statusMap[status] = Number(count); });

    const onlineUsers = (onlinePreview || []).map((u) => ({
      ...u,
      isOnline: true,
    }));

    res.json({
      totalUsers: Number(totals[0]?.total ?? 0),
      totalWallet: parseFloat(totals[0]?.totalWallet ?? 0),
      pending: statusMap.pending,
      approved: statusMap.approved,
      rejected: statusMap.rejected,
      suspended: statusMap.suspended,
      flagged: Number(flaggedRows?.[0]?.cnt ?? 0),
      onlineUsers: getOnlineCount(),
      onlinePreview: onlineUsers,
      pendingDeposits: Number(depositRows?.[0]?.cnt ?? 0),
      pendingWithdrawals: Number(withdrawalRows?.[0]?.cnt ?? 0),
      pendingKyc: Number(kycRows?.[0]?.cnt ?? 0),
      newUsersToday: Number(todayRows?.[0]?.cnt ?? 0),
      hasDepositedUsers: Number(depositedUserRows?.[0]?.cnt ?? 0),
      neverDepositedUsers: Number(neverDepositedUserRows?.[0]?.cnt ?? 0),
      demoUsers: Number(demoUserRows?.[0]?.cnt ?? 0),
      openPositions:
        Number(openOpt?.[0]?.cnt ?? 0) + Number(openStock?.[0]?.cnt ?? 0),
    });
  } catch (err) {
    console.error('[admin/stats]', err);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

/* ─── GET /api/admin/presence ────────────────────────────────── */
router.get('/presence', requireAdmin, async (req, res) => {
  try {
    const ids = getOnlineUserIds();
    let users = [];
    if (ids.length) {
      const placeholders = ids.map(() => '?').join(',');
      users = await query(
        `SELECT id, name, email, phone, role, status, last_seen_at AS lastSeenAt
         FROM users WHERE id IN (${placeholders})`,
        ids
      );
      users = attachPresenceToUsers(users || []);
    }
    res.json({ onlineCount: ids.length, onlineIds: ids, users });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch presence' });
  }
});

/* ─── Tick Service (Kite WebSocket → LTP → Socket.IO) ──────────── */
/* ─── POST /api/admin/ohlc/sync — snapshot + fill daily OHLC ─── */
router.post('/ohlc/sync', requireAdmin, async (req, res) => {
  try {
    const { syncDailyOhlc } = await import('../lib/ohlcSync.js');
    const includeHistorical = req.body?.includeHistorical !== false;
    const result = await syncDailyOhlc({ includeHistorical, maxHistorical: Number(req.body?.maxHistorical) || 300 });
    res.json(result);
  } catch (err) {
    console.error('[admin/ohlc/sync]', err);
    res.status(500).json({ error: err.message || 'OHLC sync failed' });
  }
});

router.get('/ohlc/status', requireAdmin, async (req, res) => {
  try {
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const rows = await query(
      `SELECT COUNT(*) AS n, MAX(synced_at) AS lastSynced
       FROM instrument_daily_ohlc WHERE trade_date = ?`,
      [today]
    );
    res.json({
      tradeDate: today,
      storedToday: Number(rows?.[0]?.n) || 0,
      lastSynced: rows?.[0]?.lastSynced || null,
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to load OHLC status' });
  }
});

router.get('/tick-service/status', requireAdmin, (req, res) => {
  res.json({
    running: tickEngine.isTickServiceRunning(),
    lastError: tickEngine.getLastError(),
    ltpCount: Object.keys(tickEngine.getAllLtp()).length,
  });
});

router.post('/tick-service/start', requireAdmin, async (req, res) => {
  try {
    const io = req.app.get('io');
    if (!io) return res.status(503).json({ error: 'Socket.IO not available' });
    const result = await tickEngine.startTickService(io);
    if (result.ok) res.json({ ok: true, message: result.message });
    else res.status(400).json({ ok: false, error: result.error });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to start tick service' });
  }
});

router.post('/tick-service/stop', requireAdmin, async (req, res) => {
  try {
    const result = await tickEngine.stopTickService();
    if (result.ok) res.json({ ok: true, message: result.message });
    else res.status(400).json({ ok: false, error: result.error });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to stop tick service' });
  }
});

/* ─── Binance Crypto Tick Service ─────────────────────────────── */
router.get('/crypto-tick-service/status', requireAdmin, (req, res) => {
  res.json({
    running: cryptoTickEngine.isCryptoTickServiceRunning(),
    lastError: cryptoTickEngine.getCryptoLastError(),
    ltpCount: Object.keys(cryptoTickEngine.getAllCryptoLtp()).length,
  });
});

router.post('/crypto-tick-service/start', requireAdmin, async (req, res) => {
  try {
    const io = req.app.get('io');
    if (!io) return res.status(503).json({ error: 'Socket.IO not available' });
    const result = await cryptoTickEngine.startCryptoTickService(io);
    if (result.ok) res.json({ ok: true, message: result.message });
    else res.status(400).json({ ok: false, error: result.error || result.message });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to start Binance streaming' });
  }
});

router.post('/crypto-tick-service/stop', requireAdmin, async (req, res) => {
  try {
    const result = await cryptoTickEngine.stopCryptoTickService();
    if (result.ok) res.json({ ok: true, message: result.message || 'Binance streaming stopped' });
    else res.status(400).json({ ok: false, error: result.error });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to stop Binance streaming' });
  }
});

/* ─── LSE Tick Service (Forex / COMEX / Indices / US Stocks) ─── */
router.get('/lse-tick-service/status', requireAdmin, (req, res) => {
  const stats = lseTickEngine.getLseStreamStats();
  res.json({
    running: lseTickEngine.isLseTickServiceRunning(),
    lastError: lseTickEngine.getLseLastError(),
    ltpCount: Object.keys(lseTickEngine.getAllInternationalLtp()).length,
    instrumentCount: stats.instrumentCount,
    subscribedSymbolCount: stats.subscribedSymbolCount,
    wsSymbolCount: stats.wsSymbolCount,
    wsSymbols: stats.wsSymbols,
    feedStats: stats.feedStats,
    symbolErrors: stats.symbolErrors,
  });
});

router.post('/lse-tick-service/start', requireAdmin, async (req, res) => {
  try {
    const io = req.app.get('io');
    if (!io) return res.status(503).json({ error: 'Socket.IO not available' });
    const result = await lseTickEngine.startLseTickService(io);
    if (result.ok) res.json({ ok: true, message: result.message });
    else res.status(400).json({ ok: false, error: result.error || result.message });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to start LSE streaming' });
  }
});

router.post('/lse-tick-service/stop', requireAdmin, async (req, res) => {
  try {
    const result = await lseTickEngine.stopLseTickService();
    if (result.ok) res.json({ ok: true, message: result.message || 'LSE streaming stopped' });
    else res.status(400).json({ ok: false, error: result.error });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to stop LSE streaming' });
  }
});

/* ─── System service logs (streaming / GTT failures) ─── */
router.get('/system-logs', requireAdmin, (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 100, 250);
  res.json({ logs: getServiceLogs(limit) });
});

router.delete('/system-logs', requireAdmin, (req, res) => {
  clearServiceLogs();
  res.json({ ok: true });
});

/* ─── GTT Service (tick-driven pending GTT / SL-TP execution) ────── */
router.get('/gtt-service/status', requireAdmin, async (req, res) => {
  try {
    const optionRows = await query(
      `SELECT COUNT(*) AS cnt FROM option_gtt_orders WHERE status = 'pending'`
    ).catch(() => [{ cnt: 0 }]);
    const marketRows = await query(
      `SELECT COUNT(*) AS cnt FROM market_gtt_orders WHERE status = 'pending'`
    ).catch(() => [{ cnt: 0 }]);
    const pendingCount =
      (Number(optionRows?.[0]?.cnt) || 0) + (Number(marketRows?.[0]?.cnt) || 0);
    res.json({
      running: gttService.isGttServiceRunning(),
      lastError: gttService.getGttLastError(),
      pendingCount,
      pendingOptionGtt: Number(optionRows?.[0]?.cnt) || 0,
      pendingMarketGtt: Number(marketRows?.[0]?.cnt) || 0,
    });
  } catch (err) {
    res.json({ running: false, lastError: err?.message, pendingCount: 0 });
  }
});

router.post('/gtt-service/start', requireAdmin, async (req, res) => {
  try {
    const result = await gttService.startGttService();
    if (result.ok) res.json({ ok: true, message: result.message });
    else res.status(400).json({ ok: false, error: result.error });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to start GTT service' });
  }
});

router.post('/gtt-service/stop', requireAdmin, async (req, res) => {
  try {
    const result = await gttService.stopGttService();
    if (result.ok) res.json({ ok: true, message: result.message });
    else res.status(400).json({ ok: false, error: result.error });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to stop GTT service' });
  }
});

/* ─── Portfolio Monitor (squares off when loss exceeds limit) ─── */
router.get('/portfolio-monitor/status', requireAdmin, async (req, res) => {
  try {
    res.json({
      running: portfolioMonitor.isPortfolioMonitorRunning(),
      lastError: portfolioMonitor.getPortfolioMonitorLastError(),
    });
  } catch (err) {
    res.json({ running: false, lastError: err?.message });
  }
});

router.post('/portfolio-monitor/start', requireAdmin, async (req, res) => {
  try {
    const result = await portfolioMonitor.startPortfolioMonitorService();
    if (result.ok) res.json({ ok: true, message: result.message });
    else res.status(400).json({ ok: false, error: result.error });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to start portfolio monitor' });
  }
});

router.post('/portfolio-monitor/stop', requireAdmin, async (req, res) => {
  try {
    const result = await portfolioMonitor.stopPortfolioMonitorService();
    if (result.ok) res.json({ ok: true, message: result.message });
    else res.status(400).json({ ok: false, error: result.error });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to stop portfolio monitor' });
  }
});

/* ─── Carry Forward Monitor (MIS → NRML at cutoff time) ─── */
router.get('/carry-forward-monitor/status', requireAdmin, async (req, res) => {
  try {
    const cf = await import('../lib/carryForward.js');
    const cfg = await cf.getCarryForwardSettings();
    res.json({
      running: carryForwardMonitor.isCarryForwardMonitorRunning(),
      lastError: carryForwardMonitor.getCarryForwardMonitorLastError(),
      lastRun: carryForwardMonitor.getCarryForwardMonitorLastRun(),
      skipReason: carryForwardMonitor.getCarryForwardMonitorSkipReason(),
      checkTime: cfg.checkTime,
      lastRunDate: cfg.lastRunDate,
      settlementDate: cf.getCarryForwardSettlementDate(cfg.checkTime),
      istNow: cf.getIstNowParts(),
    });
  } catch (err) {
    res.json({ running: false, lastError: err?.message });
  }
});

router.post('/carry-forward-monitor/start', requireAdmin, async (req, res) => {
  try {
    const result = await carryForwardMonitor.startCarryForwardMonitorService();
    if (result.ok) res.json({ ok: true, message: result.message });
    else res.status(400).json({ ok: false, error: result.error });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to start carry forward monitor' });
  }
});

router.post('/carry-forward-monitor/stop', requireAdmin, async (req, res) => {
  try {
    const result = await carryForwardMonitor.stopCarryForwardMonitorService();
    if (result.ok) res.json({ ok: true, message: result.message });
    else res.status(400).json({ ok: false, error: result.error });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to stop carry forward monitor' });
  }
});

router.post('/carry-forward-monitor/run-now', requireAdmin, async (req, res) => {
  try {
    const force = req.body?.force === true;
    const result = await carryForwardMonitor.runCarryForwardCheckNow({ force });
    if (result.ok) res.json(result);
    else res.status(400).json(result);
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to run carry forward check' });
  }
});

/* ─── Instrument maintain monitor (nightly expiry/strike/futures) ─── */
router.get('/instrument-maintain-monitor/status', requireAdmin, async (req, res) => {
  try {
    const { getInstrumentMaintainSettings, getIstNowParts } = await import('../lib/optionInstrumentMaintain.js');
    const cfg = await getInstrumentMaintainSettings();
    res.json({
      running: instrumentMaintainMonitor.isInstrumentMaintainMonitorRunning(),
      lastError: instrumentMaintainMonitor.getInstrumentMaintainMonitorLastError(),
      lastRun: instrumentMaintainMonitor.getInstrumentMaintainMonitorLastRun(),
      skipReason: instrumentMaintainMonitor.getInstrumentMaintainMonitorSkipReason(),
      checkTime: cfg.checkTime,
      lastRunDate: cfg.lastRunDate,
      istNow: getIstNowParts(),
    });
  } catch (err) {
    res.json({ running: false, lastError: err?.message });
  }
});

router.post('/instrument-maintain-monitor/start', requireAdmin, async (req, res) => {
  try {
    const result = await instrumentMaintainMonitor.startInstrumentMaintainMonitorService();
    if (result.ok) res.json({ ok: true, message: result.message });
    else res.status(400).json({ ok: false, error: result.error });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to start instrument maintain monitor' });
  }
});

router.post('/instrument-maintain-monitor/stop', requireAdmin, async (req, res) => {
  try {
    const result = await instrumentMaintainMonitor.stopInstrumentMaintainMonitorService();
    if (result.ok) res.json({ ok: true, message: result.message });
    else res.status(400).json({ ok: false, error: result.error });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to stop instrument maintain monitor' });
  }
});

router.post('/instrument-maintain-monitor/run-now', requireAdmin, async (req, res) => {
  try {
    const force = req.body?.force !== false;
    const result = await instrumentMaintainMonitor.runInstrumentMaintainCheckNow({ force });
    if (result.ok) res.json(result);
    else res.status(400).json(result);
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to run instrument maintain' });
  }
});

/* ─── Group trading analysis (manual, no auto-flag) ─────────── */
router.get('/group-trading/users', requireAdmin, async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const params = [];
    let where = "role = 'user' AND status IN ('approved', 'pending', 'rejected')";
    if (q) {
      where += ' AND (name LIKE ? OR email LIKE ? OR client_id LIKE ? OR CAST(id AS CHAR) = ?)';
      const like = `%${q}%`;
      params.push(like, like, like, q);
    }
    const rows = await query(
      `SELECT id AS userId, name AS userName, email AS userEmail, client_id AS clientId, status
       FROM users
       WHERE ${where}
       ORDER BY name ASC
       LIMIT 100`,
      params
    );
    res.json({ users: rows || [] });
  } catch (err) {
    console.error('[admin/group-trading/users]', err);
    res.status(500).json({ error: err.message || 'Failed to search users' });
  }
});

router.post('/group-trading/analyze', requireAdmin, async (req, res) => {
  try {
    const from = req.body?.from;
    const to = req.body?.to;
    const userIds = Array.isArray(req.body?.userIds) ? req.body.userIds : null;
    const timeWindowSec = req.body?.timeWindowSec != null ? Number(req.body.timeWindowSec) : undefined;
    const result = await analyzeGroupTrading({ from, to, userIds, timeWindowSec });
    res.json(result);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error('[admin/group-trading/analyze]', err);
    res.status(500).json({ error: err.message || 'Analysis failed' });
  }
});

/* ─── GET /api/admin/settings ────────────────────────────────── */
router.get('/settings/destructive-password/status', requireSuperAdmin, async (req, res) => {
  try {
    res.json(await getDestructivePasswordStatus());
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') {
      return res.status(503).json({ error: 'Run migration 097 to configure destructive-action security' });
    }
    res.status(500).json({ error: 'Failed to load destructive-action password status' });
  }
});

router.post('/settings/destructive-password', requireSuperAdmin, async (req, res) => {
  try {
    const newPassword = String(req.body?.newPassword || '');
    if (newPassword.length < 8 || newPassword.length > 128) {
      return res.status(400).json({ error: 'Destructive-action password must be 8 to 128 characters' });
    }

    const adminRows = await query(
      'SELECT password_hash AS passwordHash FROM users WHERE id = ? LIMIT 1',
      [req.admin.userId]
    );
    if (!adminRows[0]) return res.status(404).json({ error: 'Super admin account not found' });
    if (await bcrypt.compare(newPassword, adminRows[0].passwordHash)) {
      return res.status(400).json({ error: 'This password must be different from your login password' });
    }

    const status = await getDestructivePasswordStatus();
    if (status.configured) {
      await verifyDestructivePassword(req.body?.currentDestructivePassword, req.admin.userId);
    } else {
      const loginValid = typeof req.body?.loginPassword === 'string'
        && await bcrypt.compare(req.body.loginPassword, adminRows[0].passwordHash);
      if (!loginValid) return res.status(401).json({ error: 'Login password is incorrect' });
    }

    await setDestructivePassword(newPassword, req.admin.userId);
    res.json({
      configured: true,
      message: status.configured
        ? 'Destructive-action password changed'
        : 'Destructive-action password configured',
    });
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') {
      return res.status(503).json({ error: 'Run migration 097 to configure destructive-action security' });
    }
    res.status(err?.status || 500).json({ error: err?.message || 'Failed to save destructive-action password' });
  }
});

router.get('/settings', requireAdmin, async (req, res) => {
  try {
    const rows = await query('SELECT `key`, `value` FROM app_settings');
    const settings = {};
    rows.forEach(({ key, value }) => { settings[key] = value ?? ''; });
    // Never send raw password / TOTP seed to the browser — only flags
    if (settings.kite_password) {
      settings.kite_password_set = '1';
      settings.kite_password = '';
    } else {
      settings.kite_password_set = '0';
    }
    if (settings.kite_totp_secret) {
      settings.kite_totp_secret_set = '1';
      settings.kite_totp_secret = '';
    } else {
      settings.kite_totp_secret_set = '0';
    }
    res.json({ settings });
  } catch (err) {
    console.error('Admin GET /settings error:', err.code || err.message, err);
    if (err.code === 'ER_NO_SUCH_TABLE') {
      return res.status(503).json({
        error: 'Settings table missing. Run migration: mysql -u root options_trading < backend/migrations/004_app_settings.sql',
      });
    }
    res.status(500).json({ error: err.message || 'Failed to fetch settings' });
  }
});

/* ─── PATCH /api/admin/settings ─────────────────────────────── */
router.patch('/settings', requireAdmin, async (req, res) => {
  try {
    const body = req.body || {};
    const kiteKeysTouched = ['kite_api_key', 'kite_access_token'].some((k) => body[k] !== undefined);
    const binanceKeysTouched = Object.keys(body).some((k) => k.startsWith('binance_'));
    const lseKeysTouched = Object.keys(body).some((k) => k.startsWith('lse_'));
    if (body.kite_api_secret !== undefined) {
      const secretCheck = validateKiteApiSecret(body.kite_api_secret);
      if (!secretCheck.ok) {
        return res.status(400).json({ error: secretCheck.error });
      }
    }
    if (kiteKeysTouched) {
      const existingRows = await query(
        `SELECT \`key\`, \`value\` FROM app_settings WHERE \`key\` IN ('kite_api_key', 'kite_access_token')`
      );
      const existing = {};
      (existingRows || []).forEach(({ key, value }) => { existing[key] = value ?? ''; });
      const nextApiKey = body.kite_api_key !== undefined ? String(body.kite_api_key).trim() : String(existing.kite_api_key || '').trim();
      const nextAccessToken = body.kite_access_token !== undefined
        ? String(body.kite_access_token).trim()
        : String(existing.kite_access_token || '').trim();
      if (nextAccessToken) {
        const check = validateKiteCredentialPair(nextApiKey, nextAccessToken);
        if (!check.ok) {
          return res.status(400).json({ error: check.error });
        }
      }
    }
    // Equity session must be same-day with end after start (24h HH:mm). "03:30" instead of "15:30" collapses charts to 1 candle.
    if (body.market_start_1 !== undefined || body.market_end_1 !== undefined) {
      const existingMarket = await query(
        `SELECT \`key\`, \`value\` FROM app_settings WHERE \`key\` IN ('market_start_1', 'market_end_1')`
      );
      const marketMap = {};
      (existingMarket || []).forEach(({ key, value }) => { marketMap[key] = value ?? ''; });
      const start = String(body.market_start_1 !== undefined ? body.market_start_1 : marketMap.market_start_1 || '09:30').trim();
      const end = String(body.market_end_1 !== undefined ? body.market_end_1 : marketMap.market_end_1 || '15:30').trim();
      const toMin = (t) => {
        const [h, m] = String(t).split(':').map(Number);
        return (h || 0) * 60 + (m || 0);
      };
      if (toMin(end) <= toMin(start)) {
        return res.status(400).json({
          error: `Equity market end (${end}) must be after start (${start}). Use 24-hour time, e.g. 15:30 not 03:30.`,
        });
      }
    }
    for (const key of SETTINGS_KEYS) {
      if (body[key] === undefined) continue;
      let value = body[key];
      if (
        key === 'weekend_holiday' || key === 'binance_enabled'
        || key === 'forex_enabled' || key === 'comex_enabled' || key === 'indices_enabled' || key === 'us_stocks_enabled'
        || key === 'lse_enabled'
        || key === 'referral_transfer_requires_approval'
        || key === 'firebase_enabled'
        || key === 'push_debug_enabled'
        || key === 'admin_push_chat_enabled'
        || key === 'admin_push_deposit_enabled'
        || key === 'admin_push_withdrawal_enabled'
        || key === 'withdraw_timing_enabled'
        || key === 'kite_auto_renew_enabled'
        || key === 'equity_trading_halted' || key === 'mcx_trading_halted' || key === 'crypto_trading_halted'
        || key === 'forex_trading_halted' || key === 'comex_trading_halted'
        || key === 'indices_trading_halted' || key === 'us_stocks_trading_halted'
        || key === 'forex_weekend_holiday' || key === 'us_stocks_weekend_holiday'
        || key.startsWith('position_netting_')
        || key === 'otp_enabled'
        || key === 'otp_signup_enabled'
        || key === 'otp_login_enabled'
        || key === 'otp_withdraw_enabled'
        || key === 'otp_forgot_password_enabled'
        || key === 'disable_new_registration'
        || key === 'disable_all_logins'
      ) {
        value = value ? '1' : '0';
      }
      if (
        key === 'today_holiday'
        || key === 'equity_today_holiday'
        || key === 'mcx_today_holiday'
        || key === 'forex_today_holiday'
        || key === 'comex_today_holiday'
        || key === 'indices_today_holiday'
        || key === 'us_stocks_today_holiday'
      ) {
        value = value ? '1' : '0';
        const dateKey = key === 'today_holiday' ? 'today_holiday_date' : `${key}_date`;
        await query(
          'INSERT INTO app_settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)',
          [key, value]
        );
        if (value === '1') {
          const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
          await query(
            'INSERT INTO app_settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)',
            [dateKey, today]
          );
        } else {
          await query(
            'INSERT INTO app_settings (`key`, `value`) VALUES (?, NULL) ON DUPLICATE KEY UPDATE `value` = NULL',
            [dateKey]
          );
        }
        continue;
      }
      if (key === 'app_type') {
        const mode = String(value).toLowerCase();
        if (mode !== 'normal' && mode !== 'paper') continue;
        value = mode;
      }
      if (key === 'trading_price_mode') {
        const mode = String(value).toLowerCase().trim();
        value = mode === 'ltp' ? 'ltp' : 'bid_ask';
      }
      if (key === 'signup_requires_admin_approval') {
        const v = String(value ?? '').trim();
        value = v === '1' || v === '0' ? v : '';
      }
      if (key === 'policy_profit_exit_hold_minutes' || key === 'policy_profit_sl_tp_hold_minutes') {
        value = Math.max(0, Math.floor(Number(value) || 0));
      }
      if (key === 'min_deposit_amount' || key === 'min_withdraw_amount' || key === 'min_free_margin_to_trade') {
        value = Math.max(0, Number(value) || 0);
      }
      if (key === 'broker_qr_resolution_mode') {
        const mode = String(value || '').trim().toLowerCase();
        value = mode === 'admin_only' ? 'admin_only' : 'broker_preferred';
      }
      if (key === 'bonus_wallet_usage_percent') {
        value = Math.min(100, Math.max(0, Number(value) || 0));
      }
      if (key === 'option_sell_intraday_margin' || key === 'option_sell_carry_margin') {
        value = Math.max(0, Math.round((Number(value) || 0) * 100) / 100);
      }
      if (
        key === 'kite_api_key' || key === 'kite_api_secret' || key === 'kite_access_token'
        || key === 'kite_user_id' || key === 'kite_password' || key === 'kite_totp_secret'
        || key === 'kite_auto_renew_check_time'
      ) {
        value = String(value).trim();
      }
      // Don't wipe stored password/TOTP when settings form sends empty placeholders
      if ((key === 'kite_password' || key === 'kite_totp_secret') && !value) continue;
      await query(
        'INSERT INTO app_settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)',
        [key, String(value)]
      );
      if (key.startsWith('lse_')) {
        try {
          const { invalidateLseSettingsCache } = await import('../lib/lseSettings.js');
          invalidateLseSettingsCache();
        } catch (_) {}
      }
      if (key === 'app_type') {
        try {
          const { invalidateAppTypeCache } = await import('../lib/paperTrading.js');
          invalidateAppTypeCache();
        } catch (_) {}
      }
      if (key.startsWith('otp_') || key.startsWith('sms_') || key === 'signup_requires_admin_approval') {
        try {
          const { invalidateOtpConfigCache } = await import('../lib/otpConfig.js');
          invalidateOtpConfigCache();
        } catch (_) {}
      }
      if (key === 'bonus_wallet_usage_percent') {
        invalidateBonusWalletCache();
      }
      if (key === 'trading_price_mode') {
        try {
          const { invalidateTradingPriceModeCache, refreshTradingPriceMode } = await import('../lib/tradingPriceMode.js');
          invalidateTradingPriceModeCache();
          await refreshTradingPriceMode();
        } catch {
          /* ignore */
        }
      }
      if (key === 'app_name') {
        try {
          const { syncLandingBrandName } = await import('../lib/landingContent.js');
          await syncLandingBrandName(value);
        } catch (err) {
          console.warn('[admin] syncLandingBrandName failed:', err?.message || err);
        }
      }
    }
    try {
      const { invalidateMarginRiskCache } = await import('../lib/marginRisk.js');
      invalidateMarginRiskCache();
    } catch (_) {}
    try {
      const { invalidateMinFreeMarginCache } = await import('../lib/leverage.js');
      invalidateMinFreeMarginCache();
    } catch (_) {}
    try {
      const { invalidateMarketStatusCache } = await import('../lib/marketStatus.js');
      invalidateMarketStatusCache();
    } catch (_) {}
    try {
      const { invalidateCarryForwardSettingsCache } = await import('../lib/carryForward.js');
      invalidateCarryForwardSettingsCache();
    } catch (_) {}
    try {
      const { invalidateInstrumentMaintainSettingsCache } = await import('../lib/optionInstrumentMaintain.js');
      invalidateInstrumentMaintainSettingsCache();
    } catch (_) {}
    try {
      const { clearOptionSellFixedMarginCache } = await import('../lib/optionShortMargin.js');
      clearOptionSellFixedMarginCache();
    } catch (_) {}
    try {
      const { invalidateTradingPolicyCache } = await import('../lib/tradingPolicy.js');
      invalidateTradingPolicyCache();
    } catch (_) {}
    try {
      const { invalidatePositionNettingCache } = await import('../lib/positionNetting.js');
      invalidatePositionNettingCache();
    } catch (_) {}
    try {
      const { invalidateBrokerageCache } = await import('../lib/brokerage.js');
      invalidateBrokerageCache();
    } catch (_) {}
    invalidateSessionLimitCache();
    if (
      body.option_spread_percent !== undefined
      || body.option_spread_cap_rs !== undefined
      || body.mcx_option_spread_percent !== undefined
      || body.mcx_option_spread_cap_rs !== undefined
    ) {
      try {
        const { refreshOptionSpreadDefaults } = await import('../lib/optionSpread.js');
        await refreshOptionSpreadDefaults();
      } catch (_) {}
    }
    if (Object.keys(body).some((k) => k.startsWith('leverage_'))) {
      try {
        const { invalidateLeverageCache } = await import('../lib/leverage.js');
        invalidateLeverageCache();
      } catch (_) {}
    }
    if (kiteKeysTouched) {
      try {
        await tickEngine.stopTickService();
        const io = req.app.get('io');
        if (io) {
          const restart = await tickEngine.startTickService(io);
          console.log('[tickEngine] Restarted after Kite credential update:', restart?.message || 'ok');
        }
      } catch (err) {
        console.error('[tickEngine] Restart after Kite credential update failed:', err?.message || err);
      }
    }
    if (binanceKeysTouched) {
      try {
        const io = req.app.get('io');
        if (io && cryptoTickEngine.isCryptoTickServiceRunning()) {
          const restart = await cryptoTickEngine.restartCryptoTickService(io);
          console.log('[cryptoTickEngine] Restarted after Binance settings update:', restart?.message || 'ok');
        }
      } catch (err) {
        console.error('[cryptoTickEngine] Restart after Binance settings update failed:', err?.message || err);
      }
    }
    if (lseKeysTouched) {
      try {
        const io = req.app.get('io');
        if (io && lseTickEngine.isLseTickServiceRunning()) {
          const restart = await lseTickEngine.restartLseTickService(io);
          console.log('[lseTickEngine] Restarted after LSE settings update:', restart?.message || 'ok');
        }
      } catch (err) {
        console.error('[lseTickEngine] Restart after LSE settings update failed:', err?.message || err);
      }
    }
    const rows = await query('SELECT `key`, `value` FROM app_settings');
    const settings = {};
    rows.forEach(({ key, value }) => { settings[key] = value ?? ''; });
    res.json({ settings });
  } catch (err) {
    console.error('Admin PATCH /settings error:', err);
    res.status(500).json({ error: 'Failed to update settings' });
  }
});

/* ─── POST /api/admin/settings/change-password ───────────────── */
router.post('/settings/change-password', requireAdmin, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters' });
    }
    const rows = await query('SELECT id, password_hash FROM users WHERE id = ?', [req.admin.userId]);
    if (!rows[0]) return res.status(404).json({ error: 'Admin user not found' });
    const match = await bcrypt.compare(currentPassword, rows[0].password_hash);
    if (!match) return res.status(401).json({ error: 'Current password is incorrect' });
    const hash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    await query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, req.admin.userId]);
    res.json({ message: 'Password updated successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to change password' });
  }
});

/* ─── GET /api/admin/trading-taxes ───────────────────────────── */
router.get('/trading-taxes', requireAdmin, async (req, res) => {
  try {
    const taxes = await listTradingTaxes();
    res.json({ taxes });
  } catch (err) {
    console.error('Admin GET /trading-taxes error:', err);
    if (err.code === 'ER_NO_SUCH_TABLE') {
      return res.status(503).json({
        error: 'Trading taxes table missing. Run migration 034.',
        taxes: [],
      });
    }
    res.status(500).json({ error: err.message || 'Failed to fetch taxes' });
  }
});

/* ─── PUT /api/admin/trading-taxes ───────────────────────────── */
router.put('/trading-taxes', requireAdmin, async (req, res) => {
  try {
    const taxes = await replaceTradingTaxes(req.body?.taxes);
    res.json({ taxes });
  } catch (err) {
    console.error('Admin PUT /trading-taxes error:', err);
    res.status(500).json({ error: err.message || 'Failed to save taxes' });
  }
});

/* ─── GET /api/admin/settings/market-status ─────────────────── */
router.get('/settings/market-status', requireAdmin, async (req, res) => {
  try {
    const { getMarketStatus } = await import('../lib/marketStatus.js');
    const status = await getMarketStatus();
    res.json(status);
  } catch (err) {
    console.error('Market status error:', err);
    res.status(500).json({ error: 'Failed to get market status' });
  }
});

/* ─── POST /api/admin/upload/logo ────────────────────────────── */
/* Optional ?variant=dark writes app_logo_dark_url; default is light (app_logo_url). */
router.post('/upload/logo', requireAdmin, (req, res) => {
  logoUpload.single('file')(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message });
    if (!req.file) return res.status(400).json({ error: 'No file provided' });
    const path = `/uploads/logos/${req.file.filename}`;
    const variant = String(req.query.variant || req.body?.variant || 'light').toLowerCase();
    const key = variant === 'dark' ? 'app_logo_dark_url' : 'app_logo_url';
    await query(
      'INSERT INTO app_settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)',
      [key, path]
    );
    res.json({ url: path, key });
  });
});

/* ─── POST /api/admin/upload/qr ─────────────────────────────── */
router.post('/upload/qr', requireAdmin, (req, res) => {
  qrUpload.single('file')(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message });
    if (!req.file) return res.status(400).json({ error: 'No file provided' });
    const path = `/uploads/qr/${req.file.filename}`;
    await query('UPDATE app_settings SET `value` = ? WHERE `key` = ?', [path, 'payment_qr_url']);
    res.json({ url: path });
  });
});

/* POST /api/admin/upload/homepage-banner — dashboard carousel images */
router.post('/upload/homepage-banner', requireBannerAdmin, (req, res) => {
  homepageBannerUpload.single('file')(req, res, (err) => {
    if (err) {
      const tooLarge = err.code === 'LIMIT_FILE_SIZE';
      return res.status(400).json({ error: tooLarge ? 'Image too large (max 8 MB)' : err.message || 'Upload failed' });
    }
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    const url = `/uploads/homepage_banners/${req.file.filename}`;
    res.json({ ok: true, url });
  });
});

/* ─── FD Plans ───────────────────────────────────────────────── */

/* GET /api/admin/fd-plans */
router.get('/fd-plans', requireAdmin, async (req, res) => {
  try {
    const rows = await query(
      `SELECT id, name, min_investment AS minInvestment, max_investment AS maxInvestment,
       return_percentage AS returnPercentage, return_amount AS returnAmount, return_frequency AS returnFrequency,
       image_url AS imageUrl,
       display_order AS displayOrder, is_active AS isActive,
       created_at AS createdAt, updated_at AS updatedAt
       FROM fd_plans
       ORDER BY display_order ASC, id ASC`
    );
    const plans = (rows || []).map((r) => {
      const minInv = Number(r.minInvestment) || 0;
      const pct = Number(r.returnPercentage);
      const amt = minInv > 0 ? minInv * (pct / 100) : 0;
      return {
        ...r,
        minInvestment: minInv,
        maxInvestment: Number(r.maxInvestment),
        returnPercentage: pct,
        returnAmount: amt,
      };
    });
    res.json({ plans });
  } catch (err) {
    console.error('[admin/fd-plans]', err);
    res.status(500).json({ error: err.message || 'Failed to fetch algo bots' });
  }
});

/* POST /api/admin/fd-plans */
router.post('/fd-plans', requireAdmin, async (req, res) => {
  try {
    const { name, minInvestment, maxInvestment, returnPercentage, returnFrequency } = req.body || {};
    const nameVal = String(name || '').trim();
    const minVal = Number(minInvestment);
    const maxVal = Number(maxInvestment);
    const pctVal = Number(returnPercentage);
    const freq = String(returnFrequency || 'monthly').toLowerCase();
    if (!nameVal) return res.status(400).json({ error: 'Name is required' });
    if (!Number.isFinite(minVal) || minVal < 0) return res.status(400).json({ error: 'Invalid minimum investment' });
    if (!Number.isFinite(maxVal) || maxVal < minVal) return res.status(400).json({ error: 'Invalid maximum investment' });
    if (!Number.isFinite(pctVal) || pctVal < 0) return res.status(400).json({ error: 'Enter valid return %' });
    if (!['daily', 'weekly', 'monthly', 'yearly'].includes(freq)) {
      return res.status(400).json({ error: 'Return frequency must be daily, weekly, monthly, or yearly' });
    }
    const derivedAmt = minVal * (pctVal / 100);
    const maxOrderRows = await query('SELECT COALESCE(MAX(display_order), 0) + 1 AS next_order FROM fd_plans');
    const displayOrder = Number(maxOrderRows?.[0]?.next_order) || 1;
    await query(
      `INSERT INTO fd_plans (name, min_investment, max_investment, return_percentage, return_amount, return_frequency, display_order)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [nameVal, minVal, maxVal, pctVal, derivedAmt, freq, displayOrder]
    );
    const insertedRows = await query(
      `SELECT id, name, min_investment AS minInvestment, max_investment AS maxInvestment,
       return_percentage AS returnPercentage, return_amount AS returnAmount, return_frequency AS returnFrequency,
       image_url AS imageUrl,
       display_order AS displayOrder, is_active AS isActive FROM fd_plans ORDER BY id DESC LIMIT 1`
    );
    const inserted = insertedRows?.[0];
    if (inserted) {
      inserted.minInvestment = minVal;
      inserted.maxInvestment = maxVal;
      inserted.returnPercentage = pctVal;
      inserted.returnAmount = derivedAmt;
    }
    res.status(201).json({ plan: inserted });
  } catch (err) {
    console.error('[admin/fd-plans POST]', err);
    res.status(500).json({ error: err.message || 'Failed to create algo bot' });
  }
});

/* PATCH /api/admin/fd-plans/reorder - body: { order: [id1, id2, ...] } - MUST be before /:id */
router.patch('/fd-plans/reorder', requireAdmin, async (req, res) => {
  try {
    const { order } = req.body || {};
    if (!Array.isArray(order) || order.length === 0) {
      return res.status(400).json({ error: 'order must be a non-empty array of plan ids' });
    }
    for (let i = 0; i < order.length; i++) {
      await query('UPDATE fd_plans SET display_order = ? WHERE id = ?', [i, order[i]]);
    }
    const rows = await query(
      `SELECT id, name, min_investment AS minInvestment, max_investment AS maxInvestment,
       return_percentage AS returnPercentage, return_amount AS returnAmount, return_frequency AS returnFrequency,
       image_url AS imageUrl,
       display_order AS displayOrder, is_active AS isActive
       FROM fd_plans ORDER BY display_order ASC, id ASC`
    );
    res.json({ plans: (rows || []).map((r) => ({ ...r, returnAmount: Number(r.minInvestment || 0) * (Number(r.returnPercentage || 0) / 100) })) });
  } catch (err) {
    console.error('[admin/fd-plans reorder]', err);
    res.status(500).json({ error: err.message || 'Failed to reorder algo bots' });
  }
});

/* PATCH /api/admin/fd-plans/:id */
router.patch('/fd-plans/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { name, minInvestment, maxInvestment, returnPercentage, returnAmount, returnFrequency, isActive } = req.body || {};
    const updates = [];
    const params = [];
    if (name !== undefined) {
      const v = String(name).trim();
      if (!v) return res.status(400).json({ error: 'Name cannot be empty' });
      updates.push('name = ?');
      params.push(v);
    }
    if (minInvestment !== undefined) {
      const v = Number(minInvestment);
      if (!Number.isFinite(v) || v < 0) return res.status(400).json({ error: 'Invalid minimum investment' });
      updates.push('min_investment = ?');
      params.push(v);
    }
    if (maxInvestment !== undefined) {
      const v = Number(maxInvestment);
      if (!Number.isFinite(v) || v < 0) return res.status(400).json({ error: 'Invalid maximum investment' });
      updates.push('max_investment = ?');
      params.push(v);
    }
    if (returnPercentage !== undefined) {
      const pctVal = Number(returnPercentage);
      if (!Number.isFinite(pctVal) || pctVal < 0) return res.status(400).json({ error: 'Invalid return %' });
      const [existing] = await query('SELECT min_investment FROM fd_plans WHERE id = ?', [id]);
      const minInv = minInvestment !== undefined ? Number(minInvestment) : Number(existing?.[0]?.min_investment || 0);
      const derivedAmt = minInv * (pctVal / 100);
      updates.push('return_percentage = ?, return_amount = ?');
      params.push(pctVal, derivedAmt);
    }
    if (returnFrequency !== undefined) {
      const v = String(returnFrequency).toLowerCase();
      if (!['daily', 'weekly', 'monthly', 'yearly'].includes(v)) {
        return res.status(400).json({ error: 'Return frequency must be daily, weekly, monthly, or yearly' });
      }
      updates.push('return_frequency = ?');
      params.push(v);
    }
    if (isActive !== undefined) {
      updates.push('is_active = ?');
      params.push(isActive ? 1 : 0);
    }
    if (updates.length === 0) return res.status(400).json({ error: 'No fields to update' });
    params.push(id);
    await query(`UPDATE fd_plans SET ${updates.join(', ')} WHERE id = ?`, params);
    const rows = await query(
      `SELECT id, name, min_investment AS minInvestment, max_investment AS maxInvestment,
       return_percentage AS returnPercentage, return_amount AS returnAmount, return_frequency AS returnFrequency,
       image_url AS imageUrl,
       display_order AS displayOrder, is_active AS isActive FROM fd_plans WHERE id = ?`,
      [id]
    );
    const plan = rows?.[0];
    if (!plan) return res.status(404).json({ error: 'Algo bot not found' });
    plan.minInvestment = Number(plan.minInvestment);
    plan.maxInvestment = Number(plan.maxInvestment);
    plan.returnPercentage = Number(plan.returnPercentage);
    plan.returnAmount = plan.minInvestment * (plan.returnPercentage / 100);
    res.json({ plan });
  } catch (err) {
    console.error('[admin/fd-plans PATCH]', err);
    res.status(500).json({ error: err.message || 'Failed to update algo bot' });
  }
});

/* POST /api/admin/fd-plans/:id/image - upload plan image */
router.post('/fd-plans/:id/image', requireAdmin, (req, res) => {
  fdPlanUpload.single('image')(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message });
    if (!req.file) return res.status(400).json({ error: 'No image file provided' });
    const id = Number(req.params.id);
    const imageUrl = `/uploads/fd_plans/${req.file.filename}`;
    await query('UPDATE fd_plans SET image_url = ? WHERE id = ?', [imageUrl, id]);
    const rows = await query(
      `SELECT id, name, min_investment AS minInvestment, max_investment AS maxInvestment,
       return_percentage AS returnPercentage, return_amount AS returnAmount, return_frequency AS returnFrequency,
       image_url AS imageUrl, display_order AS displayOrder, is_active AS isActive
       FROM fd_plans WHERE id = ?`,
      [id]
    );
    const plan = rows?.[0];
    if (plan) {
      plan.returnAmount = Number(plan.minInvestment || 0) * (Number(plan.returnPercentage || 0) / 100);
    }
    res.json({ plan: plan || null });
  });
});

/* DELETE /api/admin/fd-plans/:id */
router.delete('/fd-plans/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [result] = await query('DELETE FROM fd_plans WHERE id = ?', [id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Algo bot not found' });
    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/fd-plans DELETE]', err);
    res.status(500).json({ error: err.message || 'Failed to delete algo bot' });
  }
});

/* ─── Landing page CMS ───────────────────────────────────────── */

router.get('/landing-content', requireAdmin, async (req, res) => {
  try {
    const { getLandingContent } = await import('../lib/landingContent.js');
    const rows = await query("SELECT `value` FROM app_settings WHERE `key` = 'app_name' LIMIT 1");
    const appName = rows?.[0]?.value || APP_NAME;
    const content = await getLandingContent(appName);
    res.json({ content });
  } catch (err) {
    console.error('[admin/landing-content GET]', err);
    res.status(500).json({ error: err.message || 'Failed to load landing content' });
  }
});

router.patch('/landing-content', requireAdmin, async (req, res) => {
  try {
    const { saveLandingContent } = await import('../lib/landingContent.js');
    const content = await saveLandingContent(req.body?.content || req.body || {});
    res.json({ ok: true, content });
  } catch (err) {
    console.error('[admin/landing-content PATCH]', err);
    res.status(500).json({ error: err.message || 'Failed to save landing content' });
  }
});

router.post('/upload/landing/:slot', requireAdmin, (req, res) => {
  landingUpload.single('file')(req, res, async (err) => {
    if (err) {
      const tooLarge = err.code === 'LIMIT_FILE_SIZE' || /file too large/i.test(err.message || '');
      const message = tooLarge
        ? `Image too large. Max size is ${Math.round(LANDING_UPLOAD_MAX_BYTES / (1024 * 1024))} MB — compress or resize, then try again.`
        : err.message || 'Upload failed';
      return res.status(400).json({ error: message });
    }
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    try {
      const { setLandingImageSlot } = await import('../lib/landingContent.js');
      const url = `/uploads/landing/${req.file.filename}`;
      const content = await setLandingImageSlot(req.params.slot, url);
      res.json({ ok: true, url, content });
    } catch (e) {
      console.error('[admin/upload/landing]', e);
      res.status(e.status || 500).json({ error: e.message || 'Upload failed' });
    }
  });
});

/* ─── Homepage banners (dashboard carousel) ─────────────────── */

function mapHomepageBannerRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title || '',
    subtitle: row.subtitle || '',
    imageUrl: row.imageUrl ?? row.image_url ?? '',
    buttonText: row.buttonText ?? row.button_text ?? '',
    linkUrl: row.linkUrl ?? row.link_url ?? '',
    sortOrder: row.sortOrder ?? row.sort_order ?? 0,
    isActive: row.isActive ?? row.is_active ?? 1,
    createdAt: row.createdAt ?? row.created_at,
    updatedAt: row.updatedAt ?? row.updated_at,
  };
}

router.get('/homepage-banners', requireBannerAdmin, async (req, res) => {
  try {
    const rows = await query(
      `SELECT id, title, subtitle, image_url AS imageUrl, button_text AS buttonText,
              link_url AS linkUrl, sort_order AS sortOrder, is_active AS isActive,
              created_at AS createdAt, updated_at AS updatedAt
       FROM homepage_banners
       ORDER BY sort_order ASC, id ASC`
    );
    res.json({ banners: (rows || []).map(mapHomepageBannerRow) });
  } catch (err) {
    console.error('[admin/homepage-banners GET]', err);
    res.status(500).json({ error: err.message || 'Failed to fetch banners' });
  }
});

router.post('/homepage-banners', requireBannerAdmin, async (req, res) => {
  try {
    const { title, subtitle, imageUrl, buttonText, linkUrl, sortOrder, isActive } = req.body || {};
    const img = String(imageUrl || '').trim();
    const result = await query(
      `INSERT INTO homepage_banners (title, subtitle, image_url, button_text, link_url, sort_order, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        String(title || '').trim(),
        String(subtitle || '').trim() || null,
        img,
        String(buttonText || '').trim() || null,
        String(linkUrl || '').trim() || null,
        Number.isFinite(Number(sortOrder)) ? Number(sortOrder) : 0,
        isActive === false || isActive === 0 || isActive === '0' ? 0 : 1,
      ]
    );
    const rows = await query(
      `SELECT id, title, subtitle, image_url AS imageUrl, button_text AS buttonText,
              link_url AS linkUrl, sort_order AS sortOrder, is_active AS isActive,
              created_at AS createdAt, updated_at AS updatedAt
       FROM homepage_banners WHERE id = ? LIMIT 1`,
      [result.insertId]
    );
    res.status(201).json({ banner: mapHomepageBannerRow(rows?.[0]) });
  } catch (err) {
    console.error('[admin/homepage-banners POST]', err);
    res.status(500).json({ error: err.message || 'Failed to create banner' });
  }
});

router.patch('/homepage-banners/:id', requireBannerAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid banner id' });
    const existing = await query('SELECT id FROM homepage_banners WHERE id = ? LIMIT 1', [id]);
    if (!existing?.length) return res.status(404).json({ error: 'Banner not found' });

    const { title, subtitle, imageUrl, buttonText, linkUrl, sortOrder, isActive } = req.body || {};
    const fields = [];
    const values = [];
    if (title !== undefined) {
      fields.push('title = ?');
      values.push(String(title || '').trim());
    }
    if (subtitle !== undefined) {
      fields.push('subtitle = ?');
      values.push(String(subtitle || '').trim() || null);
    }
    if (imageUrl !== undefined) {
      fields.push('image_url = ?');
      values.push(String(imageUrl || '').trim());
    }
    if (buttonText !== undefined) {
      fields.push('button_text = ?');
      values.push(String(buttonText || '').trim() || null);
    }
    if (linkUrl !== undefined) {
      fields.push('link_url = ?');
      values.push(String(linkUrl || '').trim() || null);
    }
    if (sortOrder !== undefined) {
      fields.push('sort_order = ?');
      values.push(Number.isFinite(Number(sortOrder)) ? Number(sortOrder) : 0);
    }
    if (isActive !== undefined) {
      fields.push('is_active = ?');
      values.push(isActive === false || isActive === 0 || isActive === '0' ? 0 : 1);
    }
    if (!fields.length) return res.status(400).json({ error: 'No fields to update' });
    values.push(id);
    await query(`UPDATE homepage_banners SET ${fields.join(', ')} WHERE id = ?`, values);

    const rows = await query(
      `SELECT id, title, subtitle, image_url AS imageUrl, button_text AS buttonText,
              link_url AS linkUrl, sort_order AS sortOrder, is_active AS isActive,
              created_at AS createdAt, updated_at AS updatedAt
       FROM homepage_banners WHERE id = ? LIMIT 1`,
      [id]
    );
    res.json({ banner: mapHomepageBannerRow(rows?.[0]) });
  } catch (err) {
    console.error('[admin/homepage-banners PATCH]', err);
    res.status(500).json({ error: err.message || 'Failed to update banner' });
  }
});

router.delete('/homepage-banners/:id', requireBannerAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid banner id' });
    const result = await query('DELETE FROM homepage_banners WHERE id = ?', [id]);
    if (!result?.affectedRows) return res.status(404).json({ error: 'Banner not found' });
    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/homepage-banners DELETE]', err);
    res.status(500).json({ error: err.message || 'Failed to delete banner' });
  }
});

/* ─── Landing FAQs ───────────────────────────────────────────── */

router.get('/faqs', requireAdmin, async (req, res) => {
  try {
    const rows = await query(
      `SELECT id, question, answer, sort_order AS sortOrder, is_active AS isActive,
              created_at AS createdAt, updated_at AS updatedAt
       FROM landing_faqs
       ORDER BY sort_order ASC, id ASC`
    );
    res.json({ faqs: rows || [] });
  } catch (err) {
    console.error('[admin/faqs GET]', err);
    res.status(500).json({ error: err.message || 'Failed to fetch FAQs' });
  }
});

router.post('/faqs', requireAdmin, async (req, res) => {
  try {
    const { question, answer, sortOrder, isActive } = req.body || {};
    const q = String(question || '').trim();
    const a = String(answer || '').trim();
    if (!q) return res.status(400).json({ error: 'Question is required' });
    if (!a) return res.status(400).json({ error: 'Answer is required' });
    const sort = Number.isFinite(Number(sortOrder)) ? Number(sortOrder) : 0;
    const active = isActive === false || isActive === 0 || isActive === '0' ? 0 : 1;
    const result = await query(
      'INSERT INTO landing_faqs (question, answer, sort_order, is_active) VALUES (?, ?, ?, ?)',
      [q, a, sort, active]
    );
    res.status(201).json({ ok: true, id: result.insertId });
  } catch (err) {
    console.error('[admin/faqs POST]', err);
    res.status(500).json({ error: err.message || 'Failed to create FAQ' });
  }
});

router.patch('/faqs/reorder', requireAdmin, async (req, res) => {
  try {
    const order = req.body?.order;
    if (!Array.isArray(order) || order.length === 0) {
      return res.status(400).json({ error: 'order array is required' });
    }
    for (let i = 0; i < order.length; i++) {
      await query('UPDATE landing_faqs SET sort_order = ? WHERE id = ?', [i + 1, Number(order[i])]);
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/faqs reorder]', err);
    res.status(500).json({ error: err.message || 'Failed to reorder FAQs' });
  }
});

router.patch('/faqs/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid id' });
    const { question, answer, sortOrder, isActive } = req.body || {};
    const updates = [];
    const params = [];
    if (question !== undefined) {
      const q = String(question).trim();
      if (!q) return res.status(400).json({ error: 'Question cannot be empty' });
      updates.push('question = ?');
      params.push(q);
    }
    if (answer !== undefined) {
      const a = String(answer).trim();
      if (!a) return res.status(400).json({ error: 'Answer cannot be empty' });
      updates.push('answer = ?');
      params.push(a);
    }
    if (sortOrder !== undefined) {
      updates.push('sort_order = ?');
      params.push(Number(sortOrder) || 0);
    }
    if (isActive !== undefined) {
      updates.push('is_active = ?');
      params.push(isActive === false || isActive === 0 || isActive === '0' ? 0 : 1);
    }
    if (!updates.length) return res.status(400).json({ error: 'Nothing to update' });
    params.push(id);
    const result = await query(`UPDATE landing_faqs SET ${updates.join(', ')} WHERE id = ?`, params);
    if (!result.affectedRows) return res.status(404).json({ error: 'FAQ not found' });
    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/faqs PATCH]', err);
    res.status(500).json({ error: err.message || 'Failed to update FAQ' });
  }
});

router.delete('/faqs/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const result = await query('DELETE FROM landing_faqs WHERE id = ?', [id]);
    if (!result.affectedRows) return res.status(404).json({ error: 'FAQ not found' });
    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/faqs DELETE]', err);
    res.status(500).json({ error: err.message || 'Failed to delete FAQ' });
  }
});

/* ─── Landing chat quick replies (floating help widget) ──────── */

router.get('/landing-chat-replies', requireAdmin, async (req, res) => {
  try {
    const rows = await query(
      `SELECT id, question, answer, sort_order AS sortOrder, is_active AS isActive,
              created_at AS createdAt, updated_at AS updatedAt
       FROM landing_chat_quick_replies
       ORDER BY sort_order ASC, id ASC`
    );
    res.json({ items: rows || [] });
  } catch (err) {
    console.error('[admin/landing-chat-replies GET]', err);
    res.status(500).json({ error: err.message || 'Failed to fetch chat replies' });
  }
});

router.post('/landing-chat-replies', requireAdmin, async (req, res) => {
  try {
    const { question, answer, sortOrder, isActive } = req.body || {};
    const q = String(question || '').trim();
    const a = String(answer || '').trim();
    if (!q) return res.status(400).json({ error: 'Question is required' });
    if (!a) return res.status(400).json({ error: 'Answer is required' });
    const sort = Number.isFinite(Number(sortOrder)) ? Number(sortOrder) : 0;
    const active = isActive === false || isActive === 0 || isActive === '0' ? 0 : 1;
    const result = await query(
      'INSERT INTO landing_chat_quick_replies (question, answer, sort_order, is_active) VALUES (?, ?, ?, ?)',
      [q, a, sort, active]
    );
    res.status(201).json({ ok: true, id: result.insertId });
  } catch (err) {
    console.error('[admin/landing-chat-replies POST]', err);
    res.status(500).json({ error: err.message || 'Failed to create chat reply' });
  }
});

router.patch('/landing-chat-replies/reorder', requireAdmin, async (req, res) => {
  try {
    const order = req.body?.order;
    if (!Array.isArray(order) || order.length === 0) {
      return res.status(400).json({ error: 'order array is required' });
    }
    for (let i = 0; i < order.length; i++) {
      await query('UPDATE landing_chat_quick_replies SET sort_order = ? WHERE id = ?', [i + 1, Number(order[i])]);
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/landing-chat-replies reorder]', err);
    res.status(500).json({ error: err.message || 'Failed to reorder chat replies' });
  }
});

router.patch('/landing-chat-replies/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid id' });
    const { question, answer, sortOrder, isActive } = req.body || {};
    const updates = [];
    const params = [];
    if (question !== undefined) {
      const q = String(question).trim();
      if (!q) return res.status(400).json({ error: 'Question cannot be empty' });
      updates.push('question = ?');
      params.push(q);
    }
    if (answer !== undefined) {
      const a = String(answer).trim();
      if (!a) return res.status(400).json({ error: 'Answer cannot be empty' });
      updates.push('answer = ?');
      params.push(a);
    }
    if (sortOrder !== undefined) {
      updates.push('sort_order = ?');
      params.push(Number(sortOrder) || 0);
    }
    if (isActive !== undefined) {
      updates.push('is_active = ?');
      params.push(isActive === false || isActive === 0 || isActive === '0' ? 0 : 1);
    }
    if (!updates.length) return res.status(400).json({ error: 'Nothing to update' });
    params.push(id);
    const result = await query(
      `UPDATE landing_chat_quick_replies SET ${updates.join(', ')} WHERE id = ?`,
      params
    );
    if (!result.affectedRows) return res.status(404).json({ error: 'Reply not found' });
    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/landing-chat-replies PATCH]', err);
    res.status(500).json({ error: err.message || 'Failed to update chat reply' });
  }
});

router.delete('/landing-chat-replies/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const result = await query('DELETE FROM landing_chat_quick_replies WHERE id = ?', [id]);
    if (!result.affectedRows) return res.status(404).json({ error: 'Reply not found' });
    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/landing-chat-replies DELETE]', err);
    res.status(500).json({ error: err.message || 'Failed to delete chat reply' });
  }
});

/* ─── User FD investments (admin overview) ───────────────────── */

const FD_DAYS = { daily: 1, weekly: 7, monthly: 30, yearly: 365 };

function mapFdInvestmentRow(r) {
  const amount = Number(r.amount) || 0;
  const returnPct = Number(r.returnPercentage) || 0;
  const freq = (r.returnFrequency || 'monthly').toLowerCase();
  const interestPerPeriod = amount * (returnPct / 100);
  return {
    id: r.id,
    userId: r.userId,
    userName: r.userName,
    userEmail: r.userEmail,
    userPhone: r.userPhone,
    fdPlanId: r.fdPlanId,
    planName: r.planName,
    amount,
    status: r.status,
    returnPercentage: returnPct,
    returnFrequency: freq,
    interestPerPeriod,
    startedAt: r.startedAt,
    nextPayoutAt: r.nextPayoutAt,
    closedAt: r.closedAt,
    profitReceived: Number(r.profitReceived) || 0,
    payoutCount: Number(r.payoutCount) || 0,
    createdAt: r.createdAt,
  };
}

/* GET /api/admin/fd-investments */
router.get('/fd-investments', requireAdmin, async (req, res) => {
  try {
    const status = String(req.query.status || 'all').toLowerCase();
    const search = String(req.query.search || '').trim();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const offset = (page - 1) * limit;

    let where = '1=1';
    const params = [];
    if (status === 'active' || status === 'closed') {
      where += ' AND i.status = ?';
      params.push(status);
    }
    if (search) {
      where += ' AND (u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ? OR p.name LIKE ?)';
      const s = `%${search}%`;
      params.push(s, s, s, s);
    }

    const [summaryRows, countRows, rows, userSummaryRows] = await Promise.all([
      query(
        `SELECT
           COUNT(*) AS totalInvestments,
           SUM(CASE WHEN i.status = 'active' THEN 1 ELSE 0 END) AS activeCount,
           SUM(CASE WHEN i.status = 'closed' THEN 1 ELSE 0 END) AS closedCount,
           COUNT(DISTINCT i.user_id) AS usersWithFd,
           COALESCE(SUM(CASE WHEN i.status = 'active' THEN i.amount ELSE 0 END), 0) AS activePrincipal
         FROM user_fd_investments i`
      ),
      query(
        `SELECT COUNT(*) AS total
         FROM user_fd_investments i
         JOIN users u ON u.id = i.user_id
         JOIN fd_plans p ON p.id = i.fd_plan_id
         WHERE ${where}`,
        params
      ),
      query(
        `SELECT i.id, i.user_id AS userId, u.name AS userName, u.email AS userEmail, u.phone AS userPhone,
                i.fd_plan_id AS fdPlanId, p.name AS planName, i.amount, i.status,
                i.started_at AS startedAt, i.next_payout_at AS nextPayoutAt, i.closed_at AS closedAt,
                i.created_at AS createdAt,
                p.return_percentage AS returnPercentage, p.return_frequency AS returnFrequency,
                COALESCE(profit.profitReceived, 0) AS profitReceived,
                COALESCE(profit.payoutCount, 0) AS payoutCount
         FROM user_fd_investments i
         JOIN users u ON u.id = i.user_id
         JOIN fd_plans p ON p.id = i.fd_plan_id
         LEFT JOIN (
           SELECT ref_id,
                  SUM(amount) AS profitReceived,
                  COUNT(*) AS payoutCount
           FROM transaction_log
           WHERE type = 'fd_profit' AND ref_type = 'user_fd_investment'
           GROUP BY ref_id
         ) profit ON profit.ref_id = i.id
         WHERE ${where}
         ORDER BY i.created_at DESC
         LIMIT ${limit} OFFSET ${offset}`,
        params
      ),
      query(
        `SELECT u.id AS userId, u.name AS userName, u.email AS userEmail, u.phone AS userPhone,
                COUNT(*) AS totalPlans,
                SUM(CASE WHEN i.status = 'active' THEN 1 ELSE 0 END) AS activePlans,
                COALESCE(SUM(i.amount), 0) AS totalInvested,
                COALESCE(SUM(profit.profitReceived), 0) AS profitReceived
         FROM user_fd_investments i
         JOIN users u ON u.id = i.user_id
         LEFT JOIN (
           SELECT ref_id, SUM(amount) AS profitReceived
           FROM transaction_log
           WHERE type = 'fd_profit' AND ref_type = 'user_fd_investment'
           GROUP BY ref_id
         ) profit ON profit.ref_id = i.id
         GROUP BY u.id, u.name, u.email, u.phone
         ORDER BY totalPlans DESC, profitReceived DESC
         LIMIT 100`
      ),
    ]);

    const profitPaidRows = await query(
      `SELECT COALESCE(SUM(amount), 0) AS totalProfitPaid
       FROM transaction_log
       WHERE type = 'fd_profit'`
    );

    const s = summaryRows?.[0] || {};
    const investments = (rows || []).map(mapFdInvestmentRow);
    const userSummaries = (userSummaryRows || []).map((r) => ({
      userId: r.userId,
      userName: r.userName,
      userEmail: r.userEmail,
      userPhone: r.userPhone,
      totalPlans: Number(r.totalPlans) || 0,
      activePlans: Number(r.activePlans) || 0,
      totalInvested: Number(r.totalInvested) || 0,
      profitReceived: Number(r.profitReceived) || 0,
    }));

    res.json({
      summary: {
        totalInvestments: Number(s.totalInvestments) || 0,
        activeCount: Number(s.activeCount) || 0,
        closedCount: Number(s.closedCount) || 0,
        usersWithFd: Number(s.usersWithFd) || 0,
        activePrincipal: Number(s.activePrincipal) || 0,
        totalProfitPaid: Number(profitPaidRows?.[0]?.totalProfitPaid) || 0,
      },
      investments,
      userSummaries,
      total: Number(countRows?.[0]?.total) || 0,
      page,
      limit,
    });
  } catch (err) {
    console.error('[admin/fd-investments]', err);
    res.status(500).json({ error: err.message || 'Failed to fetch bot deployments' });
  }
});

/* GET /api/admin/fd-investments/:id */
router.get('/fd-investments/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid investment ID' });
    }

    const rows = await query(
      `SELECT i.id, i.user_id AS userId, u.name AS userName, u.email AS userEmail, u.phone AS userPhone,
              i.fd_plan_id AS fdPlanId, p.name AS planName, i.amount, i.status,
              i.started_at AS startedAt, i.next_payout_at AS nextPayoutAt, i.closed_at AS closedAt,
              i.created_at AS createdAt,
              p.return_percentage AS returnPercentage, p.return_frequency AS returnFrequency,
              p.min_investment AS minInvestment, p.max_investment AS maxInvestment,
              COALESCE(profit.profitReceived, 0) AS profitReceived,
              COALESCE(profit.payoutCount, 0) AS payoutCount
       FROM user_fd_investments i
       JOIN users u ON u.id = i.user_id
       JOIN fd_plans p ON p.id = i.fd_plan_id
       LEFT JOIN (
         SELECT ref_id,
                SUM(amount) AS profitReceived,
                COUNT(*) AS payoutCount
         FROM transaction_log
         WHERE type = 'fd_profit' AND ref_type = 'user_fd_investment'
         GROUP BY ref_id
       ) profit ON profit.ref_id = i.id
       WHERE i.id = ?`,
      [id]
    );
    const inv = rows?.[0];
    if (!inv) return res.status(404).json({ error: 'Bot deployment not found' });

    const payouts = await query(
      `SELECT id, type, title, description, amount, created_at AS createdAt
       FROM transaction_log
       WHERE ref_type = 'user_fd_investment' AND ref_id = ?
       ORDER BY created_at DESC`,
      [id]
    );

    const investment = mapFdInvestmentRow(inv);
    investment.minInvestment = Number(inv.minInvestment) || 0;
    investment.maxInvestment = Number(inv.maxInvestment) || 0;
    investment.daysPerPeriod = FD_DAYS[investment.returnFrequency] || 30;

    res.json({
      investment,
      payouts: (payouts || []).map((p) => ({
        id: p.id,
        logType: p.type,
        title: p.title,
        description: p.description,
        amount: Number(p.amount) || 0,
        createdAt: p.createdAt,
      })),
    });
  } catch (err) {
    console.error('[admin/fd-investments/:id]', err);
    res.status(500).json({ error: err.message || 'Failed to fetch bot deployment' });
  }
});

/* ─── Market holidays (Holi, Diwali, etc.) ──────────────────── */
router.get('/market-holidays', requireAdmin, async (req, res) => {
  try {
    const year = req.query.year ? parseInt(req.query.year, 10) : null;
    let sql = `SELECT id, holiday_date AS holidayDate, name, note,
               created_at AS createdAt FROM market_holidays`;
    const params = [];
    if (year && !isNaN(year)) {
      sql += ' WHERE YEAR(holiday_date) = ?';
      params.push(year);
    }
    sql += ' ORDER BY holiday_date ASC';
    const rows = await query(sql, params);
    res.json({ holidays: rows });
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') {
      return res.status(503).json({
        error: 'Run migration 031: node backend/scripts/run-migration-031.js',
        holidays: [],
      });
    }
    console.error('[admin/market-holidays GET]', err);
    res.status(500).json({ error: err.message || 'Failed to fetch holidays' });
  }
});

router.post('/market-holidays', requireAdmin, async (req, res) => {
  try {
    const { holidayDate, name, note } = req.body || {};
    const dateStr = String(holidayDate || '').trim();
    const holidayName = String(name || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return res.status(400).json({ error: 'Valid holidayDate (YYYY-MM-DD) is required' });
    }
    if (!holidayName) return res.status(400).json({ error: 'Holiday name is required' });

    const result = await query(
      'INSERT INTO market_holidays (holiday_date, name, note) VALUES (?, ?, ?)',
      [dateStr, holidayName, note ? String(note).trim() : null]
    );
    const rows = await query(
      `SELECT id, holiday_date AS holidayDate, name, note, created_at AS createdAt
       FROM market_holidays WHERE id = ?`,
      [result.insertId]
    );
    res.status(201).json({ holiday: rows[0] });
  } catch (err) {
    if (err?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'A holiday is already set for this date' });
    }
    if (err?.code === 'ER_NO_SUCH_TABLE') {
      return res.status(503).json({ error: 'Run migration 031: node backend/scripts/run-migration-031.js' });
    }
    console.error('[admin/market-holidays POST]', err);
    res.status(500).json({ error: err.message || 'Failed to add holiday' });
  }
});

router.delete('/market-holidays/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const result = await query('DELETE FROM market_holidays WHERE id = ?', [id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Holiday not found' });
    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/market-holidays DELETE]', err);
    res.status(500).json({ error: err.message || 'Failed to delete holiday' });
  }
});

/* ─── Distributors ─────────────────────────────────────────────── */

function normalizeDistributorCode(code) {
  return String(code || '').trim().toUpperCase().slice(0, 32);
}

function validateEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

function parseDistributorEarningFields(body = {}) {
  const out = {};
  if (body.brokerageMode != null || body.brokerage_mode != null) {
    let m = String(body.brokerageMode ?? body.brokerage_mode).toLowerCase();
    if (m === 'extra') m = 'none';
    if (!['none', 'share', 'loss_share'].includes(m)) {
      throw Object.assign(new Error('brokerageMode must be none, share, or loss_share'), { status: 400 });
    }
    out.brokerageMode = m;
  }
  if (body.brokerageValue != null || body.brokerage_value != null) {
    const v = Number(body.brokerageValue ?? body.brokerage_value);
    if (!Number.isFinite(v) || v < 0) {
      throw Object.assign(new Error('Invalid brokerage value'), { status: 400 });
    }
    out.brokerageValue = Math.round(v * 100) / 100;
  }
  if (out.brokerageMode === 'share' && out.brokerageValue != null && out.brokerageValue > 100) {
    throw Object.assign(new Error('Brokerage share percent cannot exceed 100'), { status: 400 });
  }
  if (out.brokerageMode === 'loss_share' && out.brokerageValue != null && out.brokerageValue > 100) {
    throw Object.assign(new Error('Loss share percent cannot exceed 100'), { status: 400 });
  }
  return out;
}

const DIST_ADMIN_SELECT = `
  d.id, d.own_refer_code AS code, d.name, d.email, d.phone,
  CASE WHEN d.status = 'approved' THEN 'active' ELSE 'inactive' END AS status,
  d.distributor_wallet_balance AS walletBalance,
  d.distributor_locked_brokerage_balance AS lockedBrokerageBalance,
  d.brokerage_mode AS brokerageMode,
  d.brokerage_value AS brokerageValue,
  d.deposit_commission_percent AS depositCommissionPercent,
  d.deposit_commission_cap AS depositCommissionCap,
  d.broker_qr_permission_enabled AS brokerQrPermissionEnabled,
  d.broker_qr_force_admin AS brokerQrForceAdmin,
  d.broker_qr_enabled AS brokerQrEnabled,
  d.broker_upi_id AS brokerUpiId,
  d.broker_qr_url AS brokerQrUrl,
  d.broker_qr_label AS brokerQrLabel,
  d.market_access_restricted AS marketAccessRestricted,
  d.last_loss_share_at AS lastLossShareAt,
  d.created_at AS createdAt, d.updated_at AS updatedAt,
  (SELECT COUNT(*) FROM users u WHERE u.distributor_user_id = d.id OR u.distributor_code = d.own_refer_code) AS userCount,
  (SELECT COUNT(*) FROM distributor_allowed_markets dam WHERE dam.distributor_user_id = d.id) AS marketAccessCount
`;

router.get('/distributors', requireAdmin, async (req, res) => {
  try {
    let rows;
    try {
      rows = await query(
        `SELECT ${DIST_ADMIN_SELECT}
         FROM users d
         WHERE d.role = 'distributor'
         ORDER BY d.created_at DESC`
      );
    } catch (dbErr) {
      if (dbErr?.code === 'ER_BAD_FIELD_ERROR') {
        rows = await query(
          `SELECT d.id, d.own_refer_code AS code, d.name, d.email, d.phone,
                  CASE WHEN d.status = 'approved' THEN 'active' ELSE 'inactive' END AS status,
                  d.distributor_wallet_balance AS walletBalance,
                  d.distributor_locked_brokerage_balance AS lockedBrokerageBalance,
                  d.brokerage_mode AS brokerageMode,
                  d.brokerage_value AS brokerageValue,
                  d.deposit_commission_percent AS depositCommissionPercent,
                  d.deposit_commission_cap AS depositCommissionCap,
                  d.created_at AS createdAt, d.updated_at AS updatedAt,
                  (SELECT COUNT(*) FROM users u WHERE u.distributor_user_id = d.id OR u.distributor_code = d.own_refer_code) AS userCount
           FROM users d
           WHERE d.role = 'distributor'
           ORDER BY d.created_at DESC`
        );
      } else {
        throw dbErr;
      }
    }
    res.json({
      distributors: (rows || []).map((r) => mapDistributorEarningsRow({ ...r, userCount: r.userCount })),
    });
  } catch (err) {
    if (err?.code === 'ER_BAD_FIELD_ERROR') {
      return res.status(503).json({ error: 'Run migration 078: node backend/scripts/run-migration-078.js' });
    }
    console.error('[admin/distributors GET]', err);
    res.status(500).json({ error: err.message || 'Failed to fetch distributors' });
  }
});

router.post('/distributors', requireAdmin, async (req, res) => {
  try {
    const { name, email, phone, password, code } = req.body || {};
    const nameVal = String(name || '').trim();
    const emailVal = String(email || '').trim().toLowerCase();
    const codeVal = normalizeDistributorCode(code);
    const passVal = String(password || '');
    let earn;
    try {
      earn = parseDistributorEarningFields(req.body || {});
    } catch (e) {
      return res.status(e.status || 400).json({ error: e.message });
    }

    if (!nameVal) return res.status(400).json({ error: 'Name is required' });
    if (!emailVal || !validateEmail(emailVal)) return res.status(400).json({ error: 'Valid email is required' });
    if (!codeVal || codeVal.length < 3) return res.status(400).json({ error: 'Distributor code must be at least 3 characters' });
    if (!passVal || passVal.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });

    if (earn.brokerageMode === 'share' && (earn.brokerageValue ?? 0) > 100) {
      return res.status(400).json({ error: 'Brokerage share percent cannot exceed 100' });
    }

    const inviteCode = codeVal.slice(0, 16);
    const codeTaken = await query('SELECT id FROM users WHERE own_refer_code = ? LIMIT 1', [inviteCode]);
    if (codeTaken?.length) {
      return res.status(409).json({ error: 'This invite code is already used by another account' });
    }

    const passwordHash = await bcrypt.hash(passVal, SALT_ROUNDS);
    const brokerageMode = earn.brokerageMode || 'none';
    const brokerageValue = earn.brokerageValue ?? 0;
    const phoneVal = phone ? String(phone).trim() : null;

    const result = await query(
      `INSERT INTO users
        (name, email, phone, email_or_phone, password_hash, role, status, own_refer_code,
         brokerage_mode, brokerage_value, deposit_commission_percent, deposit_commission_cap)
       VALUES (?, ?, ?, ?, ?, 'distributor', 'approved', ?, ?, ?, 0, 0)`,
      [nameVal, emailVal, phoneVal, emailVal, passwordHash, inviteCode, brokerageMode, brokerageValue]
    );

    const rows = await query(
      `SELECT ${DIST_ADMIN_SELECT} FROM users d WHERE d.id = ? AND d.role = 'distributor'`,
      [result.insertId]
    );
    res.status(201).json({ distributor: mapDistributorEarningsRow(rows[0]) });
  } catch (err) {
    if (err?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Email, phone, or invite code already exists' });
    }
    if (err?.code === 'ER_BAD_FIELD_ERROR') {
      return res.status(503).json({ error: 'Run migration 078: node backend/scripts/run-migration-078.js' });
    }
    console.error('[admin/distributors POST]', err);
    res.status(500).json({ error: err.message || 'Failed to create distributor' });
  }
});

router.patch('/distributors/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { name, email, phone, password, code, status } = req.body || {};
    const updates = [];
    const params = [];

    const existing = await query(`SELECT id, own_refer_code AS code FROM users WHERE id = ? AND role = 'distributor' LIMIT 1`, [id]);
    if (!existing?.length) return res.status(404).json({ error: 'Distributor not found' });
    const prevCode = existing[0].code;

    if (name != null) {
      const n = String(name).trim();
      if (!n) return res.status(400).json({ error: 'Name is required' });
      updates.push('name = ?');
      params.push(n);
    }
    if (email != null) {
      const e = String(email).trim().toLowerCase();
      if (!validateEmail(e)) return res.status(400).json({ error: 'Valid email is required' });
      updates.push('email = ?');
      params.push(e);
      updates.push('email_or_phone = ?');
      params.push(e);
    }
    if (phone != null) {
      updates.push('phone = ?');
      params.push(String(phone).trim() || null);
    }
    if (code != null) {
      const c = normalizeDistributorCode(code).slice(0, 16);
      if (!c || c.length < 3) return res.status(400).json({ error: 'Distributor code must be at least 3 characters' });
      updates.push('own_refer_code = ?');
      params.push(c);
    }
    if (status != null) {
      const s = String(status).toLowerCase();
      if (!['active', 'inactive'].includes(s)) return res.status(400).json({ error: 'Invalid status' });
      updates.push('status = ?');
      params.push(s === 'active' ? 'approved' : 'rejected');
    }
    if (password) {
      if (String(password).length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
      updates.push('password_hash = ?');
      params.push(await bcrypt.hash(String(password), SALT_ROUNDS));
    }

    let earn;
    try {
      earn = parseDistributorEarningFields(req.body || {});
    } catch (e) {
      return res.status(e.status || 400).json({ error: e.message });
    }
    if (earn.brokerageMode != null) {
      updates.push('brokerage_mode = ?');
      params.push(earn.brokerageMode);
    }
    if (earn.brokerageValue != null) {
      const mode = earn.brokerageMode ?? req.body.brokerageMode;
      if ((mode === 'share' || mode === 'loss_share') && earn.brokerageValue > 100) {
        return res.status(400).json({ error: 'Share percent cannot exceed 100' });
      }
      updates.push('brokerage_value = ?');
      params.push(earn.brokerageValue);
    }

    if (req.body.brokerQrPermissionEnabled !== undefined || req.body.broker_qr_permission_enabled !== undefined) {
      const raw = req.body.brokerQrPermissionEnabled ?? req.body.broker_qr_permission_enabled;
      const enabled = raw === true || raw === 1 || raw === '1' || raw === 'true';
      updates.push('broker_qr_permission_enabled = ?');
      params.push(enabled ? 1 : 0);
      // When admin revokes permission, also force broker QR off so it cannot stay live.
      if (!enabled) {
        updates.push('broker_qr_enabled = ?');
        params.push(0);
      }
    }

    if (req.body.brokerQrForceAdmin !== undefined || req.body.broker_qr_force_admin !== undefined) {
      const raw = req.body.brokerQrForceAdmin ?? req.body.broker_qr_force_admin;
      const forceAdmin = raw === true || raw === 1 || raw === '1' || raw === 'true';
      updates.push('broker_qr_force_admin = ?');
      params.push(forceAdmin ? 1 : 0);
      // Forcing Admin QR also turns off live display for referred users.
      if (forceAdmin) {
        updates.push('broker_qr_enabled = ?');
        params.push(0);
      }
    }

    // Optional: wipe distributor QR assets so only Admin default remains on file.
    if (req.body.clearBrokerQr === true || req.body.clear_broker_qr === true) {
      updates.push('broker_qr_url = ?');
      params.push(null);
      updates.push('broker_upi_id = ?');
      params.push(null);
      updates.push('broker_qr_label = ?');
      params.push(null);
      updates.push('broker_qr_enabled = ?');
      params.push(0);
    }

    if (!updates.length) return res.status(400).json({ error: 'No fields to update' });

    params.push(id);
    const result = await query(
      `UPDATE users SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND role = 'distributor'`,
      params
    );
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Distributor not found' });

    if (status != null && String(status).toLowerCase() === 'inactive') {
      await kickUserSessions(id, { io: req.app.get('io'), reason: 'ACCOUNT_BLOCKED' });
    }

    if (code != null) {
      const c = normalizeDistributorCode(code).slice(0, 16);
      if (prevCode && c && prevCode !== c) {
        await query(
          `UPDATE users SET distributor_code = ?, distributor_user_id = ? WHERE distributor_code = ? OR distributor_user_id = ?`,
          [c, id, prevCode, id]
        );
      }
    }

    const rows = await query(
      `SELECT ${DIST_ADMIN_SELECT} FROM users d WHERE d.id = ? AND d.role = 'distributor'`,
      [id]
    );
    res.json({ distributor: mapDistributorEarningsRow(rows[0]) });
  } catch (err) {
    if (err?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Email, phone, or invite code already exists' });
    }
    if (err?.code === 'ER_BAD_FIELD_ERROR') {
      return res.status(503).json({ error: 'Run migration 078: node backend/scripts/run-migration-078.js' });
    }
    console.error('[admin/distributors PATCH]', err);
    res.status(500).json({ error: err.message || 'Failed to update distributor' });
  }
});

router.post('/distributors/payouts/calculate', requireAdmin, async (req, res) => {
  try {
    const { calculateDistributorPayoutPreview } = await import('../lib/distributorPayout.js');
    const { from, to, preset, distributorIds, payoutType, type } = req.body || {};
    const preview = await calculateDistributorPayoutPreview({
      from,
      to,
      preset,
      distributorIds,
      payoutType: payoutType || type || 'loss_share',
    });
    res.json(preview);
  } catch (err) {
    console.error('[admin/distributors/payouts/calculate]', err);
    res.status(err.status || 500).json({ error: err.message || 'Failed to calculate payouts' });
  }
});

router.post('/distributors/payouts/release', requireAdmin, async (req, res) => {
  try {
    const { createDistributorPayoutDraft, releaseDistributorPayoutBatch } = await import('../lib/distributorPayout.js');
    const {
      from, to, preset, lines, notes, batchId, releaseOnly, payoutType, type, distributorIds,
    } = req.body || {};
    const resolvedType = payoutType || type || 'loss_share';
    const adminUserId = req.admin?.userId ?? req.userId ?? null;

    if (releaseOnly && batchId) {
      const result = await releaseDistributorPayoutBatch(Number(batchId), { lines }, adminUserId);
      return res.json({ ok: true, ...result });
    }

    const draft = await createDistributorPayoutDraft({
      adminUserId,
      from,
      to,
      preset,
      lines,
      notes,
      payoutType: resolvedType,
      distributorIds,
      rateOverrides: (lines || [])
        .filter((l) => l.ratePercent != null)
        .reduce((acc, l) => {
          acc[l.distributorId] = l.ratePercent;
          return acc;
        }, {}),
    });
    const result = await releaseDistributorPayoutBatch(draft.batchId, { lines }, adminUserId);
    res.json({ ok: true, batchId: draft.batchId, period: draft.period, ...result });
  } catch (err) {
    console.error('[admin/distributors/payouts/release]', err);
    res.status(err.status || 500).json({ error: err.message || 'Failed to release payouts' });
  }
});

router.get('/distributors/payouts/batches', requireAdmin, async (req, res) => {
  try {
    const { listDistributorPayoutBatches } = await import('../lib/distributorPayout.js');
    const batches = await listDistributorPayoutBatches(Number(req.query.limit) || 20);
    res.json({ batches });
  } catch (err) {
    console.error('[admin/distributors/payouts/batches]', err);
    res.status(err.status || 500).json({ error: err.message || 'Failed to list batches' });
  }
});

router.get('/distributors/:id/market-access', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const rows = await query(
      `SELECT id FROM users WHERE id = ? AND role = 'distributor' LIMIT 1`,
      [id]
    );
    if (!rows?.[0]) return res.status(404).json({ error: 'Distributor not found' });
    const {
      getDistributorMarketAccessAdminView,
    } = await import('../lib/distributorMarketAccess.js');
    const marketAccess = await getDistributorMarketAccessAdminView(id);
    res.json({ marketAccess });
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE' || err?.code === 'ER_BAD_FIELD_ERROR') {
      return res.status(503).json({ error: 'Run migration 143: node backend/scripts/run-migration-143.js' });
    }
    console.error('[admin/distributors market-access GET]', err);
    res.status(500).json({ error: err.message || 'Failed to load market access' });
  }
});

router.put('/distributors/:id/market-access', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const rows = await query(
      `SELECT id FROM users WHERE id = ? AND role = 'distributor' LIMIT 1`,
      [id]
    );
    if (!rows?.[0]) return res.status(404).json({ error: 'Distributor not found' });

    const {
      replaceDistributorMarketAccess,
      getDistributorMarketAccessAdminView,
      listLinkedUserIdsForDistributor,
      notifyLinkedUsersMarketAccess,
    } = await import('../lib/distributorMarketAccess.js');

    const restricted = req.body?.restricted;
    const markets = Array.isArray(req.body?.markets) ? req.body.markets : [];
    const instrumentsByMarket = req.body?.instrumentsByMarket || {};

    await replaceDistributorMarketAccess(id, { restricted, markets, instrumentsByMarket });
    const marketAccess = await getDistributorMarketAccessAdminView(id);

    const linkedIds = await listLinkedUserIdsForDistributor(id);
    const io = req.app.get('io');
    const notified = notifyLinkedUsersMarketAccess(io, linkedIds);

    // Drop watchlist items that fell out of broker allowlist for linked users (best-effort).
    const { purgeInaccessibleWatchlistItems } = await import('../lib/instrumentAccess.js');
    for (const userId of linkedIds.slice(0, 500)) {
      await purgeInaccessibleWatchlistItems(userId).catch(() => 0);
    }

    res.json({
      ok: true,
      marketAccess,
      linkedUsers: linkedIds.length,
      notified,
    });
  } catch (err) {
    if (err?.status) return res.status(err.status).json({ error: err.message });
    if (err?.code === 'ER_NO_SUCH_TABLE' || err?.code === 'ER_BAD_FIELD_ERROR') {
      return res.status(503).json({ error: 'Run migration 143: node backend/scripts/run-migration-143.js' });
    }
    console.error('[admin/distributors market-access PUT]', err);
    res.status(500).json({ error: err.message || 'Failed to update market access' });
  }
});

router.get('/distributors/:id/earnings', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { listDistributorEarnings } = await import('../lib/distributorEarnings.js');
    const earnings = await listDistributorEarnings(id, { limit: Number(req.query.limit) || 100 });
    res.json({ earnings });
  } catch (err) {
    console.error('[admin/distributors earnings]', err);
    res.status(500).json({ error: err.message || 'Failed to fetch earnings' });
  }
});

router.delete('/distributors/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const result = await query(
      `UPDATE users SET status = 'rejected', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND role = 'distributor'`,
      [id]
    );
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Distributor not found' });
    await kickUserSessions(id, { io: req.app.get('io'), reason: 'ACCOUNT_BLOCKED' });
    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/distributors DELETE]', err);
    res.status(500).json({ error: err.message || 'Failed to deactivate distributor' });
  }
});

/* ─── Live chat (admin inbox) ─────────────────────────────────── */

router.get('/chat/unread', requireAdmin, async (req, res) => {
  try {
    const unread = await countUnreadForIdentity({ role: 'admin', id: 0 });
    res.json({ unread });
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') {
      return res.status(503).json({ error: 'Run migration 066: node backend/scripts/run-migration-066.js' });
    }
    console.error('[admin/chat/unread]', err);
    res.status(500).json({ error: err.message || 'Failed to count unread' });
  }
});

router.get('/chat/threads', requireAdmin, async (req, res) => {
  try {
    const result = await listThreadsForAdmin({
      type: req.query.type || 'all',
      search: req.query.search || '',
      visibility: req.query.visibility || 'visible',
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json(result);
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') {
      return res.status(503).json({ error: 'Run migration 067: node backend/scripts/run-migration-067.js' });
    }
    console.error('[admin/chat/threads]', err);
    res.status(500).json({ error: err.message || 'Failed to fetch threads' });
  }
});

/** Start (or reopen) a chat with any user — admin can message first. */
router.post('/chat/threads', requireAdmin, async (req, res) => {
  try {
    const userId = Number(req.body?.userId);
    if (!Number.isFinite(userId) || userId <= 0) {
      return res.status(400).json({ error: 'userId is required' });
    }
    const userRows = await query(
      `SELECT id, name, email, phone, client_id AS clientId, status, role
       FROM users WHERE id = ? LIMIT 1`,
      [userId]
    );
    const user = userRows?.[0];
    if (!user || user.role !== 'user') {
      return res.status(404).json({ error: 'User not found' });
    }

    let thread = await getOrCreateThread('user', userId);
    if (thread?.id) {
      await unhideThread(thread.id).catch(() => {});
      thread = (await getThreadById(thread.id)) || thread;
    }

    res.json({
      thread: {
        ...thread,
        participantName: user.name,
        participantProfilePicture: user.profilePicture || null,
        participantEmail: user.email,
        participantPhone: maskPhone(user.phone),
        clientId: user.clientId,
        lastMessage: thread?.lastMessage || null,
        unreadCount: 0,
      },
    });
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') {
      return res.status(503).json({ error: 'Run migration 067: node backend/scripts/run-migration-067.js' });
    }
    console.error('[admin/chat/threads POST]', err);
    res.status(500).json({ error: err.message || 'Failed to start chat' });
  }
});

router.get('/chat/search', requireAdmin, async (req, res) => {
  try {
    const results = await searchChatMessages({
      search: req.query.q || req.query.search || '',
      limit: req.query.limit,
    });
    res.json({ results });
  } catch (err) {
    console.error('[admin/chat/search]', err);
    res.status(500).json({ error: err.message || 'Search failed' });
  }
});

router.get('/chat/threads/:id', requireAdmin, async (req, res) => {
  try {
    const thread = await getThreadById(req.params.id, { includeQuota: true });
    if (!thread) return res.status(404).json({ error: 'Thread not found' });
    res.json({ thread });
  } catch (err) {
    console.error('[admin/chat/threads/:id]', err);
    res.status(500).json({ error: err.message || 'Failed to fetch thread' });
  }
});

router.get('/chat/threads/:id/messages', requireAdmin, async (req, res) => {
  try {
    const thread = await getThreadById(req.params.id, { includeQuota: true });
    if (!thread) return res.status(404).json({ error: 'Thread not found' });
    const messages = await listMessages(thread.id, {
      limit: req.query.limit,
      beforeId: req.query.before,
      search: req.query.search,
    });
    res.json({ thread, messages });
  } catch (err) {
    console.error('[admin/chat/messages GET]', err);
    res.status(500).json({ error: err.message || 'Failed to fetch messages' });
  }
});

router.post('/chat/threads/:id/messages', requireAdmin, async (req, res) => {
  try {
    const thread = await getThreadById(req.params.id);
    if (!thread) return res.status(404).json({ error: 'Thread not found' });

    const message = await createMessage({
      threadId: thread.id,
      senderRole: 'admin',
      senderId: req.admin.userId,
      body: req.body?.body,
    });

    const io = req.app.get('io');
    const fullThread = await getThreadById(thread.id);
    if (io) {
      io.to(`chat:thread:${thread.id}`).emit('chat:message', { thread: fullThread, message });
      io.to('chat:admin').emit('chat:thread_update', { thread: fullThread, message });
      if (thread.participantType === 'user') {
        io.to(`chat:user:${thread.participantId}`).emit('chat:unread', {
          unread: await countUnreadForIdentity({ role: 'user', id: thread.participantId }),
        });
      } else {
        io.to(`chat:distributor:${thread.participantId}`).emit('chat:unread', {
          unread: await countUnreadForIdentity({ role: 'distributor', id: thread.participantId }),
        });
      }
    }

    notifyChatParticipantPush({ thread: fullThread, message }).catch(() => {});

    res.status(201).json({ message, thread: fullThread });
  } catch (err) {
    console.error('[admin/chat/messages POST]', err);
    const status = /empty|too long/i.test(err.message) ? 400 : 500;
    res.status(status).json({ error: err.message || 'Failed to send message' });
  }
});

router.post('/chat/threads/:id/upload', requireAdmin, (req, res) => {
  chatImageUpload.single('image')(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message || 'Upload failed' });
    if (!req.file) return res.status(400).json({ error: 'No image file provided' });

    try {
      const thread = await getThreadById(req.params.id);
      if (!thread) {
        fs.unlink(req.file.path, () => {});
        return res.status(404).json({ error: 'Thread not found' });
      }

      const attachmentUrl = `/uploads/chat/${req.file.filename}`;
      const caption = String(req.body?.caption || req.body?.body || '').trim();

      const message = await createMessage({
        threadId: thread.id,
        senderRole: 'admin',
        senderId: req.admin.userId,
        body: caption || '',
        attachmentUrl,
        attachmentType: 'image',
      });

      const io = req.app.get('io');
      const fullThread = await getThreadById(thread.id);
      if (io) {
        io.to(`chat:thread:${thread.id}`).emit('chat:message', { thread: fullThread, message });
        io.to('chat:admin').emit('chat:thread_update', { thread: fullThread, message });
        if (thread.participantType === 'user') {
          io.to(`chat:user:${thread.participantId}`).emit('chat:unread', {
            unread: await countUnreadForIdentity({ role: 'user', id: thread.participantId }),
          });
        } else {
          io.to(`chat:distributor:${thread.participantId}`).emit('chat:unread', {
            unread: await countUnreadForIdentity({ role: 'distributor', id: thread.participantId }),
          });
        }
      }

      notifyChatParticipantPush({ thread: fullThread, message }).catch(() => {});

      res.status(201).json({ message, thread: fullThread });
    } catch (uploadErr) {
      if (req.file?.path) fs.unlink(req.file.path, () => {});
      console.error('[admin/chat/upload]', uploadErr);
      res.status(500).json({ error: uploadErr.message || 'Upload failed' });
    }
  });
});

router.patch('/chat/threads/:id/read', requireAdmin, async (req, res) => {
  try {
    const thread = await getThreadById(req.params.id);
    if (!thread) return res.status(404).json({ error: 'Thread not found' });
    await markThreadRead(thread.id, 'admin');

    const io = req.app.get('io');
    if (io) {
      io.to('chat:admin').emit('chat:read', { threadId: thread.id, readerRole: 'admin' });
    }

    res.json({
      ok: true,
      unread: await countUnreadForIdentity({ role: 'admin', id: 0 }),
    });
  } catch (err) {
    console.error('[admin/chat/read]', err);
    res.status(500).json({ error: err.message || 'Failed to mark read' });
  }
});

router.patch('/chat/threads/:id/hide', requireAdmin, async (req, res) => {
  try {
    const thread = await hideThread(Number(req.params.id), req.admin.userId);
    if (!thread) return res.status(404).json({ error: 'Thread not found' });
    res.json({ thread });
  } catch (err) {
    console.error('[admin/chat/hide]', err);
    res.status(500).json({ error: err.message || 'Failed to hide thread' });
  }
});

router.patch('/chat/threads/:id/unhide', requireAdmin, async (req, res) => {
  try {
    const thread = await unhideThread(Number(req.params.id));
    if (!thread) return res.status(404).json({ error: 'Thread not found' });
    res.json({ thread });
  } catch (err) {
    console.error('[admin/chat/unhide]', err);
    res.status(500).json({ error: err.message || 'Failed to unhide thread' });
  }
});

router.patch('/chat/threads/:id/ban', requireAdmin, async (req, res) => {
  try {
    const thread = await banThread(Number(req.params.id), req.admin.userId, req.body?.reason);
    if (!thread) return res.status(404).json({ error: 'Thread not found' });
    res.json({ thread });
  } catch (err) {
    console.error('[admin/chat/ban]', err);
    res.status(500).json({ error: err.message || 'Failed to ban user' });
  }
});

router.patch('/chat/threads/:id/unban', requireAdmin, async (req, res) => {
  try {
    const thread = await unbanThread(Number(req.params.id));
    if (!thread) return res.status(404).json({ error: 'Thread not found' });
    res.json({ thread });
  } catch (err) {
    console.error('[admin/chat/unban]', err);
    res.status(500).json({ error: err.message || 'Failed to unban user' });
  }
});

router.patch('/chat/threads/:id/image-limit', requireAdmin, async (req, res) => {
  try {
    const thread = await getThreadById(req.params.id);
    if (!thread) return res.status(404).json({ error: 'Thread not found' });
    const dailyLimit = Number(req.body?.dailyLimit);
    if (!Number.isFinite(dailyLimit) || dailyLimit < 0 || dailyLimit > 100) {
      return res.status(400).json({ error: 'dailyLimit must be between 0 and 100' });
    }
    const quota = await setImageLimitOverride({
      participantType: thread.participantType,
      participantId: thread.participantId,
      dailyLimit,
      setBy: req.admin.userId,
    });
    res.json({ quota, thread: await getThreadById(thread.id, { includeQuota: true }) });
  } catch (err) {
    console.error('[admin/chat/image-limit]', err);
    res.status(500).json({ error: err.message || 'Failed to set image limit' });
  }
});

/* ─── NOTIFICATIONS CENTER ───────────────────────────────────── */

router.get('/notifications', requireAdmin, async (req, res) => {
  try {
    const rows = await query(
      `SELECT n.*, u.name AS sender_name, u2.name AS target_user_name, u2.client_id AS target_user_client_id,
              (SELECT COUNT(*) FROM notification_recipients nr WHERE nr.notification_id = n.id) AS recipient_count,
              (SELECT COUNT(*) FROM notification_push_logs l WHERE l.notification_id = n.id AND l.status = 'sent') AS push_sent_count,
              (SELECT COUNT(*) FROM notification_push_logs l WHERE l.notification_id = n.id AND l.status = 'failed') AS push_failed_count
       FROM notifications n
       LEFT JOIN users u ON u.id = n.sender_id
       LEFT JOIN users u2 ON u2.id = n.target_user_id
       ORDER BY n.created_at DESC`
    );
    res.json(rows);
  } catch (err) {
    console.error('[admin/notifications/list]', err);
    res.status(500).json({ error: err.message || 'Failed to list notifications' });
  }
});

router.post('/notifications/bulk-delete', requireAdmin, async (req, res) => {
  try {
    const ids = [...new Set((req.body?.ids || []).map((id) => Number(id)).filter((id) => id > 0))];
    if (!ids.length) return res.status(400).json({ error: 'Select at least one notification' });
    const placeholders = ids.map(() => '?').join(',');
    await query(`DELETE FROM notifications WHERE id IN (${placeholders})`, ids);
    res.json({ success: true, deleted: ids.length });
  } catch (err) {
    console.error('[admin/notifications/bulk-delete]', err);
    res.status(500).json({ error: err.message || 'Failed to delete notifications' });
  }
});

router.get('/notifications/push-debug', requireAdmin, async (req, res) => {
  try {
    const summary = await getPushDebugSummary();
    res.json(summary);
  } catch (err) {
    console.error('[admin/notifications/push-debug]', err);
    res.status(500).json({ error: err.message || 'Failed to load push debug info' });
  }
});

router.get('/notifications/push-users', requireAdmin, async (req, res) => {
  try {
    const { search, push, page = 1, limit = 50 } = req.query;
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const offsetNum = (pageNum - 1) * limitNum;

    let where = "u.status = 'approved'";
    const params = [];

    if (search) {
      const term = String(search).trim();
      where += ' AND (u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ? OR u.client_id LIKE ? OR CAST(u.id AS CHAR) = ? OR u.role LIKE ?)';
      const s = `%${term}%`;
      params.push(s, s, s, s, term, s);
    }
    if (push === 'enabled') {
      where += ' AND t.user_id IS NOT NULL';
    } else if (push === 'disabled') {
      where += ' AND t.user_id IS NULL';
    }

    const tokenJoin = `LEFT JOIN (
      SELECT user_id, platform, updated_at
      FROM user_fcm_tokens t1
      WHERE t1.id IN (SELECT MAX(id) FROM user_fcm_tokens GROUP BY user_id)
    ) t ON t.user_id = u.id`;

    const countRows = await query(
      `SELECT COUNT(*) AS total FROM users u ${tokenJoin} WHERE ${where}`,
      params
    );

    const rows = await query(
      `SELECT u.id, u.name, u.client_id, u.email, u.phone, u.role,
              CASE WHEN t.user_id IS NOT NULL THEN 1 ELSE 0 END AS push_enabled,
              t.platform AS push_platform,
              t.updated_at AS push_registered_at
       FROM users u
       ${tokenJoin}
       WHERE ${where}
       ORDER BY push_enabled DESC, u.name ASC
       LIMIT ${limitNum} OFFSET ${offsetNum}`,
      params
    );

    res.json({
      users: rows.map((r) => ({
        ...r,
        push_enabled: Number(r.push_enabled) === 1 ? 1 : 0,
      })),
      total: countRows[0]?.total || 0,
      page: pageNum,
      limit: limitNum,
    });
  } catch (err) {
    console.error('[admin/notifications/push-users]', err);
    res.status(500).json({ error: err.message || 'Failed to load push users' });
  }
});

router.get('/notifications/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid id' });
    const rows = await query(
      `SELECT n.*, u.name AS sender_name, u2.name AS target_user_name, u2.client_id AS target_user_client_id, u2.email AS target_user_email
       FROM notifications n
       LEFT JOIN users u ON u.id = n.sender_id
       LEFT JOIN users u2 ON u2.id = n.target_user_id
       WHERE n.id = ?`,
      [id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Notification not found' });
    const notification = rows[0];
    let recipients = [];
    if (notification.target_type === 'users') {
      recipients = await query(
        `SELECT u.id, u.name, u.email, u.client_id, u.phone
         FROM notification_recipients nr
         JOIN users u ON u.id = nr.user_id
         WHERE nr.notification_id = ?`,
        [id]
      );
    }
    res.json({ notification, recipients });
  } catch (err) {
    console.error('[admin/notifications/get]', err);
    res.status(500).json({ error: err.message || 'Failed to load notification' });
  }
});

router.post('/notifications/:id/resend', requireAdmin, async (req, res) => {
  try {
    const origId = Number(req.params.id);
    const rows = await query('SELECT * FROM notifications WHERE id = ?', [origId]);
    const orig = rows[0];
    if (!orig) return res.status(404).json({ error: 'Notification not found' });

    const body = req.body || {};
    const title = body.title?.trim() || orig.title;
    const message = body.message?.trim() || orig.message;
    const image_url = body.image_url !== undefined ? body.image_url : orig.image_url;
    const target_type = body.target_type || orig.target_type;
    const target_group = body.target_group !== undefined ? body.target_group : orig.target_group;
    const target_user_id = body.target_user_id !== undefined ? body.target_user_id : orig.target_user_id;
    const enable_popup = body.enable_popup !== undefined ? !!body.enable_popup : !!orig.enable_popup;
    const shouldPush = body.send_push !== undefined
      ? body.send_push !== false && body.send_push !== 0 && body.send_push !== '0'
      : orig.send_push === 1;

    if (!['all', 'group', 'user', 'users'].includes(target_type)) {
      return res.status(400).json({ error: 'Invalid target type' });
    }

    let selectedIds = [];
    if (target_type === 'users') {
      if (Array.isArray(body.target_user_ids) && body.target_user_ids.length) {
        selectedIds = [...new Set(body.target_user_ids.map((id) => Number(id)).filter((id) => id > 0))];
      } else {
        const rec = await query('SELECT user_id FROM notification_recipients WHERE notification_id = ?', [origId]);
        selectedIds = rec.map((r) => r.user_id);
      }
      if (!selectedIds.length) {
        return res.status(400).json({ error: 'No recipients for resend' });
      }
    }

    const result = await query(
      `INSERT INTO notifications (sender_id, title, message, target_type, target_group, target_user_id, enable_popup, send_push, image_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.admin.userId,
        title,
        message,
        target_type,
        target_type === 'group' ? target_group : null,
        target_type === 'user' ? target_user_id : null,
        enable_popup ? 1 : 0,
        shouldPush ? 1 : 0,
        image_url || null,
      ]
    );

    const notificationId = result.insertId;
    if (target_type === 'users') {
      await insertNotificationRecipients(notificationId, selectedIds);
    }

    let pushResult = null;
    if (shouldPush) {
      const userIds = await resolveNotificationUserIds({
        target_type,
        target_group,
        target_user_id,
        target_user_ids: selectedIds,
        notification_id: notificationId,
      });
      pushResult = await sendNotificationPush(
        { id: notificationId, title, message, image_url },
        userIds
      );
      await query('UPDATE notifications SET push_result = ? WHERE id = ?', [
        JSON.stringify(pushResult),
        notificationId,
      ]).catch(() => {});
    }

    res.json({
      success: true,
      id: notificationId,
      resentFrom: origId,
      push: pushResult,
      debug: pushResult,
    });
  } catch (err) {
    console.error('[admin/notifications/resend]', err);
    res.status(500).json({ error: err.message || 'Failed to resend notification' });
  }
});

router.get('/notifications/:id/push-logs', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const logs = await query(
      `SELECT l.*, u.name AS user_name, u.client_id
       FROM notification_push_logs l
       LEFT JOIN users u ON u.id = l.user_id
       WHERE l.notification_id = ?
       ORDER BY l.id DESC`,
      [id]
    );
    res.json(logs);
  } catch (err) {
    console.error('[admin/notifications/push-logs]', err);
    res.status(500).json({ error: err.message || 'Failed to load push logs' });
  }
});

router.post('/notifications/upload', requireAdmin, (req, res) => {
  notificationUpload.single('file')(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message });
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    const url = `/uploads/notifications/${req.file.filename}`;
    res.json({ url });
  });
});

router.post('/notifications', requireAdmin, async (req, res) => {
  try {
    const {
      title,
      message,
      target_type,
      target_group,
      target_user_id,
      target_user_ids,
      enable_popup,
      send_push,
      image_url,
    } = req.body;

    if (!title || !message || !target_type) {
      return res.status(400).json({ error: 'Title, message, and target target_type are required' });
    }
    if (!['all', 'group', 'user', 'users'].includes(target_type)) {
      return res.status(400).json({ error: 'Invalid target type' });
    }
    if (target_type === 'group' && !target_group) {
      return res.status(400).json({ error: 'Group is required for group target type' });
    }
    if (target_type === 'user' && !target_user_id) {
      return res.status(400).json({ error: 'User ID is required for user target type' });
    }
    const selectedIds = Array.isArray(target_user_ids)
      ? [...new Set(target_user_ids.map((id) => Number(id)).filter((id) => id > 0))]
      : [];
    if (target_type === 'users' && !selectedIds.length) {
      return res.status(400).json({ error: 'Select at least one user' });
    }

    const shouldPush = send_push !== false && send_push !== 0 && send_push !== '0';

    const result = await query(
      `INSERT INTO notifications (sender_id, title, message, target_type, target_group, target_user_id, enable_popup, send_push, image_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.admin.userId,
        title,
        message,
        target_type,
        target_type === 'group' ? target_group : null,
        target_type === 'user' ? target_user_id : null,
        enable_popup ? 1 : 0,
        shouldPush ? 1 : 0,
        image_url || null,
      ]
    );

    const notificationId = result.insertId;

    if (target_type === 'users') {
      await insertNotificationRecipients(notificationId, selectedIds);
    }

    let pushResult = null;
    if (shouldPush) {
      const userIds = await resolveNotificationUserIds({
        target_type,
        target_group,
        target_user_id,
        target_user_ids: selectedIds,
        notification_id: notificationId,
      });
      pushResult = await sendNotificationPush(
        { id: notificationId, title, message, image_url },
        userIds
      );
      await query(
        'UPDATE notifications SET push_result = ? WHERE id = ?',
        [JSON.stringify(pushResult), notificationId]
      ).catch(() => {});
    }

    const fcmReady = await isFcmConfigured();

    res.json({
      success: true,
      id: notificationId,
      push: pushResult,
      debug: pushResult,
      fcmConfigured: fcmReady,
    });
  } catch (err) {
    console.error('[admin/notifications/create]', err);
    res.status(500).json({ error: err.message || 'Failed to send notification' });
  }
});

router.delete('/notifications/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    await query('DELETE FROM notifications WHERE id = ?', [id]);
    res.json({ success: true });
  } catch (err) {
    console.error('[admin/notifications/delete]', err);
    res.status(500).json({ error: err.message || 'Failed to delete notification' });
  }
});

router.get('/carry-forward/logs', requireAdmin, async (req, res) => {
  try {
    const datesRows = await query(
      'SELECT DISTINCT run_date FROM carry_forward_logs ORDER BY run_date DESC LIMIT 30'
    );
    const dates = datesRows.map(r => r.run_date);
    
    let activeDate = req.query.date;
    if (!activeDate && dates.length > 0) {
      activeDate = dates[0];
    }

    let logs = [];
    if (activeDate) {
      logs = await query(
        `SELECT cfl.*, u.name AS user_name, u.client_id AS user_client_id
         FROM carry_forward_logs cfl
         LEFT JOIN users u ON u.id = cfl.user_id
         WHERE cfl.run_date = ?
         ORDER BY cfl.created_at DESC`,
        [activeDate]
      );
    }

    res.json({ dates, activeDate, logs });
  } catch (err) {
    console.error('[admin/carry-forward/logs]', err);
    res.status(500).json({ error: err.message || 'Failed to fetch carry forward logs' });
  }
});

export default router;
