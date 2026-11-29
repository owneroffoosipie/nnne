import { Router } from 'express';
import path from 'path';
import fs from 'fs';
import multer from 'multer';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { query, getConnection, pool } from '../db/index.js';
import { closeStaleOpenPositions } from '../lib/closePositionsForStrikes.js';
import {
  getUserPnlMode,
  setUserPnlMode,
  buildDayOptionPositions,
  buildDayHoldings,
} from '../lib/portfolioPnl.js';
import {
  calculateOptionTransactionCharges,
  calculateOptionExitCharges,
  calculateStockTransactionCharges,
  deductOptionExitCharges,
  deductTradeCharges,
  creditDistributorFromCharges,
} from '../lib/tradingTaxes.js';
import {
  isPaperMode,
  tradingBalanceColumn,
  stockBalanceColumn,
  settlePaperStockSell,
  getEffectiveLossLimit,
  getEffectiveLossLimitPercent,
} from '../lib/paperTrading.js';
import {
  getUserSubscription,
  getPendingSubscriptionOrder,
  isPremiumRequired,
  createSubscriptionOrder,
  buildPaymentUrl,
  checkGatewayStatus,
  activateSubscription,
} from '../lib/subscription.js';
import { buildContractNote } from '../lib/contractNote.js';
import { fetchAdminTradeHistory } from '../lib/tradeHistory.js';
import { buildUserPnlReport } from '../lib/pnlReport.js';
import { notifyAdmins } from '../lib/adminPush.js';
import { emitDepositWebhook, emitWithdrawalWebhook } from '../lib/webhookPayloads.js';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(__dirname, '../../../uploads');
fs.mkdirSync(path.join(UPLOADS_DIR, 'deposits'), { recursive: true });
fs.mkdirSync(path.join(UPLOADS_DIR, 'kyc'), { recursive: true });
fs.mkdirSync(path.join(UPLOADS_DIR, 'avatars'), { recursive: true });

const depositUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, path.join(UPLOADS_DIR, 'deposits')),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.png';
      cb(null, `dep-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) return cb(new Error('Only image files allowed'));
    cb(null, true);
  },
});

const kycUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, path.join(UPLOADS_DIR, 'kyc')),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.png';
      cb(null, `kyc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) return cb(new Error('Only image files allowed'));
    cb(null, true);
  },
});

const avatarUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, path.join(UPLOADS_DIR, 'avatars')),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
      cb(null, `av-${req.userId || 'u'}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) return cb(new Error('Only image files allowed'));
    cb(null, true);
  },
});

const SALT_ROUNDS = 10;
import { isMarketOpenForEquity, isMarketOpenForOptionInstrument, checkMarketAccess, assertSellAllowedDuringSession } from '../lib/marketStatus.js';
import { closeOptionPosition } from '../lib/closeOptionPosition.js';
import { getExecutablePrice } from '../tickEngine.js';
import { getCryptoSpreadPrice, parseCryptoToken } from '../cryptoTickEngine.js';
import { getSpreadAwarePrice, getTradePrice, resolveMarketOrderPrice, resolveCloseOrderPrice, getPositionMarkPrice, getOptionPositionMarkPrice } from '../lib/spreadMarketPrice.js';
import {
  executablePriceLabelLower,
  priceUnavailableError,
} from '../lib/tradingPriceMode.js';
import { toLtpToken } from '../lib/internationalSymbol.js';
import { assertValidLots, assertValidIntegerQty, snapLotsToStep, resolveMinOpenLots, assertValidLotsForClose } from '../lib/lotStep.js';
import { resolveOptionInstrumentLotSize, isLeveragedNonStrikeOptionType } from '../lib/optionLotSize.js';
import { getReferralSettings, generateUniqueReferCode, createReferralTransfer } from '../lib/referral.js';
import { mapCryptoPositionRow } from '../lib/cryptoPosition.js';
import {
  computeBuyMarginRequirement,
  assertAvailableForTrade,
  assertMarginAvailableForTrade,
  getWalletSummary,
  computeLeveragedMargin,
  getLeverageSettings,
  getLeverageMultiplier,
  resolveTradingSegment,
} from '../lib/leverage.js';
import { recordPositionBonusMargin } from '../lib/bonusWallet.js';
import { computeOptionShortMarginRequirement, resolveShortOptionType, isFixedMarginOptionShort } from '../lib/optionShortMargin.js';
import { splitNettingLots, findOppositeOptionPosition } from '../lib/optionOrderNetting.js';
import { isPositionNettingEnabled } from '../lib/positionNetting.js';
import {
  executeIndianStockBuy,
  executeIndianStockSell,
  executeUsStockBuy,
  executeUsStockSell,
} from '../lib/stockPosition.js';
import { getUserMarginRiskSummary } from '../lib/marginRisk.js';
import { getUserCarryForwardSummary, productTypeToTag } from '../lib/carryForward.js';
import {
  resolveUserDepositPaymentDetails,
  resolveDepositPaymentTargetFromDetails,
} from '../lib/depositPaymentMethods.js';
import {
  getTradingPolicySettings,
  attachPolicyFields,
  assertPolicySlTpAllowed,
  assertPolicyExitAllowed,
  policyHoldOpenedAt,
} from '../lib/tradingPolicy.js';
import { getEffectiveBrokerageSummary } from '../lib/brokerage.js';
import { getEffectiveLeverageSettings, getEffectiveLeverageSummary } from '../lib/userLeverage.js';
import { scheduleUserIpTrack } from '../lib/userIp.js';
import { verifyAuthToken } from '../lib/authSessions.js';
import {
  assertInstrumentAllowed,
  getBlockedInstrumentMap,
  resolveInstrumentMarket,
  filterWatchlistRowsForUser,
  purgeBlockedWatchlistItems,
  assertWatchlistItemAllowed,
} from '../lib/instrumentAccess.js';
import {
  assertNoOptionHedgeConflict,
  findOptionHedgeConflict,
  hedgeBlockMessage,
} from '../lib/optionHedge.js';
import { assertScriptLotLimit } from '../lib/instrumentLotLimits.js';
import { scheduleOrderAttemptLog } from '../lib/orderAttempts.js';
import { userNotificationWhereSql } from '../lib/notificationTargets.js';
import {
  isGttOpenLongBuy,
  isGttOpenShortSell,
  isGttCoverShortExit,
  isGttLongExit,
  computeOptionOpenBuyGttRequirement,
  computeOptionOpenSellGttRequirement,
  assertGttModifyMargin,
} from '../lib/gttMargin.js';
import {
  listPendingMarketGtts,
  cancelMarketGtt,
  updateMarketGtt,
  sumPendingMarketSellLotsByToken,
} from '../lib/marketGtt.js';
import {
  assertLimitGttEnabled,
  requireLimitGttEnabled,
} from '../lib/limitGttAccess.js';
import { ensureUserClientId } from '../lib/referral.js';

const router = Router();
const JWT_SECRET = process.env.JWT_SECRET || 'change-me-in-production';

const USER_FIELDS = `
  id, name, email, phone, role, status, kyc_status,
  profile_picture AS profilePicture,
  client_id AS clientId,
  main_wallet_balance, referral_wallet_balance, bonus_wallet_balance, bonus_usage_percent,
  options_balance, loss_limit_percent, stocks_balance,
  portfolio_pnl_mode AS portfolioPnlMode,
  enable_fds AS enableFds, enable_stocks AS enableStocks,
  enable_options AS enableOptions, enable_mcx AS enableMcx,
  enable_futures AS enableFutures, enable_crypto AS enableCrypto,
  enable_forex AS enableForex, enable_comex AS enableComex, enable_indices AS enableIndices, enable_us_stocks AS enableUsStocks,
  enable_withdrawals AS enableWithdrawals,
  enable_deposits AS enableDeposits,
  enable_limit_gtt AS enableLimitGtt,
  own_refer_code AS ownReferCode, referred_by_code AS referredByCode, distributor_code AS distributorCode,
  created_at AS createdAt, updated_at AS updatedAt, last_seen_at AS lastSeenAt
`;

function requireAuth(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'No token provided' });
  verifyAuthToken(token)
    .then((payload) => {
      req.userId = payload.userId;
      req.userRole = payload.role;
      req.impersonation = !!payload.impersonation;
      req.impersonatedBy = payload.impersonatedBy || null;
      scheduleUserIpTrack(req);
      next();
    })
    .catch((err) => {
      if (err?.code === 'ACCOUNT_BLOCKED') {
        return res.status(403).json({
          error: err.message || 'Your account has been blocked. Please contact support.',
          code: 'ACCOUNT_BLOCKED',
        });
      }
      if (err?.code === 'SESSION_REVOKED') {
        return res.status(401).json({
          error: 'Logged out because this account signed in on another device',
          code: 'SESSION_REVOKED',
        });
      }
      return res.status(401).json({ error: 'Invalid or expired token' });
    });
}

async function requirePaperPremium(req, res, next) {
  try {
    if (!(await isPremiumRequired(req.userId))) return next();
    const subscription = await getUserSubscription(req.userId);
    return res.status(403).json({
      error: 'Premium subscription required to trade in paper mode',
      code: 'PREMIUM_REQUIRED',
      subscription,
    });
  } catch (err) {
    console.error('[requirePaperPremium]', err);
    return res.status(500).json({ error: 'Subscription check failed' });
  }
}

/**
 * POST /api/user/presence/heartbeat
 * Marks the authenticated user online (used by dashboard + admin panel).
 */
router.post('/presence/heartbeat', requireAuth, async (req, res) => {
  try {
    const { touchPresence } = await import('../lib/presence.js');
    touchPresence(req.userId);
    res.json({ ok: true, at: new Date().toISOString() });
  } catch (err) {
    res.status(500).json({ error: 'Presence update failed' });
  }
});

/**
 * GET /api/user/me
 * Returns current user with wallet balances (no password).
 */
router.get('/me', requireAuth, async (req, res) => {
  try {
    const rows = await query(
      `SELECT ${USER_FIELDS},
              (mpin_hash IS NOT NULL AND mpin_hash <> '') AS hasMpin
       FROM users WHERE id = ?`,
      [req.userId]
    );
    const user = rows[0];
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    user.hasMpin = Boolean(Number(user.hasMpin));
    if (!user.clientId) {
      user.clientId = await ensureUserClientId(req.userId);
    }
    // Realized today = booked close P&L only (IST day). Do NOT include option_gtt_exec
    // open fills (those amounts are brokerage / margin, not day P&L).
    const todayIst = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const pnlRows = await query(
      `SELECT COALESCE(SUM(
          CASE
            WHEN type IN ('option_close', 'crypto_close', 'intl_close', 'portfolio_square_off', 'intraday_square_off') THEN amount
            WHEN type = 'stock_sell' AND (title LIKE '%Profit%' OR title LIKE '%Loss%' OR title LIKE '%cover%') THEN amount
            WHEN type = 'us_stock_sell' THEN amount
            WHEN type = 'option_gtt_exec' AND (title LIKE '%Profit%' OR title LIKE '%Loss%' OR title LIKE '%Stop%') THEN amount
            ELSE 0
          END
        ), 0) AS today_pnl
       FROM transaction_log
       WHERE user_id = ?
         AND created_at >= CONVERT_TZ(CONCAT(?, ' 00:00:00'), '+05:30', '+00:00')
         AND created_at <  CONVERT_TZ(CONCAT(?, ' 00:00:00'), '+05:30', '+00:00') + INTERVAL 1 DAY`,
      [req.userId, todayIst, todayIst]
    );
    const todayPnl = Number(pnlRows?.[0]?.today_pnl) || 0;
    const paper = await isPaperMode();
    const mainBal = Number(user.main_wallet_balance);
    const subscription = await getUserSubscription(req.userId);
    const lossLimit = paper ? 0 : await getEffectiveLossLimit(user);
    const effectiveLossLimitPercent = paper ? 0 : await getEffectiveLossLimitPercent(user);
    const wallet = await getUserMarginRiskSummary(req.userId, mainBal, user);
    const carrySummary = await getUserCarryForwardSummary(req.userId, mainBal);
    const tradingPolicy = await getTradingPolicySettings(req.userId);
    const brokerageBySegment = await getEffectiveBrokerageSummary(req.userId);
    const leverageSettings = await getEffectiveLeverageSettings(req.userId);
    const leverageBySegment = await getEffectiveLeverageSummary(req.userId);
    const { getUserBonusWallet } = await import('../lib/bonusWallet.js');
    const bonusWallet = await getUserBonusWallet(req.userId);
    const blockedMap = await getBlockedInstrumentMap(req.userId);
    const blockedInstruments = Object.fromEntries(
      Object.entries(blockedMap).map(([market, set]) => [market, [...set]])
    );
    const {
      getDistributorAccessForUser,
      applyDistributorMarketFlags,
      toBrokerMarketAccessPayload,
    } = await import('../lib/distributorMarketAccess.js');
    const distributorAccess = await getDistributorAccessForUser(req.userId);
    const brokerMarketAccess = toBrokerMarketAccessPayload(distributorAccess);
    const accessUser = applyDistributorMarketFlags(
      { ...user, brokerMarketAccess },
      distributorAccess
    );
    res.json({
      user: {
        ...accessUser,
        paper_mode: paper,
        main_wallet_balance: mainBal,
        margin_used: wallet.margin_used,
        gtt_margin_reserved: wallet.gtt_margin_reserved,
        margin_available: wallet.margin_available,
        free_margin: wallet.free_margin,
        equity: wallet.equity,
        unrealized_pnl: wallet.unrealized_pnl,
        margin_level: wallet.margin_level != null ? Number(wallet.margin_level) : null,
        margin_call_level: wallet.margin_call_level,
        liquidation_margin_level: wallet.liquidation_margin_level,
        in_margin_call: wallet.in_margin_call,
        at_liquidation_risk: wallet.at_liquidation_risk,
        holding_margin: carrySummary.holding_margin,
        intraday_margin_used: carrySummary.intraday_margin_used,
        carry_margin_used: carrySummary.carry_margin_used,
        total_margin_if_carried: carrySummary.total_margin_if_carried,
        intraday_position_count: carrySummary.intraday_position_count,
        can_carry_forward: carrySummary.can_carry_forward,
        can_carry_partial: carrySummary.can_carry_partial,
        carriable_position_count: carrySummary.carriable_position_count,
        carriable_margin: carrySummary.carriable_margin,
        carry_margin_shortfall: carrySummary.margin_shortfall,
        used_margin: wallet.used_margin,
        available_balance: wallet.available_balance,
        options_balance: wallet.available_balance,
        stocks_balance: wallet.available_balance,
        loss_limit: lossLimit,
        effective_loss_limit_percent: effectiveLossLimitPercent,
        liquidation_margin_level_percent: wallet.liquidation_margin_level,
        loss_limit_percent: user.loss_limit_percent != null ? Number(user.loss_limit_percent) : null,
        today_pnl: todayPnl,
        subscription,
        premium_required: paper && !subscription.active,
        policy_profit_exit_hold_minutes: tradingPolicy.profitExitHoldMinutes,
        policy_profit_sl_tp_hold_minutes: tradingPolicy.profitSlTpHoldMinutes,
        brokerage_by_segment: brokerageBySegment,
        leverage_settings: leverageSettings,
        leverage_by_segment: leverageBySegment,
        bonus_wallet_balance: bonusWallet.bonus_wallet_balance,
        bonus_usage_percent: bonusWallet.bonus_usage_percent,
        blockedInstruments,
        brokerMarketAccess,
      },
    });
  } catch (err) {
    console.error('[user/me]', err);
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

/**
 * GET /api/user/referral
 * Refer & earn: own code, stats, earnings history, commission rules.
 */
router.get('/referral', requireAuth, async (req, res) => {
  try {
    const userRows = await query(
      `SELECT own_refer_code AS ownReferCode, referred_by_code AS referredByCode, distributor_code AS distributorCode,
              referral_wallet_balance AS referralWalletBalance
       FROM users WHERE id = ?`,
      [req.userId]
    );
    const user = userRows?.[0];
    if (!user) return res.status(404).json({ error: 'User not found' });

    if (!user.ownReferCode) {
      const code = await generateUniqueReferCode();
      await query('UPDATE users SET own_refer_code = ? WHERE id = ?', [code, req.userId]);
      user.ownReferCode = code;
    }

    const settings = await getReferralSettings();

    const referralCountRows = await query(
      'SELECT COUNT(*) AS cnt FROM users WHERE referred_by_code = ?',
      [user.ownReferCode]
    );
    const referralCount = Number(referralCountRows?.[0]?.cnt) || 0;

    const earningsRows = await query(
      `SELECT rr.id, rr.deposit_amount AS depositAmount, rr.commission_percent AS commissionPercent,
              rr.commission_amount AS commissionAmount, rr.commission_cap AS commissionCap,
              rr.created_at AS createdAt, u.name AS referredUserName
       FROM referral_rewards rr
       JOIN users u ON u.id = rr.referred_user_id
       WHERE rr.referrer_user_id = ?
       ORDER BY rr.created_at DESC
       LIMIT 100`,
      [req.userId]
    );

    const totalRows = await query(
      'SELECT COALESCE(SUM(commission_amount), 0) AS total FROM referral_rewards WHERE referrer_user_id = ?',
      [req.userId]
    );
    const totalEarnings = Number(totalRows?.[0]?.total) || 0;

    const pendingTransferRows = await query(
      `SELECT COALESCE(SUM(amount), 0) AS total FROM referral_transfer_requests
       WHERE user_id = ? AND status = 'pending'`,
      [req.userId]
    ).catch(() => [{ total: 0 }]);

    const transferRows = await query(
      `SELECT id, amount, status, rejection_note AS rejectionNote,
              created_at AS createdAt, completed_at AS completedAt
       FROM referral_transfer_requests
       WHERE user_id = ?
       ORDER BY created_at DESC LIMIT 30`,
      [req.userId]
    ).catch(() => []);

    const referredUsers = await query(
      `SELECT id, name, created_at AS createdAt FROM users
       WHERE referred_by_code = ? ORDER BY created_at DESC LIMIT 50`,
      [user.ownReferCode]
    );

    res.json({
      ownReferCode: user.ownReferCode,
      referredByCode: user.referredByCode,
      distributorCode: user.distributorCode,
      commissionPercent: settings.commissionPercent,
      commissionCap: settings.commissionCap,
      requiresApproval: settings.requiresApproval,
      referralWalletBalance: Number(user.referralWalletBalance) || 0,
      pendingTransferAmount: Number(pendingTransferRows?.[0]?.total) || 0,
      referralCount,
      totalEarnings,
      transfers: (transferRows || []).map((r) => ({
        ...r,
        amount: Number(r.amount) || 0,
        reference: `RTR${String(r.id).padStart(6, '0')}`,
      })),
      earnings: (earningsRows || []).map((r) => ({
        ...r,
        depositAmount: Number(r.depositAmount) || 0,
        commissionPercent: Number(r.commissionPercent) || 0,
        commissionAmount: Number(r.commissionAmount) || 0,
        commissionCap: r.commissionCap != null ? Number(r.commissionCap) : null,
      })),
      referredUsers: referredUsers || [],
    });
  } catch (err) {
    console.error('[user/referral]', err);
    res.status(500).json({ error: 'Failed to fetch referral data' });
  }
});

/**
 * POST /api/user/referral-transfer
 * Body: { amount } — move referral wallet → main (direct or pending approval).
 */
router.post('/referral-transfer', requireAuth, async (req, res) => {
  try {
    if (await isPaperMode()) {
      return res.status(400).json({ error: 'Referral transfers are not available in paper trading mode.' });
    }
    const amountNum = Number(req.body?.amount);
    const conn = await getConnection();
    try {
      await conn.beginTransaction();
      const result = await createReferralTransfer(conn, {
        userId: req.userId,
        amount: amountNum,
      });
      await conn.commit();
      const [bal] = await query(
        'SELECT referral_wallet_balance AS referralWalletBalance, main_wallet_balance AS mainWalletBalance FROM users WHERE id = ?',
        [req.userId]
      );
      res.status(201).json({
        ok: true,
        transfer: {
          ...result,
          reference: `RTR${String(result.id).padStart(6, '0')}`,
        },
        referralWalletBalance: Number(bal?.referralWalletBalance) || 0,
        mainWalletBalance: Number(bal?.mainWalletBalance) || 0,
      });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    const status = err.status || 500;
    console.error('[user/referral-transfer]', err);
    res.status(status).json({
      error: err.message || 'Failed to create transfer',
      balance: err.balance,
    });
  }
});

/**
 * GET /api/user/referral-transfers
 */
router.get('/referral-transfers', requireAuth, async (req, res) => {
  try {
    const rows = await query(
      `SELECT id, amount, status, rejection_note AS rejectionNote,
              created_at AS createdAt, completed_at AS completedAt
       FROM referral_transfer_requests
       WHERE user_id = ?
       ORDER BY created_at DESC LIMIT 50`,
      [req.userId]
    );
    res.json({
      transfers: (rows || []).map((r) => ({
        ...r,
        amount: Number(r.amount) || 0,
        reference: `RTR${String(r.id).padStart(6, '0')}`,
      })),
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch transfers' });
  }
});

/**
 * PATCH /api/user/me
 * Body: { name }
 * Updates authenticated user's name.
 */
router.patch('/me', requireAuth, async (req, res) => {
  try {
    const { name } = req.body || {};
    const trimmed = typeof name === 'string' ? name.trim() : '';
    if (!trimmed) {
      return res.status(400).json({ error: 'Name is required' });
    }
    await query('UPDATE users SET name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [trimmed, req.userId]);
    res.json({ message: 'Profile updated successfully' });
  } catch (err) {
    console.error('[user/me PATCH]', err);
    res.status(500).json({ error: err.message || 'Failed to update profile' });
  }
});

function unlinkAvatarIfLocal(urlPath) {
  if (!urlPath || typeof urlPath !== 'string') return;
  if (!urlPath.startsWith('/uploads/avatars/')) return;
  const abs = path.join(UPLOADS_DIR, urlPath.replace(/^\/uploads\//, ''));
  try {
    if (fs.existsSync(abs)) fs.unlinkSync(abs);
  } catch {
    /* ignore */
  }
}

/**
 * POST /api/user/me/profile-picture
 * multipart field: photo
 */
router.post('/me/profile-picture', requireAuth, (req, res) => {
  avatarUpload.single('photo')(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message || 'Upload failed' });
    try {
      if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
      const profilePicture = `/uploads/avatars/${req.file.filename}`;
      const prev = await query('SELECT profile_picture AS profilePicture FROM users WHERE id = ?', [req.userId]);
      unlinkAvatarIfLocal(prev?.[0]?.profilePicture);
      await query(
        'UPDATE users SET profile_picture = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [profilePicture, req.userId]
      );
      const rows = await query(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [req.userId]);
      res.json({ profilePicture, user: rows[0] || null });
    } catch (e) {
      console.error('[user/me/profile-picture POST]', e);
      res.status(500).json({ error: e.message || 'Failed to save photo' });
    }
  });
});

/**
 * DELETE /api/user/me/profile-picture
 */
router.delete('/me/profile-picture', requireAuth, async (req, res) => {
  try {
    const prev = await query('SELECT profile_picture AS profilePicture FROM users WHERE id = ?', [req.userId]);
    unlinkAvatarIfLocal(prev?.[0]?.profilePicture);
    await query(
      'UPDATE users SET profile_picture = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [req.userId]
    );
    const rows = await query(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [req.userId]);
    res.json({ profilePicture: null, user: rows[0] || null });
  } catch (e) {
    console.error('[user/me/profile-picture DELETE]', e);
    res.status(500).json({ error: e.message || 'Failed to remove photo' });
  }
});

/**
 * PATCH /api/user/portfolio-settings
 * Body: { pnlMode: 'open' | 'day' }
 */
router.patch('/portfolio-settings', requireAuth, async (req, res) => {
  try {
    const { pnlMode } = req.body || {};
    if (pnlMode !== 'open' && pnlMode !== 'day') {
      return res.status(400).json({ error: "pnlMode must be 'open' or 'day'" });
    }
    const saved = await setUserPnlMode(req.userId, pnlMode);
    res.json({ pnlMode: saved });
  } catch (err) {
    console.error('[user/portfolio-settings]', err);
    res.status(500).json({ error: 'Failed to save portfolio settings' });
  }
});

/**
 * POST /api/user/change-password
 * Body: { currentPassword, newPassword }
 */
router.post('/change-password', requireAuth, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters' });
    }
    const rows = await query('SELECT id, password_hash FROM users WHERE id = ?', [req.userId]);
    if (!rows[0]) return res.status(404).json({ error: 'User not found' });
    const match = await bcrypt.compare(currentPassword, rows[0].password_hash);
    if (!match) return res.status(401).json({ error: 'Current password is incorrect' });
    const hash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    await query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, req.userId]);
    res.json({ message: 'Password updated successfully' });
  } catch (err) {
    console.error('[user/change-password]', err);
    res.status(500).json({ error: err.message || 'Failed to change password' });
  }
});

const MPIN_RE = /^\d{4}$/;
const mpinFailMap = new Map(); // userId -> { count, lockedUntil }

function assertMpinNotLocked(userId) {
  const row = mpinFailMap.get(userId);
  if (!row?.lockedUntil) return null;
  if (Date.now() < row.lockedUntil) {
    const secs = Math.ceil((row.lockedUntil - Date.now()) / 1000);
    return `Too many attempts. Try again in ${secs}s`;
  }
  mpinFailMap.delete(userId);
  return null;
}

function recordMpinFail(userId) {
  const prev = mpinFailMap.get(userId) || { count: 0, lockedUntil: 0 };
  const count = prev.count + 1;
  const lockedUntil = count >= 5 ? Date.now() + 60_000 : 0;
  mpinFailMap.set(userId, { count: lockedUntil ? 0 : count, lockedUntil });
  return lockedUntil
    ? 'Too many attempts. Try again in 60s'
    : `Incorrect MPIN (${5 - count} left)`;
}

function clearMpinFails(userId) {
  mpinFailMap.delete(userId);
}

/**
 * POST /api/user/mpin/set
 * Body: { mpin, currentMpin? } — currentMpin required when changing an existing MPIN
 */
router.post('/mpin/set', requireAuth, async (req, res) => {
  try {
    const { mpin, currentMpin } = req.body || {};
    if (!MPIN_RE.test(String(mpin || ''))) {
      return res.status(400).json({ error: 'MPIN must be exactly 4 digits' });
    }
    const rows = await query('SELECT id, mpin_hash FROM users WHERE id = ?', [req.userId]);
    if (!rows[0]) return res.status(404).json({ error: 'User not found' });
    if (rows[0].mpin_hash) {
      if (!MPIN_RE.test(String(currentMpin || ''))) {
        return res.status(400).json({ error: 'Current MPIN is required to change it' });
      }
      const ok = await bcrypt.compare(String(currentMpin), rows[0].mpin_hash);
      if (!ok) return res.status(401).json({ error: 'Current MPIN is incorrect' });
    }
    const hash = await bcrypt.hash(String(mpin), SALT_ROUNDS);
    await query('UPDATE users SET mpin_hash = ? WHERE id = ?', [hash, req.userId]);
    clearMpinFails(req.userId);
    res.json({ message: 'MPIN saved', hasMpin: true });
  } catch (err) {
    console.error('[user/mpin/set]', err);
    res.status(500).json({ error: err.message || 'Failed to save MPIN' });
  }
});

/**
 * POST /api/user/mpin/verify
 * Body: { mpin }
 */
router.post('/mpin/verify', requireAuth, async (req, res) => {
  try {
    const lockedMsg = assertMpinNotLocked(req.userId);
    if (lockedMsg) return res.status(429).json({ error: lockedMsg });

    const { mpin } = req.body || {};
    if (!MPIN_RE.test(String(mpin || ''))) {
      return res.status(400).json({ error: 'MPIN must be exactly 4 digits' });
    }
    const rows = await query('SELECT id, mpin_hash FROM users WHERE id = ?', [req.userId]);
    if (!rows[0]) return res.status(404).json({ error: 'User not found' });
    if (!rows[0].mpin_hash) {
      return res.status(400).json({ error: 'MPIN is not set' });
    }
    const ok = await bcrypt.compare(String(mpin), rows[0].mpin_hash);
    if (!ok) {
      return res.status(401).json({ error: recordMpinFail(req.userId) });
    }
    clearMpinFails(req.userId);
    res.json({ ok: true });
  } catch (err) {
    console.error('[user/mpin/verify]', err);
    res.status(500).json({ error: err.message || 'Failed to verify MPIN' });
  }
});

/**
 * POST /api/user/mpin/remove
 * Body: { mpin, password }
 */
router.post('/mpin/remove', requireAuth, async (req, res) => {
  try {
    const { mpin, password } = req.body || {};
    if (!MPIN_RE.test(String(mpin || ''))) {
      return res.status(400).json({ error: 'MPIN must be exactly 4 digits' });
    }
    if (!password) {
      return res.status(400).json({ error: 'Password is required' });
    }
    const rows = await query('SELECT id, password_hash, mpin_hash FROM users WHERE id = ?', [req.userId]);
    if (!rows[0]) return res.status(404).json({ error: 'User not found' });
    if (!rows[0].mpin_hash) {
      return res.status(400).json({ error: 'MPIN is not set' });
    }
    const pinOk = await bcrypt.compare(String(mpin), rows[0].mpin_hash);
    if (!pinOk) return res.status(401).json({ error: 'MPIN is incorrect' });
    const passOk = await bcrypt.compare(String(password), rows[0].password_hash);
    if (!passOk) return res.status(401).json({ error: 'Password is incorrect' });
    await query('UPDATE users SET mpin_hash = NULL WHERE id = ?', [req.userId]);
    clearMpinFails(req.userId);
    res.json({ message: 'MPIN removed', hasMpin: false });
  } catch (err) {
    console.error('[user/mpin/remove]', err);
    res.status(500).json({ error: err.message || 'Failed to remove MPIN' });
  }
});

/**
 * GET /api/user/kyc-status
 * Returns user's KYC status: none | pending | verified
 */
router.get('/kyc-status', requireAuth, async (req, res) => {
  try {
    if (await isPaperMode()) {
      return res.json({ status: 'none', paper_mode: true });
    }
    const [userRow] = await query('SELECT kyc_status FROM users WHERE id = ?', [req.userId]);
    if (!userRow) return res.status(404).json({ error: 'User not found' });
    const kycStatus = Number(userRow.kyc_status) || 0;
    if (kycStatus === 1) {
      return res.json({ status: 'verified' });
    }
    const [kycRow] = await query(
      'SELECT full_name AS fullName, status, created_at AS createdAt FROM kyc_requests WHERE user_id = ? ORDER BY id DESC LIMIT 1',
      [req.userId]
    );
    if (!kycRow) return res.json({ status: 'none' });
    if (kycRow.status === 'pending') {
      return res.json({ status: 'pending', fullName: kycRow.fullName, createdAt: kycRow.createdAt });
    }
    return res.json({ status: 'none' });
  } catch (err) {
    console.error('[user/kyc-status]', err);
    res.status(500).json({ error: 'Failed to fetch KYC status' });
  }
});

/**
 * POST /api/user/kyc-submit
 * Multipart: name, aadhaarFront, aadhaarBack, pan, selfie
 * Submits KYC documents for verification.
 */
router.post('/kyc-submit', requireAuth, async (req, res) => {
  if (await isPaperMode()) {
    return res.status(400).json({ error: 'KYC is not required in paper trading mode.' });
  }
  kycUpload.fields([
    { name: 'aadhaarFront', maxCount: 1 },
    { name: 'aadhaarBack', maxCount: 1 },
    { name: 'pan', maxCount: 1 },
    { name: 'selfie', maxCount: 1 },
  ])(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message || 'Upload failed' });
    const fullName = String((req.body && req.body.name) || '').trim();
    const files = req.files || {};
    const aadhaarFront = Array.isArray(files.aadhaarFront) ? files.aadhaarFront[0] : files.aadhaarFront;
    const aadhaarBack = Array.isArray(files.aadhaarBack) ? files.aadhaarBack[0] : files.aadhaarBack;
    const pan = Array.isArray(files.pan) ? files.pan[0] : files.pan;
    const selfie = Array.isArray(files.selfie) ? files.selfie[0] : files.selfie;
    if (!fullName) return res.status(400).json({ error: 'Full name is required' });
    if (!aadhaarFront || !aadhaarFront.filename) return res.status(400).json({ error: 'Aadhaar front image is required' });
    if (!aadhaarBack || !aadhaarBack.filename) return res.status(400).json({ error: 'Aadhaar back image is required' });
    if (!pan || !pan.filename) return res.status(400).json({ error: 'PAN image is required' });
    if (!selfie || !selfie.filename) return res.status(400).json({ error: 'Selfie image is required' });

    const aadhaarFrontUrl = `/uploads/kyc/${aadhaarFront.filename}`;
    const aadhaarBackUrl = `/uploads/kyc/${aadhaarBack.filename}`;
    const panUrl = `/uploads/kyc/${pan.filename}`;
    const selfieUrl = `/uploads/kyc/${selfie.filename}`;

    try {
      await query(
        `INSERT INTO kyc_requests (user_id, full_name, aadhaar_front_url, aadhaar_back_url, pan_url, selfie_url, status)
         VALUES (?, ?, ?, ?, ?, ?, 'pending')
         ON DUPLICATE KEY UPDATE
           full_name = VALUES(full_name),
           aadhaar_front_url = VALUES(aadhaar_front_url),
           aadhaar_back_url = VALUES(aadhaar_back_url),
           pan_url = VALUES(pan_url),
           selfie_url = VALUES(selfie_url),
           status = 'pending',
           verified_at = NULL,
           verified_by = NULL`,
        [req.userId, fullName, aadhaarFrontUrl, aadhaarBackUrl, panUrl, selfieUrl]
      );
      res.json({ ok: true, status: 'pending', message: 'KYC submitted. Under approval.' });
    } catch (e) {
      console.error('[user/kyc-submit]', e);
      res.status(500).json({ error: e.message || 'Failed to submit KYC' });
    }
  });
});

/**
 * POST /api/user/wallet/transfer
 * Disabled — app uses a single main balance.
 */
router.post('/wallet/transfer', requireAuth, async (req, res) => {
  return res.status(400).json({ error: 'Wallet transfers are disabled. The app uses a single main balance.' });
});

/**
 * POST /api/user/stocks/buy
 * Body: { instrumentId, quantity, price }
 * Validates stocks_balance >= quantity*price, deducts from stocks_balance,
 * inserts into stock_orders, returns { ok, order }.
 */
router.post('/stocks/buy', requireAuth, requirePaperPremium, async (req, res) => {
  try {
    const { instrumentId, usStockInstrumentId, quantity } = req.body || {};
    const userId = req.userId;
    const qty = Number(quantity);

    if (usStockInstrumentId) {
      const usId = Number(usStockInstrumentId);
      if (!Number.isFinite(usId) || usId <= 0) {
        return res.status(400).json({ error: 'Invalid US stock instrument' });
      }
      if (qty == null) {
        return res.status(400).json({ error: 'usStockInstrumentId and quantity are required' });
      }
      if (!Number.isInteger(qty) || qty <= 0) {
        return res.status(400).json({ error: 'quantity must be a positive integer' });
      }

      const usMarket = await checkMarketAccess('us_stocks', 'open');
      if (!usMarket.canOpen) {
        return res.status(400).json({ error: usMarket.message || 'US Stocks market is closed for new trades.' });
      }

      const instRows = await query(
        'SELECT id, name, symbol, min_lots AS minLots, spread_deviation AS spreadDeviation FROM us_stocks_instruments WHERE id = ? AND is_active = 1',
        [usId]
      );
      if (!instRows?.length) {
        return res.status(400).json({ error: 'Invalid US stock instrument' });
      }
      try {
        await assertInstrumentAllowed(req.userId, 'us_stocks', usId);
      } catch (e) {
        return res.status(e.status || 403).json({ error: e.message, code: e.code });
      }
      const usInst = instRows[0];
      const minQty = Math.max(1, Number(usInst.minLots) || 1);
      if (qty < minQty) {
        return res.status(400).json({ error: `Minimum buy quantity is ${minQty} shares` });
      }

      const token = toLtpToken('stocks', usInst.symbol);
      const exec = resolveMarketOrderPrice({
        instrumentToken: token,
        spreadDeviation: usInst.spreadDeviation ?? 0,
        side: 'BUY',
      });
      if (!exec.ok) return res.status(400).json({ error: exec.error });
      const prc = exec.price;

      const conn = await getConnection();
      try {
        await conn.beginTransaction();
        await executeUsStockBuy(conn, {
          userId,
          usStockInstrumentId: usId,
          quantity: qty,
          price: prc,
          instrumentName: usInst.name || 'US Stock',
        });
        await conn.commit();
        return res.status(201).json({ ok: true });
      } catch (err) {
        await conn.rollback();
        if (err.status) {
          const body = { error: err.message };
          if (err.available_balance != null) {
            body.available_balance = err.available_balance;
            body.margin_available = err.margin_available;
            body.required = err.required;
          }
          return res.status(err.status).json(body);
        }
        throw err;
      } finally {
        conn.release();
      }
    }

    const marketCheck = await isMarketOpenForEquity();
    if (!marketCheck.allowed) {
      return res.status(400).json({ error: marketCheck.message || 'Market is closed. Trading is disabled outside market hours.' });
    }

    if (!instrumentId || quantity == null) {
      return res.status(400).json({ error: 'instrumentId and quantity are required' });
    }
    const stockId = Number(instrumentId);
    if (!Number.isFinite(stockId) || stockId <= 0) {
      return res.status(400).json({ error: 'Invalid instrument' });
    }
    if (!Number.isInteger(qty) || qty <= 0) {
      return res.status(400).json({ error: 'quantity must be a positive integer' });
    }

    const preInst = await query(
      'SELECT id, name, min_qty AS minQty, instrument_token AS instrumentToken, spread_deviation AS spreadDeviation FROM instruments WHERE id = ?',
      [stockId]
    );
    if (!preInst?.length) {
      return res.status(400).json({ error: 'Invalid instrument' });
    }
    try {
      await assertInstrumentAllowed(req.userId, 'stocks', stockId);
    } catch (e) {
      return res.status(e.status || 403).json({ error: e.message, code: e.code });
    }
    const preInstrument = preInst[0];
    const exec = resolveMarketOrderPrice({
      instrumentToken: preInstrument.instrumentToken,
      spreadDeviation: preInstrument.spreadDeviation ?? 0,
      side: 'BUY',
    });
    if (!exec.ok) return res.status(400).json({ error: exec.error });
    const prc = exec.price;

    const conn = await getConnection();
    try {
      await conn.beginTransaction();

      const [instrumentRows] = await conn.execute(
        'SELECT id, name, min_qty AS minQty FROM instruments WHERE id = ?',
        [instrumentId]
      );
      if (!instrumentRows.length) {
        await conn.rollback();
        return res.status(400).json({ error: 'Invalid instrument' });
      }
      const minQty = Math.max(1, Number(instrumentRows[0].minQty) || 1);
      if (qty < minQty) {
        await conn.rollback();
        return res.status(400).json({ error: `Minimum buy quantity is ${minQty} shares` });
      }
      const instrumentName = instrumentRows[0].name || 'Stock';

      let result;
      try {
        result = await executeIndianStockBuy(conn, {
          userId,
          instrumentId,
          quantity: qty,
          price: prc,
          instrumentName,
        });
      } catch (e) {
        await conn.rollback();
        return res.status(e.status || 400).json({
          error: e.message,
          available_balance: e.available_balance ?? e.available,
          margin_available: e.margin_available ?? e.available,
          required: e.required,
          leverage: e.leverage,
          code: e.code,
          waitSecondsRemaining: e.waitSecondsRemaining,
          loss_limit: e.loss_limit,
          loss: e.loss,
        });
      }

      if (result.exitedQty > 0) {
        await conn.commit();
        return res.status(200).json({
          ok: true,
          exitedQty: result.exitedQty,
          openedQty: result.openedQty,
          pnl: result.pnl,
          positionId: result.positionId,
        });
      }

      await conn.commit();

      const [posRows] = await conn.execute(
        `SELECT id, user_id AS userId, instrument_id AS instrumentId, quantity, avg_price AS avgPrice, status, updated_at AS updatedAt
         FROM stock_positions WHERE user_id = ? AND instrument_id = ? AND status = 'open'`,
        [userId, instrumentId]
      );
      const position = posRows[0];
      if (position) {
        position.quantity = Number(position.quantity);
        position.avgPrice = Number(position.avgPrice);
      }

      res.status(201).json({ ok: true, position });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('[user/stocks/buy]', err);
    res.status(500).json({ error: err.message || 'Failed to place order' });
  }
});

/**
 * POST /api/user/stocks/sell
 * Exit long and/or open short. Short uses stock leverage (LTP × qty ÷ leverage).
 */
router.post('/stocks/sell', requireAuth, requirePaperPremium, async (req, res) => {
  try {
    const { instrumentId, usStockInstrumentId, quantity } = req.body || {};
    const userId = req.userId;
    const qty = Math.floor(Number(quantity));

    if (usStockInstrumentId) {
      if (qty == null) {
        return res.status(400).json({ error: 'usStockInstrumentId and quantity are required' });
      }
      if (!Number.isInteger(qty) || qty <= 0) {
        return res.status(400).json({ error: 'quantity must be a positive integer' });
      }

      const longRows = await query(
        `SELECT quantity FROM us_stock_positions
         WHERE user_id = ? AND us_stock_instrument_id = ? AND status = 'open' AND side = 'BUY' LIMIT 1`,
        [userId, usStockInstrumentId]
      );
      const longQty = longRows?.[0] ? Number(longRows[0].quantity) || 0 : 0;
      const sellGate = await assertSellAllowedDuringSession('us_stocks', { longQty, sellQty: qty });
      if (!sellGate.ok) {
        return res.status(400).json({ error: sellGate.message || 'US Stocks market is closed.' });
      }

      const usInstRows = await query(
        'SELECT symbol, spread_deviation AS spreadDeviation FROM us_stocks_instruments WHERE id = ? AND is_active = 1',
        [usStockInstrumentId]
      );
      if (!usInstRows?.length) {
        return res.status(400).json({ error: 'Invalid US stock instrument' });
      }
      const exec = resolveMarketOrderPrice({
        instrumentToken: toLtpToken('stocks', usInstRows[0].symbol),
        spreadDeviation: usInstRows[0].spreadDeviation ?? 0,
        side: 'SELL',
      });
      if (!exec.ok) return res.status(400).json({ error: exec.error });
      const prc = exec.price;

      const conn = await getConnection();
      try {
        await conn.beginTransaction();
        const result = await executeUsStockSell(conn, {
          userId,
          usStockInstrumentId,
          quantity: qty,
          price: prc,
          instrumentName: usInstRows[0].symbol || 'US Stock',
        });
        await conn.commit();
        return res.status(200).json({ ok: true, ...result });
      } catch (err) {
        await conn.rollback();
        if (err.status) return res.status(err.status).json({ error: err.message });
        throw err;
      } finally {
        conn.release();
      }
    }

    const longRows = await query(
      `SELECT quantity FROM stock_positions
       WHERE user_id = ? AND instrument_id = ? AND status = 'open' AND side = 'BUY' LIMIT 1`,
      [userId, instrumentId]
    );
    const longQty = longRows?.[0] ? Number(longRows[0].quantity) || 0 : 0;
    const sellGate = await assertSellAllowedDuringSession('equity', { longQty, sellQty: qty });
    if (!sellGate.ok) {
      return res.status(400).json({ error: sellGate.message || 'Market is closed. Trading is disabled outside market hours.' });
    }

    if (!instrumentId || quantity == null) {
      return res.status(400).json({ error: 'instrumentId and quantity are required' });
    }
    if (!Number.isInteger(qty) || qty <= 0) {
      return res.status(400).json({ error: 'quantity must be a positive integer' });
    }

    const preInst = await query(
      'SELECT instrument_token AS instrumentToken, spread_deviation AS spreadDeviation FROM instruments WHERE id = ?',
      [instrumentId]
    );
    if (!preInst?.length) {
      return res.status(400).json({ error: 'Invalid instrument' });
    }
    const exec = resolveMarketOrderPrice({
      instrumentToken: preInst[0].instrumentToken,
      spreadDeviation: preInst[0].spreadDeviation ?? 0,
      side: 'SELL',
    });
    if (!exec.ok) return res.status(400).json({ error: exec.error });
    const prc = exec.price;

    const conn = await getConnection();
    try {
      await conn.beginTransaction();

      const [instrumentRows] = await conn.execute(
        'SELECT id, name FROM instruments WHERE id = ?',
        [instrumentId]
      );
      if (!instrumentRows.length) {
        await conn.rollback();
        return res.status(400).json({ error: 'Invalid instrument' });
      }
      const instrumentName = instrumentRows[0].name || 'Stock';

      const result = await executeIndianStockSell(conn, {
        userId,
        instrumentId,
        quantity: qty,
        price: prc,
        instrumentName,
      });

      await conn.commit();

      res.status(200).json({
        ok: true,
        exitedQty: result.exitedQty,
        openedShortQty: result.openedShortQty,
        pnl: result.pnl,
        leverage: result.leverage,
        marginUsed: result.marginUsed ?? 0,
      });
    } catch (err) {
      await conn.rollback();
      if (err.status) {
        const body = { error: err.message };
        if (err.loss_limit != null) {
          body.loss_limit = err.loss_limit;
          body.loss = err.loss;
        }
        if (err.code === 'POLICY_HOLD') {
          body.code = err.code;
          body.waitSecondsRemaining = err.waitSecondsRemaining;
        }
        if (err.available_balance != null) {
          body.available_balance = err.available_balance;
          body.margin_available = err.margin_available;
          body.required = err.required;
        }
        return res.status(err.status).json(body);
      }
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('[user/stocks/sell]', err);
    res.status(500).json({ error: err.message || 'Failed to place sell order' });
  }
});

/**
 * GET /api/user/options/hedge-check
 * Query: optionInstrumentId, strikeId, optionType
 * Returns whether opening CE/PE would violate the no-hedging rule.
 */
router.get('/options/hedge-check', requireAuth, async (req, res) => {
  try {
    const optionInstrumentId = Number(req.query.optionInstrumentId);
    const strikeId = Number(req.query.strikeId);
    const optionType = String(req.query.optionType || '').toUpperCase();
    if (!optionInstrumentId || !strikeId || !optionType) {
      return res.status(400).json({ error: 'optionInstrumentId, strikeId, and optionType are required' });
    }
    const conflict = await findOptionHedgeConflict(req.userId, {
      optionInstrumentId,
      strikeId,
      optionType,
    });
    if (!conflict) {
      return res.json({ blocked: false, message: null });
    }
    return res.json({
      blocked: true,
      code: 'OPTION_HEDGE_BLOCKED',
      message: hedgeBlockMessage({
        optionType: conflict.optionType,
        oppositeType: conflict.oppositeType,
        displayName: conflict.conflicting?.displayName,
        expiryDate: conflict.expiryDate,
      }),
      conflict,
    });
  } catch (err) {
    console.error('[user/options/hedge-check]', err);
    res.status(500).json({ error: 'Failed to check hedge status' });
  }
});

/**
 * POST /api/user/options/buy
 * Body: { instrumentToken, displayName, optionInstrumentId, strikeId, strikePrice, optionType, lots, price }
 * Price = LTP for market order. Brokerage from app_settings.brokerage_amount.
 * Creates or adds to option position. Deducts (lots * lot_size * price) + brokerage from options_balance.
 */
router.post('/options/buy', requireAuth, requirePaperPremium, async (req, res) => {
  try {
    const {
      instrumentToken,
      displayName,
      optionInstrumentId,
      strikeId,
      strikePrice,
      optionType,
      lots,
      price,
    } = req.body || {};
    const userId = req.userId;

    const isNonStrike = isLeveragedNonStrikeOptionType(optionType);
    if (!instrumentToken || !displayName || !optionInstrumentId || !optionType || (!isNonStrike && (!strikeId || strikePrice == null))) {
      return res.status(400).json({ error: 'instrumentToken, displayName, optionInstrumentId, optionType are required, and strikeId/strikePrice are required for options' });
    }

    const marketCheck = await isMarketOpenForOptionInstrument(optionInstrumentId);
    if (!marketCheck.allowed) {
      scheduleOrderAttemptLog(userId, {
        segment: 'options', action: 'buy', reasonCode: 'market_closed',
        reasonMessage: marketCheck.message, instrumentName: displayName,
      });
      return res.status(400).json({ error: marketCheck.message || 'Market is closed. Trading is disabled outside market hours.' });
    }

    let lotsNum;
    try {
      lotsNum = assertValidLots(lots);
    } catch (e) {
      return res.status(e.status || 400).json({ error: e.message });
    }
    const instRows = await query(
      'SELECT id, lot_size AS lotSize, option_lot_size AS optionLotSize, future_lot_size AS futureLotSize, min_lots AS minLots, is_mcx AS isMcx, is_future AS isFuture, spread_deviation AS spreadDeviation, option_spread_percent AS optionSpreadPercent, option_spread_cap_rs AS optionSpreadCapRs, leverage_intraday AS leverageIntraday, leverage_carry AS leverageCarry FROM option_instruments WHERE id = ?',
      [optionInstrumentId]
    );
    if (!instRows || instRows.length === 0) {
      return res.status(400).json({ error: 'Invalid option instrument' });
    }
    try {
      await assertInstrumentAllowed(
        req.userId,
        resolveInstrumentMarket(instRows[0]),
        optionInstrumentId
      );
    } catch (e) {
      return res.status(e.status || 403).json({ error: e.message, code: e.code });
    }
    try {
      await assertNoOptionHedgeConflict(req.userId, {
        optionInstrumentId,
        strikeId,
        optionType,
      });
    } catch (e) {
      scheduleOrderAttemptLog(userId, {
        segment: 'options', action: 'buy', reasonCode: 'hedge_blocked',
        reasonMessage: e.message, instrumentName: displayName,
      });
      return res.status(e.status || 403).json({ error: e.message, code: e.code || 'OPTION_HEDGE_BLOCKED' });
    }

    const token = String(instrumentToken).trim();
    const exec = resolveMarketOrderPrice({
      instrumentToken: token,
      spreadDeviation: instRows[0].spreadDeviation ?? 0,
      side: 'BUY',
      optionType,
      strikeId,
      isMcx: !!instRows[0].isMcx,
      optionInstrument: instRows[0],
    });
    if (!exec.ok) {
      scheduleOrderAttemptLog(userId, {
        segment: 'options', action: 'buy', reasonCode: 'price_unavailable',
        reasonMessage: exec.error, instrumentName: displayName,
      });
      return res.status(400).json({ error: exec.error });
    }
    const priceNum = exec.price;

    const lotSize = resolveOptionInstrumentLotSize(instRows[0], optionType);
    const minLots = resolveMinOpenLots(instRows[0].minLots);
    const segment = resolveTradingSegment({
      isMcx: !!instRows[0].isMcx,
      isFuture: !!instRows[0].isFuture,
      optionType,
    });

    const conn = await getConnection();
    try {
      await conn.beginTransaction();
      await assertLimitGttEnabled(userId, conn, { lock: true });

      const paper = await isPaperMode();
      const balCol = tradingBalanceColumn(paper);
      const [users] = await conn.execute(
        `SELECT id, ${balCol} AS balance FROM users WHERE id = ? FOR UPDATE`,
        [userId]
      );
      const user = users[0];
      if (!user) {
        await conn.rollback();
        return res.status(404).json({ error: 'User not found' });
      }

      const tradingBalance = Number(user.balance);

      const netting = await isPositionNettingEnabled(segment);
      let closeLots = 0;
      let openLots = lotsNum;
      let closeResult = null;
      if (netting) {
        const opposite = await findOppositeOptionPosition(conn, userId, token, 'BUY');
        ({ closeLots, openLots } = splitNettingLots(lotsNum, opposite ? Number(opposite.lots) : 0));
        if (closeLots > 0) {
          closeResult = await closeOptionPosition(conn, {
            positionId: opposite.id,
            userId,
            lots: closeLots,
            price: priceNum,
          });
        }
      }

      if (openLots <= 0) {
        await conn.commit();
        return res.status(200).json({
          ok: true,
          exitedLots: closeLots,
          openedLots: 0,
          closed: true,
          pnl: closeResult?.pnl ?? 0,
        });
      }

      if (openLots < minLots - 1e-6) {
        await conn.rollback();
        return res.status(400).json({ error: `Minimum buy quantity is ${minLots} lots` });
      }

      try {
        await assertScriptLotLimit(
          userId,
          resolveInstrumentMarket(instRows[0]),
          optionInstrumentId,
          openLots,
          { conn }
        );
      } catch (e) {
        await conn.rollback();
        scheduleOrderAttemptLog(userId, {
          segment: 'options', action: 'buy', reasonCode: 'lot_limit',
          reasonMessage: e.message, instrumentName: displayName, requestedQty: openLots,
        });
        return res.status(e.status || 400).json({
          error: e.message,
          code: e.code,
          maxLots: e.maxLots,
          openLots: e.openLots,
          remainingLots: e.remainingLots,
        });
      }

      const openTurnover = openLots * lotSize * priceNum;
      const openCharges = await calculateOptionTransactionCharges(openTurnover, 'buy', { userId, segment });
      const { marginPortion, totalRequired, leverage } = await computeBuyMarginRequirement({
        grossExposure: openTurnover,
        segment,
        userId,
        charges: openCharges.total,
        instrument: instRows[0],
        optionType,
      });

      let buyMarginResult;
      try {
        buyMarginResult = await assertMarginAvailableForTrade(conn, userId, {
          marginRequired: marginPortion,
          charges: openCharges.total,
          mainBalance: tradingBalance,
        });
      } catch (e) {
        await conn.rollback();
        return res.status(e.status || 400).json({
          error: e.message,
          available_balance: e.available_balance ?? e.available,
          margin_available: e.margin_available ?? e.available,
          required: e.required,
          leverage,
        });
      }

      const [existing] = await conn.execute(
        `SELECT id, lots, avg_price AS avgPrice, brokerage FROM option_positions
         WHERE user_id = ? AND instrument_token = ? AND status = 'open' AND side = 'BUY'`,
        [userId, token]
      );

      if (existing.length > 0) {
        const pos = existing[0];
        const oldLots = Number(pos.lots);
        const oldAvg = Number(pos.avgPrice);
        const oldBrokerage = Number(pos.brokerage) || 0;
        const oldTotalQty = oldLots * lotSize;
        const newQty = openLots * lotSize;
        const newAvgPrice = (oldTotalQty * oldAvg + newQty * priceNum) / (oldTotalQty + newQty);
        const newLots = oldLots + openLots;
        const newBrokerage = oldBrokerage + openCharges.brokerage;

        await conn.execute(
          `UPDATE option_positions SET lots = ?, avg_price = ?, brokerage = ?, margin_used = margin_used + ?, last_added_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [newLots, newAvgPrice, newBrokerage, marginPortion, pos.id]
        );
        await recordPositionBonusMargin(conn, 'option_positions', pos.id, buyMarginResult.bonus_used, 'add');

        if (openCharges.total > 0) {
          await conn.execute(
            `UPDATE users SET ${balCol} = ${balCol} - ? WHERE id = ?`,
            [openCharges.total, userId]
          );
        }
        await creditDistributorFromCharges(conn, userId, openCharges, { paper });

        await conn.execute(
          `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
           VALUES (?, 'option_buy', ?, ?, ?, 'option_position', ?)`,
          [
            userId,
            closeLots > 0 ? 'Option buy (exit + add)' : 'Option buy (add)',
            closeLots > 0
              ? `Exited ${closeLots} lot(s) short, bought ${openLots} lot(s) of ${displayName} @ ₹${priceNum.toFixed(2)} (${leverage}x, margin ₹${marginPortion.toFixed(2)})`
              : `Added ${openLots} lot(s) of ${displayName} @ ₹${priceNum.toFixed(2)} (${leverage}x, margin ₹${marginPortion.toFixed(2)})`,
            -(openCharges.total),
            pos.id,
          ]
        );

        await conn.commit();

        const [updated] = await conn.execute(
          `SELECT id, instrument_token AS instrumentToken, display_name AS displayName, lots, lot_size AS lotSize,
                  avg_price AS avgPrice, brokerage, status, side, created_at AS createdAt, updated_at AS updatedAt
           FROM option_positions WHERE id = ?`,
          [pos.id]
        );
        const position = updated[0];
        if (position) {
          position.lots = Number(position.lots);
          position.lotSize = Number(position.lotSize);
          position.avgPrice = Number(position.avgPrice);
          position.brokerage = Number(position.brokerage);
        }
        return res.status(200).json({
          ok: true,
          position,
          added: true,
          exitedLots: closeLots,
          openedLots: openLots,
          pnl: closeResult?.pnl ?? 0,
        });
      }

      if (openCharges.total > 0) {
        await conn.execute(
          `UPDATE users SET ${balCol} = ${balCol} - ? WHERE id = ?`,
          [openCharges.total, userId]
        );
      }
      await creditDistributorFromCharges(conn, userId, openCharges, { paper });

      const [result] = await conn.execute(
        `INSERT INTO option_positions (user_id, instrument_token, display_name, option_instrument_id, strike_id, strike_price, option_type, side, lots, lot_size, avg_price, margin_used, product_type, brokerage, status, last_added_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'BUY', ?, ?, ?, ?, 'intraday', ?, 'open', CURRENT_TIMESTAMP)`,
        [
          userId,
          token,
          String(displayName).trim().slice(0, 255),
          optionInstrumentId,
          strikeId || null,
          strikePrice != null ? strikePrice : null,
          optionType,
          openLots,
          lotSize,
          priceNum,
          marginPortion,
          openCharges.brokerage,
        ]
      );
      const positionId = result.insertId;
      await recordPositionBonusMargin(conn, 'option_positions', positionId, buyMarginResult.bonus_used, 'set');

      await conn.execute(
        `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
         VALUES (?, 'option_buy', ?, ?, ?, 'option_position', ?)`,
        [
          userId,
          closeLots > 0 ? 'Option buy (exit + open)' : 'Option buy',
          closeLots > 0
            ? `Exited ${closeLots} lot(s) short, bought ${openLots} lot(s) of ${displayName} @ ₹${priceNum.toFixed(2)} (${leverage}x, margin ₹${marginPortion.toFixed(2)})`
            : `Bought ${openLots} lot(s) of ${displayName} @ ₹${priceNum.toFixed(2)} (${leverage}x, margin ₹${marginPortion.toFixed(2)})`,
          -(openCharges.total),
          positionId,
        ]
      );

      await conn.commit();

      const [newRows] = await conn.execute(
        `SELECT id, instrument_token AS instrumentToken, display_name AS displayName, lots, lot_size AS lotSize,
                avg_price AS avgPrice, brokerage, status, side, created_at AS createdAt, updated_at AS updatedAt
         FROM option_positions WHERE id = ?`,
        [positionId]
      );
      const position = newRows[0];
      if (position) {
        position.lots = Number(position.lots);
        position.lotSize = Number(position.lotSize);
        position.avgPrice = Number(position.avgPrice);
        position.brokerage = Number(position.brokerage);
      }
      return res.status(201).json({
        ok: true,
        position,
        exitedLots: closeLots,
        openedLots: openLots,
        pnl: closeResult?.pnl ?? 0,
      });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('[user/options/buy]', err);
    const msg = err.message || 'Failed to place order';
    if (err?.status === 400 || /margin|insufficient|balance/i.test(msg)) {
      scheduleOrderAttemptLog(req.userId, {
        segment: 'options',
        action: 'buy',
        reasonCode: /margin|insufficient/i.test(msg) ? 'insufficient_margin' : 'order_rejected',
        reasonMessage: msg,
        instrumentName: req.body?.displayName,
      });
    }
    res.status(err.status || 500).json({ error: msg });
  }
});

/**
 * POST /api/user/options/gtt
 * Places a GTT buy order. Validates leveraged margin at placement and liens/reserves funds until execution or cancel.
 * Stores in option_gtt_orders table with side='BUY'.
 */
router.post('/options/gtt', requireAuth, requirePaperPremium, requireLimitGttEnabled, async (req, res) => {
  try {
    const {
      instrumentToken,
      displayName,
      optionInstrumentId,
      strikeId,
      strikePrice,
      optionType,
      lots,
      triggerPrice,
    } = req.body || {};
    const userId = req.userId;

    const isNonStrike = isLeveragedNonStrikeOptionType(optionType);
    if (!instrumentToken || !displayName || !optionInstrumentId || !optionType || (!isNonStrike && (!strikeId || strikePrice == null))) {
      return res.status(400).json({ error: 'instrumentToken, displayName, optionInstrumentId, optionType are required, and strikeId/strikePrice are required for options' });
    }

    const marketCheck = await isMarketOpenForOptionInstrument(optionInstrumentId);
    if (!marketCheck.allowed) {
      return res.status(400).json({ error: marketCheck.message || 'Market is closed. Trading is disabled outside market hours.' });
    }
    let lotsNum;
    try {
      lotsNum = assertValidLots(lots);
    } catch (e) {
      return res.status(e.status || 400).json({ error: e.message });
    }
    const triggerPriceNum = Number(triggerPrice);

    if (triggerPriceNum <= 0 || !Number.isFinite(triggerPriceNum)) {
      return res.status(400).json({ error: 'triggerPrice must be a positive number' });
    }

    const instRows = await query(
      'SELECT id, lot_size AS lotSize, option_lot_size AS optionLotSize, future_lot_size AS futureLotSize, is_mcx AS isMcx, is_future AS isFuture, spread_deviation AS spreadDeviation, option_spread_percent AS optionSpreadPercent, option_spread_cap_rs AS optionSpreadCapRs, leverage_intraday AS leverageIntraday, leverage_carry AS leverageCarry FROM option_instruments WHERE id = ?',
      [optionInstrumentId]
    );
    if (!instRows || instRows.length === 0) {
      return res.status(400).json({ error: 'Invalid option instrument' });
    }
    try {
      await assertInstrumentAllowed(
        req.userId,
        resolveInstrumentMarket(instRows[0]),
        optionInstrumentId
      );
    } catch (e) {
      return res.status(e.status || 403).json({ error: e.message, code: e.code });
    }
    try {
      await assertNoOptionHedgeConflict(req.userId, {
        optionInstrumentId,
        strikeId,
        optionType,
      });
    } catch (e) {
      return res.status(e.status || 403).json({ error: e.message, code: e.code || 'OPTION_HEDGE_BLOCKED' });
    }
    try {
      await assertScriptLotLimit(
        req.userId,
        resolveInstrumentMarket(instRows[0]),
        optionInstrumentId,
        lotsNum
      );
    } catch (e) {
      return res.status(e.status || 400).json({
        error: e.message,
        code: e.code,
        maxLots: e.maxLots,
        openLots: e.openLots,
        remainingLots: e.remainingLots,
      });
    }
    const minOpenLots = resolveMinOpenLots(instRows[0].minLots);
    if (lotsNum < minOpenLots - 1e-6) {
      return res.status(400).json({ error: `Minimum buy quantity is ${minOpenLots} lots` });
    }
    const spreadDev = instRows[0].spreadDeviation ?? 0;

    const currentLtp = getTradePrice(instrumentToken, spreadDev, 'BUY', {
      optionType,
      strikeId,
      isMcx: !!instRows[0].isMcx,
      optionInstrument: instRows[0],
    });
    const ltpNum = currentLtp != null && !isNaN(Number(currentLtp)) ? Number(currentLtp) : null;
    if (ltpNum != null && triggerPriceNum >= ltpNum) {
      const ref = executablePriceLabelLower('BUY');
      return res.status(400).json({
        error: `Trigger price must be lower than current ${ref} for buy GTT orders.`,
        ltp: ltpNum,
        ask: ltpNum,
      });
    }
    if (ltpNum == null) {
      return res.status(400).json({ error: priceUnavailableError('BUY') });
    }

    const lotSize = resolveOptionInstrumentLotSize(instRows[0], optionType);
    const segment = resolveTradingSegment({
      isMcx: !!instRows[0].isMcx,
      isFuture: !!instRows[0].isFuture,
      optionType,
    });
    const turnover = lotsNum * lotSize * triggerPriceNum;
    const orderCharges = await calculateOptionTransactionCharges(turnover, 'buy', { userId, segment });
    const { marginPortion, totalRequired, leverage } = await computeBuyMarginRequirement({
      grossExposure: turnover,
      segment,
      userId: req.userId,
      charges: orderCharges.total,
      instrument: instRows[0],
      optionType,
    });

    const conn = await getConnection();
    try {
      await conn.beginTransaction();

      const paper = await isPaperMode();
      const balCol = tradingBalanceColumn(paper);
      const [users] = await conn.execute(
        `SELECT id, ${balCol} AS balance FROM users WHERE id = ? FOR UPDATE`,
        [userId]
      );
      const user = users[0];
      if (!user) {
        await conn.rollback();
        return res.status(404).json({ error: 'User not found' });
      }

      const tradingBalance = Number(user.balance);
      try {
        await assertMarginAvailableForTrade(conn, userId, {
          marginRequired: marginPortion,
          charges: orderCharges.total,
          mainBalance: tradingBalance,
          deductBonus: false,
        });
      } catch (e) {
        await conn.rollback();
        return res.status(e.status || 400).json({
          error: e.message,
          available_balance: e.available_balance ?? e.available,
          margin_available: e.margin_available ?? e.available,
          required: e.required,
          leverage,
        });
      }

      const token = String(instrumentToken).trim();
      const [result] = await conn.execute(
        `INSERT INTO option_gtt_orders (user_id, instrument_token, display_name, option_instrument_id, strike_id, strike_price, option_type, side, trigger_price, lots, lot_size, brokerage, total_amount, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'BUY', ?, ?, ?, ?, ?, 'pending')`,
        [
          userId,
          token,
          String(displayName).trim().slice(0, 255),
          optionInstrumentId,
          strikeId || null,
          strikePrice != null ? strikePrice : null,
          optionType,
          triggerPriceNum,
          lotsNum,
          lotSize,
          orderCharges.brokerage,
          totalRequired,
        ]
      );
      const gttId = result.insertId;

      // Margin+charges lien held via pending order total_amount until execution or cancel

      await conn.commit();

      const [newRows] = await conn.execute(
        `SELECT id, instrument_token AS instrumentToken, display_name AS displayName, trigger_price AS triggerPrice,
                lots, lot_size AS lotSize, brokerage, total_amount AS totalAmount, status, created_at AS createdAt
         FROM option_gtt_orders WHERE id = ?`,
        [gttId]
      );
      const gttOrder = newRows[0];
      if (gttOrder) {
        gttOrder.triggerPrice = Number(gttOrder.triggerPrice);
        gttOrder.lots = Number(gttOrder.lots);
        gttOrder.lotSize = Number(gttOrder.lotSize);
        gttOrder.brokerage = Number(gttOrder.brokerage);
        gttOrder.totalAmount = Number(gttOrder.totalAmount);
      }
      return res.status(201).json({ ok: true, gttOrder });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('[user/options/gtt]', err);
    res.status(err.status || 500).json({ error: err.message || 'Failed to place GTT order', code: err.code });
  }
});

/**
 * POST /api/user/options/gtt/sell-open
 * Limit sell to OPEN a short option/future position. Trigger must be above current bid.
 */
router.post('/options/gtt/sell-open', requireAuth, requirePaperPremium, requireLimitGttEnabled, async (req, res) => {
  try {
    const {
      instrumentToken,
      displayName,
      optionInstrumentId,
      strikeId,
      strikePrice,
      optionType,
      lots,
      triggerPrice,
    } = req.body || {};
    const userId = req.userId;

    const isNonStrike = isLeveragedNonStrikeOptionType(optionType);
    if (!instrumentToken || !displayName || !optionInstrumentId || !optionType || (!isNonStrike && (!strikeId || strikePrice == null))) {
      return res.status(400).json({ error: 'instrumentToken, displayName, optionInstrumentId, optionType are required, and strikeId/strikePrice are required for options' });
    }

    const marketCheck = await isMarketOpenForOptionInstrument(optionInstrumentId);
    if (!marketCheck.allowed) {
      return res.status(400).json({ error: marketCheck.message || 'Market is closed. Trading is disabled outside market hours.' });
    }
    let lotsNum;
    try {
      lotsNum = assertValidLots(lots);
    } catch (e) {
      return res.status(e.status || 400).json({ error: e.message });
    }
    const triggerPriceNum = Number(triggerPrice);
    if (triggerPriceNum <= 0 || !Number.isFinite(triggerPriceNum)) {
      return res.status(400).json({ error: 'triggerPrice must be a positive number' });
    }

    const instRows = await query(
      `SELECT id, lot_size AS lotSize, option_lot_size AS optionLotSize, future_lot_size AS futureLotSize,
              sell_margin_atm AS sellMarginAtm, is_mcx AS isMcx, is_future AS isFuture,
              spread_deviation AS spreadDeviation,
              option_spread_percent AS optionSpreadPercent, option_spread_cap_rs AS optionSpreadCapRs,
              leverage_intraday AS leverageIntraday, leverage_carry AS leverageCarry
       FROM option_instruments WHERE id = ?`,
      [optionInstrumentId]
    );
    if (!instRows || instRows.length === 0) {
      return res.status(400).json({ error: 'Invalid option instrument' });
    }
    try {
      await assertInstrumentAllowed(
        req.userId,
        resolveInstrumentMarket(instRows[0]),
        optionInstrumentId
      );
    } catch (e) {
      return res.status(e.status || 403).json({ error: e.message, code: e.code });
    }
    try {
      await assertNoOptionHedgeConflict(req.userId, {
        optionInstrumentId,
        strikeId,
        optionType,
      });
    } catch (e) {
      return res.status(e.status || 403).json({ error: e.message, code: e.code || 'OPTION_HEDGE_BLOCKED' });
    }
    try {
      await assertScriptLotLimit(
        req.userId,
        resolveInstrumentMarket(instRows[0]),
        optionInstrumentId,
        lotsNum
      );
    } catch (e) {
      return res.status(e.status || 400).json({
        error: e.message,
        code: e.code,
        maxLots: e.maxLots,
        openLots: e.openLots,
        remainingLots: e.remainingLots,
      });
    }
    const inst = instRows[0];
    const minOpenLots = resolveMinOpenLots(inst.minLots);
    if (lotsNum < minOpenLots - 1e-6) {
      return res.status(400).json({ error: `Minimum sell quantity is ${minOpenLots} lots` });
    }
    const effectiveOptionTypeEarly = resolveShortOptionType(optionType, inst);
    if (isFixedMarginOptionShort(effectiveOptionTypeEarly, inst)) {
      return res.status(400).json({
        error: 'Limit orders are disabled for option selling. Use market order to open a short.',
      });
    }
    const spreadDev = inst.spreadDeviation ?? 0;
    const currentBid = getTradePrice(instrumentToken, spreadDev, 'SELL', {
      optionType,
      strikeId,
      isMcx: !!inst.isMcx,
      optionInstrument: inst,
    });
    const bidNum = currentBid != null && !isNaN(Number(currentBid)) ? Number(currentBid) : null;
    if (bidNum == null) {
      return res.status(400).json({ error: priceUnavailableError('SELL') });
    }
    if (triggerPriceNum <= bidNum) {
      const ref = executablePriceLabelLower('SELL');
      return res.status(400).json({
        error: `Trigger price must be higher than current ${ref} for sell limit orders.`,
        ltp: bidNum,
        bid: bidNum,
      });
    }

    const lotSize = resolveOptionInstrumentLotSize(inst, optionType);
    const effectiveOptionType = resolveShortOptionType(optionType, inst);
    const segment = resolveTradingSegment({
      isMcx: !!inst.isMcx,
      isFuture: !!inst.isFuture,
      optionType: effectiveOptionType,
    });
    const turnover = lotsNum * lotSize * triggerPriceNum;
    const orderCharges = await calculateOptionTransactionCharges(turnover, 'sell', { userId, segment });
    const marginCalc = await computeOptionShortMarginRequirement({
      inst,
      optionType: effectiveOptionType,
      lots: lotsNum,
      price: triggerPriceNum,
      lotSize,
      chargesTotal: orderCharges.total,
      productType: 'intraday',
      userId: req.userId,
    });
    const { marginPortion, totalRequired, leverage, premiumCredit } = {
      marginPortion: marginCalc.marginPortion,
      totalRequired: marginCalc.totalRequired,
      leverage: marginCalc.leverage,
      premiumCredit: marginCalc.premium ?? 0,
    };

    const conn = await getConnection();
    try {
      await conn.beginTransaction();
      await assertLimitGttEnabled(userId, conn, { lock: true });
      const paper = await isPaperMode();
      const balCol = tradingBalanceColumn(paper);
      const [users] = await conn.execute(
        `SELECT id, ${balCol} AS balance FROM users WHERE id = ? FOR UPDATE`,
        [userId]
      );
      const user = users[0];
      if (!user) {
        await conn.rollback();
        return res.status(404).json({ error: 'User not found' });
      }
      try {
        await assertMarginAvailableForTrade(conn, userId, {
          marginRequired: marginPortion,
          charges: orderCharges.total,
          premiumCredit,
          mainBalance: Number(user.balance),
          deductBonus: false,
        });
      } catch (e) {
        await conn.rollback();
        return res.status(e.status || 400).json({
          error: e.message,
          available_balance: e.available_balance ?? e.available,
          margin_available: e.margin_available ?? e.available,
          required: e.required,
          leverage,
        });
      }

      const token = String(instrumentToken).trim();
      const [result] = await conn.execute(
        `INSERT INTO option_gtt_orders (user_id, instrument_token, display_name, option_instrument_id, strike_id, strike_price, option_type, side, trigger_price, lots, lot_size, brokerage, total_amount, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'SELL', ?, ?, ?, ?, ?, 'pending')`,
        [
          userId,
          token,
          String(displayName).trim().slice(0, 255),
          optionInstrumentId,
          strikeId || null,
          strikePrice != null ? strikePrice : null,
          optionType,
          triggerPriceNum,
          lotsNum,
          lotSize,
          orderCharges.brokerage,
          totalRequired,
        ]
      );
      await conn.commit();
      return res.status(201).json({
        ok: true,
        gttOrder: {
          id: result.insertId,
          side: 'SELL',
          triggerPrice: triggerPriceNum,
          lots: lotsNum,
          lotSize,
          totalAmount: totalRequired,
          status: 'pending',
        },
      });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('[user/options/gtt/sell-open]', err);
    res.status(err.status || 500).json({ error: err.message || 'Failed to place limit sell order', code: err.code });
  }
});

/**
 * POST /api/user/options/gtt/sell
 * Creates a SELL GTT order for exiting a bought option position.
 * Trigger price > LTP (sell when price goes up). Stop loss price < LTP (sell when price drops).
 * No balance deduction - just stores the order.
 */
router.post('/options/gtt/sell', requireAuth, requirePaperPremium, requireLimitGttEnabled, async (req, res) => {
  try {
    const {
      instrumentToken,
      displayName,
      optionInstrumentId,
      strikeId,
      strikePrice,
      optionType,
      lots,
      triggerPrice,
      stopLossPrice,
      positionId,
    } = req.body || {};
    const userId = req.userId;

    const isNonStrike = isLeveragedNonStrikeOptionType(optionType);
    if (!instrumentToken || !displayName || !optionInstrumentId || !optionType || (!isNonStrike && (!strikeId || strikePrice == null))) {
      return res.status(400).json({ error: 'instrumentToken, displayName, optionInstrumentId, optionType are required, and strikeId/strikePrice are required for options' });
    }

    const marketCheck = await isMarketOpenForOptionInstrument(optionInstrumentId, 'close');
    if (!marketCheck.canClose) {
      return res.status(400).json({ error: marketCheck.message || 'Market is closed. You cannot set SL/TP outside trading hours.' });
    }
    let lotsNum;
    try {
      lotsNum = assertValidLots(lots);
    } catch (e) {
      return res.status(e.status || 400).json({ error: e.message });
    }
    const hasTrigger = triggerPrice != null && triggerPrice !== '' && Number.isFinite(Number(triggerPrice));
    const hasStopLoss = stopLossPrice != null && stopLossPrice !== '' && Number.isFinite(Number(stopLossPrice));
    const triggerPriceNum = hasTrigger ? Number(triggerPrice) : null;
    const stopLossPriceNum = hasStopLoss ? Number(stopLossPrice) : null;

    if (!hasTrigger && !hasStopLoss) {
      return res.status(400).json({ error: 'At least one of triggerPrice or stopLossPrice is required' });
    }
    if (hasTrigger && (triggerPriceNum <= 0 || !Number.isFinite(triggerPriceNum))) {
      return res.status(400).json({ error: 'triggerPrice must be a positive number' });
    }
    if (hasStopLoss && (stopLossPriceNum <= 0 || !Number.isFinite(stopLossPriceNum))) {
      return res.status(400).json({ error: 'stopLossPrice must be a positive number' });
    }

    const instRows = await query(
      'SELECT id, lot_size AS lotSize, option_lot_size AS optionLotSize, future_lot_size AS futureLotSize, is_mcx AS isMcx, is_future AS isFuture, spread_deviation AS spreadDeviation, option_spread_percent AS optionSpreadPercent, option_spread_cap_rs AS optionSpreadCapRs, leverage_intraday AS leverageIntraday, leverage_carry AS leverageCarry FROM option_instruments WHERE id = ?',
      [optionInstrumentId]
    );
    if (!instRows || instRows.length === 0) {
      return res.status(400).json({ error: 'Invalid option instrument' });
    }
    try {
      await assertInstrumentAllowed(
        req.userId,
        resolveInstrumentMarket(instRows[0]),
        optionInstrumentId
      );
    } catch (e) {
      return res.status(e.status || 403).json({ error: e.message, code: e.code });
    }
    const spreadDev = instRows[0].spreadDeviation ?? 0;
    const lotSize = resolveOptionInstrumentLotSize(instRows[0], optionType);
    const positionSideReq = String(req.body?.positionSide || 'BUY').toUpperCase() === 'SELL' ? 'SELL' : 'BUY';

    // Soft availability check; side-specific TP/SL rules applied after position load
    const probeSide = positionSideReq === 'SELL' ? 'BUY' : 'SELL';
    const tradeCtx = { optionType, strikeId, isMcx: !!instRows[0].isMcx, optionInstrument: instRows[0] };
    const currentLtp = getTradePrice(instrumentToken, spreadDev, probeSide, tradeCtx);
    const ltpNum = currentLtp != null && !isNaN(Number(currentLtp)) ? Number(currentLtp) : null;
    if (ltpNum == null) {
      return res.status(400).json({ error: 'Price not available. Please try again when market is open.' });
    }

    const token = String(instrumentToken).trim();
    const positionIdNum = positionId != null && positionId !== '' ? Number(positionId) : null;
    let posRows;
    if (positionIdNum && !Number.isNaN(positionIdNum)) {
      posRows = await query(
        `SELECT id, lots, avg_price AS avgPrice, lot_size AS lotSize, side, created_at AS createdAt, last_added_at AS lastAddedAt
         FROM option_positions
         WHERE id = ? AND user_id = ? AND status = 'open' AND side = ?`,
        [positionIdNum, userId, positionSideReq]
      );
    } else {
      posRows = await query(
        `SELECT id, lots, avg_price AS avgPrice, lot_size AS lotSize, side, created_at AS createdAt, last_added_at AS lastAddedAt
         FROM option_positions
         WHERE user_id = ? AND instrument_token = ? AND status = 'open' AND side = ?
         ORDER BY created_at ASC
         LIMIT 1`,
        [userId, token, positionSideReq]
      );
    }
    if (!posRows?.length) {
      return res.status(400).json({
        error: positionSideReq === 'SELL'
          ? 'No open short position found for this instrument'
          : 'No open buy position found for this instrument',
      });
    }
    const openPos = posRows[0];
    const avgPrice = Number(openPos.avgPrice) || 0;
    const gttQty = lotsNum * lotSize;

    // Re-fetch reference price for side
    const refSide = positionSideReq === 'SELL' ? 'BUY' : 'SELL';
    const refPx = getTradePrice(instrumentToken, spreadDev, refSide, tradeCtx);
    const refNum = refPx != null && !isNaN(Number(refPx)) ? Number(refPx) : ltpNum;
    if (refNum == null) {
      return res.status(400).json({ error: 'Price not available. Please try again when market is open.' });
    }
    if (positionSideReq === 'BUY') {
      const bidRef = executablePriceLabelLower('SELL');
      if (hasTrigger && triggerPriceNum <= refNum) {
        return res.status(400).json({
          error: `Trigger price must be greater than current ${bidRef} for sell GTT orders.`,
          ltp: refNum,
          bid: refNum,
        });
      }
      if (hasStopLoss && stopLossPriceNum >= refNum) {
        return res.status(400).json({
          error: `Stop loss price must be lower than current ${bidRef}.`,
          ltp: refNum,
          bid: refNum,
        });
      }
    } else {
      const askRef = executablePriceLabelLower('BUY');
      if (hasTrigger && triggerPriceNum >= refNum) {
        return res.status(400).json({
          error: `Take-profit must be lower than current ${askRef} for short exits.`,
          ltp: refNum,
          ask: refNum,
        });
      }
      if (hasStopLoss && stopLossPriceNum <= refNum) {
        return res.status(400).json({
          error: `Stop-loss must be higher than current ${askRef} for short exits.`,
          ltp: refNum,
          ask: refNum,
        });
      }
    }

    const unrealizedPnl = positionSideReq === 'BUY'
      ? (refNum - avgPrice) * gttQty
      : (avgPrice - refNum) * gttQty;
    try {
      await assertPolicySlTpAllowed({
        userId,
        openedAt: policyHoldOpenedAt(openPos),
        unrealizedPnl,
      });
    } catch (policyErr) {
      return res.status(policyErr.status || 400).json({
        error: policyErr.message,
        code: policyErr.code,
        waitSecondsRemaining: policyErr.waitSecondsRemaining,
      });
    }

    const gttOrderSide = positionSideReq === 'BUY' ? 'SELL' : 'BUY';
    const conn = await getConnection();
    let insertResult;
    try {
      await conn.beginTransaction();
      await assertLimitGttEnabled(userId, conn, { lock: true });
      [insertResult] = await conn.execute(
        `INSERT INTO option_gtt_orders (user_id, instrument_token, display_name, option_instrument_id, position_id, position_side, strike_id, strike_price, option_type, side, trigger_price, stop_loss_price, lots, lot_size, brokerage, total_amount, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'pending')`,
        [
          userId,
          token,
          String(displayName).trim().slice(0, 255),
          optionInstrumentId,
          openPos.id,
          positionSideReq,
          strikeId || null,
          strikePrice != null ? strikePrice : null,
          optionType,
          gttOrderSide,
          hasTrigger ? triggerPriceNum : null,
          hasStopLoss ? stopLossPriceNum : null,
          lotsNum,
          lotSize,
        ]
      );
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }

    const gttId = insertResult.insertId;
    return res.status(201).json({
      ok: true,
      gttOrder: {
        id: gttId,
        instrumentToken: token,
        displayName: String(displayName).trim().slice(0, 255),
        triggerPrice: hasTrigger ? triggerPriceNum : null,
        stopLossPrice: hasStopLoss ? stopLossPriceNum : null,
        lots: lotsNum,
        lotSize,
        side: gttOrderSide,
        positionSide: positionSideReq,
      },
    });
  } catch (err) {
    console.error('[user/options/gtt/sell]', err);
    res.status(err.status || 500).json({ error: err.message || 'Failed to create sell GTT order', code: err.code });
  }
});

/**
 * GET /api/user/gtt-orders
 * Returns user's pending GTT orders with LTP (options + other markets).
 */
router.get('/gtt-orders', requireAuth, async (req, res) => {
  try {
    const rows = await query(
      `SELECT g.id, g.instrument_token AS instrumentToken, g.display_name AS displayName, g.side,
              g.trigger_price AS triggerPrice, g.stop_loss_price AS stopLossPrice,
              g.lots, g.lot_size AS lotSize, g.total_amount AS totalAmount, g.created_at AS createdAt,
              g.option_instrument_id AS optionInstrumentId, g.position_id AS positionId, g.position_side AS positionSide,
              g.option_type AS optionType, g.strike_id AS strikeId,
              oi.spread_deviation AS spreadDeviation,
              oi.is_mcx AS isMcx
       FROM option_gtt_orders g
       JOIN option_instruments oi ON oi.id = g.option_instrument_id
       WHERE g.user_id = ? AND g.status = 'pending'
       ORDER BY g.created_at DESC`,
      [req.userId]
    );
    const optionOrders = (rows || []).map((r) => {
      const spreadDev = r.spreadDeviation ?? 0;
      const markSide = r.side === 'BUY' ? 'BUY' : 'SELL';
      const tradeCtx = {
        optionType: r.optionType,
        strikeId: r.strikeId,
        isMcx: !!r.isMcx,
        optionInstrument: { isMcx: !!r.isMcx, is_mcx: !!r.isMcx },
      };
      const ltp = getTradePrice(r.instrumentToken, spreadDev, markSide, tradeCtx);
      const ltpNum = ltp != null && !isNaN(Number(ltp)) ? Number(ltp) : null;
      const bid = getTradePrice(r.instrumentToken, spreadDev, 'SELL', tradeCtx);
      const ask = getTradePrice(r.instrumentToken, spreadDev, 'BUY', tradeCtx);
      return {
        ...r,
        triggerPrice: r.triggerPrice != null ? Number(r.triggerPrice) : null,
        stopLossPrice: r.stopLossPrice != null ? Number(r.stopLossPrice) : null,
        lots: Number(r.lots) || 0,
        lotSize: Number(r.lotSize) || 1,
        totalAmount: Number(r.totalAmount) || 0,
        ltp: ltpNum,
        bid: bid != null && !isNaN(Number(bid)) ? Number(bid) : null,
        ask: ask != null && !isNaN(Number(ask)) ? Number(ask) : null,
        source: 'option',
      };
    });

    let marketOrders = [];
    try {
      marketOrders = await listPendingMarketGtts(req.userId);
      const { getCryptoSpreadPrice: cryptoPx } = await import('../cryptoTickEngine.js');
      const { getInternationalSpreadPrice } = await import('../lib/internationalPosition.js');
      marketOrders = marketOrders.map((r) => {
        const m = String(r.market || '').toLowerCase();
        let bid = null;
        let ask = null;
        if (m === 'crypto') {
          const sym = r.symbol || String(r.instrumentToken || '').replace(/^crypto:/i, '');
          ask = cryptoPx(sym, 0, 'BUY');
          bid = cryptoPx(sym, 0, 'SELL');
        } else if (m === 'forex' || m === 'comex' || m === 'indices') {
          ask = getInternationalSpreadPrice(r.instrumentToken, 0, 'BUY');
          bid = getInternationalSpreadPrice(r.instrumentToken, 0, 'SELL');
        } else {
          ask = getExecutablePrice(r.instrumentToken, 'BUY');
          bid = getExecutablePrice(r.instrumentToken, 'SELL');
          if (ask == null) ask = getInternationalSpreadPrice(r.instrumentToken, 0, 'BUY');
          if (bid == null) bid = getInternationalSpreadPrice(r.instrumentToken, 0, 'SELL');
        }
        const markSide = r.side === 'BUY' ? ask : bid;
        return {
          ...r,
          ltp: markSide != null && !isNaN(Number(markSide)) ? Number(markSide) : null,
          bid: bid != null && !isNaN(Number(bid)) ? Number(bid) : null,
          ask: ask != null && !isNaN(Number(ask)) ? Number(ask) : null,
        };
      });
    } catch (_) {
      marketOrders = [];
    }

    const orders = [...optionOrders, ...marketOrders].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    res.json({ orders });
  } catch (err) {
    console.error('[user/gtt-orders]', err);
    res.status(500).json({ error: 'Failed to fetch GTT orders' });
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
  'intraday_square_off',
  'crypto_buy',
  'crypto_sell',
  'crypto_close',
  'intl_buy',
  'intl_sell',
  'intl_close',
  'us_stock_buy',
  'us_stock_sell',
];

function parseExecutionPrice(desc) {
  if (!desc || typeof desc !== 'string') return null;
  const m = desc.match(/@\s*[₹$]?\s*(\d+\.?\d*)/);
  return m ? parseFloat(m[1]) : null;
}

/**
 * GET /api/user/gtt-orders/executed?limit=20&offset=0
 * Returns executed orders: GTT triggered + stock buy/sell + option buy/sell/close.
 */
router.get('/gtt-orders/executed', requireAuth, async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 40, 1), 100);
    const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
    const placeholders = EXECUTED_ORDER_TYPES.map(() => '?').join(', ');
    const baseParams = [req.userId, ...EXECUTED_ORDER_TYPES];

    const countRows = await query(
      `SELECT COUNT(*) AS total
       FROM transaction_log
       WHERE user_id = ? AND type IN (${placeholders})`,
      baseParams
    );
    const total = Number(countRows?.[0]?.total ?? countRows?.[0]?.['COUNT(*)']) || 0;

    const rows = await query(
      `SELECT id, type, title, description, amount, created_at AS createdAt
       FROM transaction_log
       WHERE user_id = ? AND type IN (${placeholders})
       ORDER BY created_at DESC
       LIMIT ${limit} OFFSET ${offset}`,
      baseParams
    );
    const orders = (rows || []).map((r) => {
      const execPrice = parseExecutionPrice(r.description);
      return {
        id: r.id,
        type: r.type,
        title: r.title,
        description: r.description,
        amount: r.amount != null ? Number(r.amount) : null,
        createdAt: r.createdAt,
        executionPrice: execPrice,
      };
    });
    res.json({
      orders,
      total,
      limit,
      offset,
      hasMore: offset + orders.length < total,
    });
  } catch (err) {
    console.error('[user/gtt-orders/executed]', err);
    res.status(500).json({ error: 'Failed to fetch executed orders' });
  }
});

/**
 * GET /api/user/contract-note?from=YYYY-MM-DD&to=YYYY-MM-DD
 * Contract note for executed trades in date range (default: today).
 */
router.get('/contract-note', requireAuth, async (req, res) => {
  try {
    const note = await buildContractNote(req.userId, req.query.from, req.query.to);
    res.json(note);
  } catch (err) {
    console.error('[user/contract-note]', err);
    res.status(500).json({ error: err.message || 'Failed to fetch contract note' });
  }
});

/**
 * GET /api/user/pnl-report?period=day|week|month|custom&from=&to=
 * Realized P&L from closed trades in IST range.
 */
router.get('/pnl-report', requireAuth, async (req, res) => {
  try {
    const report = await buildUserPnlReport(query, req.userId, {
      period: req.query.period,
      from: req.query.from,
      to: req.query.to,
    });
    res.json(report);
  } catch (err) {
    if (err?.status === 400) {
      return res.status(400).json({ error: err.message });
    }
    console.error('[user/pnl-report]', err);
    res.status(500).json({ error: err.message || 'Failed to fetch P&L report' });
  }
});

/**
 * GET /api/user/completed-trades/today
 * Today's closed trades only + today's booked P&L (IST calendar day).
 */
router.get('/completed-trades/today', requireAuth, async (req, res) => {
  try {
    const todayIst = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const result = await fetchAdminTradeHistory(query, {
      userId: req.userId,
      status: 'closed',
      dateFrom: todayIst,
      dateTo: todayIst,
      page: 1,
      limit: 100,
    });
    const trades = (result.trades || []).map((t) => {
      const booked = t.pnl != null && Number.isFinite(Number(t.pnl)) ? Number(t.pnl) : null;
      const walletAmt = t.amountUsed != null ? null : null;
      let brokerage = 0;
      // Prefer explicit margin/charges gap when booked P&L differs from wallet credit.
      if (booked != null && t.exitDescription) {
        const m = String(t.exitDescription).match(/Brokerage\s*[₹$]?\s*(\d+\.?\d*)/i);
        if (m) brokerage = Number(m[1]) || 0;
      }
      void walletAmt;
      return {
        id: t.id,
        name: t.instrumentName || '—',
        side: t.side || 'BUY',
        segment: t.segment || 'option',
        lots: t.quantity != null ? Number(t.quantity) : null,
        pnl: booked,
        brokerage,
        entryPrice: t.entryPrice != null ? Number(t.entryPrice) : null,
        exitPrice: t.exitPrice != null ? Number(t.exitPrice) : null,
        createdAt: t.exitTime || t.logTime,
      };
    });
    const todayPnl = trades.reduce((sum, t) => sum + (Number(t.pnl) || 0), 0);
    res.json({
      date: todayIst,
      todayPnl: Math.round(todayPnl * 100) / 100,
      trades,
      count: trades.length,
    });
  } catch (err) {
    console.error('[user/completed-trades/today]', err);
    res.status(500).json({ error: 'Failed to fetch today\'s completed trades' });
  }
});

/**
 * PATCH /api/user/gtt-orders/:id
 * Modify pending GTT. SELL: trigger > LTP, stop_loss < LTP. BUY: trigger < LTP.
 */
router.patch('/gtt-orders/:id', requireAuth, requireLimitGttEnabled, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { triggerPrice, stopLossPrice, lots } = req.body || {};
    const userId = req.userId;
    const source = String(req.query.source || req.body?.source || 'option').toLowerCase();

    if (source === 'market') {
      try {
        const gttOrder = await updateMarketGtt(userId, id, { triggerPrice, stopLossPrice, lots });
        if (!gttOrder) return res.status(404).json({ error: 'GTT order not found' });
        return res.json({ gttOrder });
      } catch (err) {
        return res.status(err.status || 500).json({
          error: err.message || 'Failed to update GTT',
          ask: err.ask,
          bid: err.bid,
          ltp: err.ask ?? err.bid,
        });
      }
    }

    const rows = await query(
      `SELECT g.id, g.user_id, g.instrument_token, g.option_instrument_id, g.option_type, g.strike_id, g.side,
              g.position_id, g.position_side, g.trigger_price, g.stop_loss_price, g.lots, g.lot_size AS lotSize, g.total_amount AS totalAmount,
              oi.spread_deviation AS spreadDeviation, oi.is_mcx AS isMcx, oi.is_future AS isFuture,
              oi.sell_margin_atm AS sellMarginAtm,
              oi.leverage_intraday AS leverageIntraday, oi.leverage_carry AS leverageCarry,
              oi.lot_size AS lotSizeInst, oi.option_lot_size AS optionLotSize, oi.future_lot_size AS futureLotSize
       FROM option_gtt_orders g
       JOIN option_instruments oi ON oi.id = g.option_instrument_id
       WHERE g.id = ? AND g.status = 'pending'`,
      [id]
    );
    const gtt = rows?.[0];
    if (!gtt || Number(gtt.user_id) !== userId) {
      return res.status(404).json({ error: 'GTT order not found' });
    }

    const spreadDev = gtt.spreadDeviation ?? 0;
    const execSide = gtt.side === 'BUY' ? 'BUY' : 'SELL';
    const ltp = getTradePrice(gtt.instrument_token, spreadDev, execSide, {
      optionType: gtt.option_type,
      strikeId: gtt.strike_id,
      isMcx: !!gtt.isMcx,
      optionInstrument: { isMcx: !!gtt.isMcx, is_mcx: !!gtt.isMcx },
    });
    const ltpNum = ltp != null && !isNaN(Number(ltp)) ? Number(ltp) : null;
    if (ltpNum == null) {
      return res.status(400).json({ error: priceUnavailableError(execSide) });
    }

    let lotsNum;
    try {
      lotsNum = assertValidLots(lots != null ? lots : gtt.lots);
    } catch (e) {
      return res.status(e.status || 400).json({ error: e.message });
    }

    const tradeCtx = {
      optionType: gtt.option_type,
      strikeId: gtt.strike_id,
      isMcx: !!gtt.isMcx,
      optionInstrument: { isMcx: !!gtt.isMcx, is_mcx: !!gtt.isMcx },
    };
    const bidPx = getTradePrice(gtt.instrument_token, spreadDev, 'SELL', tradeCtx);
    const askPx = getTradePrice(gtt.instrument_token, spreadDev, 'BUY', tradeCtx);
    const bidNum = bidPx != null && !isNaN(Number(bidPx)) ? Number(bidPx) : null;
    const askNum = askPx != null && !isNaN(Number(askPx)) ? Number(askPx) : null;

    const inst = {
      is_mcx: gtt.isMcx,
      isMcx: gtt.isMcx,
      is_future: gtt.isFuture,
      isFuture: gtt.isFuture,
      leverage_intraday: gtt.leverageIntraday,
      leverageIntraday: gtt.leverageIntraday,
      leverage_carry: gtt.leverageCarry,
      leverageCarry: gtt.leverageCarry,
      sell_margin_atm: gtt.sellMarginAtm,
      sellMarginAtm: gtt.sellMarginAtm,
      lot_size: gtt.lotSizeInst,
      option_lot_size: gtt.optionLotSize,
      future_lot_size: gtt.futureLotSize,
    };

    const marginReject = (e, refLtp = ltpNum) => res.status(e.status || 400).json({
      error: e.message,
      available_balance: e.available_balance ?? e.available,
      margin_available: e.margin_available ?? e.available,
      required: e.required,
      leverage: e.leverage,
      ltp: refLtp,
    });

    if (isGttOpenLongBuy(gtt)) {
      const triggerNum = triggerPrice != null && Number.isFinite(Number(triggerPrice)) ? Number(triggerPrice) : Number(gtt.trigger_price);
      if (triggerNum == null || triggerNum <= 0) {
        return res.status(400).json({ error: 'Trigger price is required' });
      }
      if (askNum == null) {
        return res.status(400).json({ error: priceUnavailableError('BUY') });
      }
      if (triggerNum >= askNum) {
        const ref = executablePriceLabelLower('BUY');
        return res.status(400).json({
          error: `Trigger price must be lower than current ${ref} for buy GTT.`,
          ltp: askNum,
          ask: askNum,
        });
      }

      const req = await computeOptionOpenBuyGttRequirement({
        userId,
        gtt,
        inst,
        triggerPrice: triggerNum,
        lots: lotsNum,
      });

      const conn = await getConnection();
      try {
        await conn.beginTransaction();
        await assertLimitGttEnabled(userId, conn, { lock: true });
        const paper = await isPaperMode();
        const balCol = tradingBalanceColumn(paper);
        const [users] = await conn.execute(
          `SELECT id, ${balCol} AS balance FROM users WHERE id = ? FOR UPDATE`,
          [userId]
        );
        if (!users[0]) {
          await conn.rollback();
          return res.status(404).json({ error: 'User not found' });
        }
        try {
          await assertGttModifyMargin(conn, userId, {
            marginPortion: req.marginPortion,
            charges: req.orderCharges.total,
            mainBalance: Number(users[0].balance),
            excludeOptionGttId: id,
          });
        } catch (e) {
          await conn.rollback();
          return marginReject(e, askNum);
        }
        await conn.execute(
          'UPDATE option_gtt_orders SET trigger_price = ?, lots = ?, brokerage = ?, total_amount = ? WHERE id = ? AND status = ?',
          [triggerNum, lotsNum, req.orderCharges.brokerage, req.totalRequired, id, 'pending']
        );
        await conn.commit();
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
    } else if (isGttOpenShortSell(gtt)) {
      const triggerNum = triggerPrice != null && Number.isFinite(Number(triggerPrice)) ? Number(triggerPrice) : Number(gtt.trigger_price);
      if (triggerNum == null || triggerNum <= 0) {
        return res.status(400).json({ error: 'Trigger price is required' });
      }
      if (bidNum == null) {
        return res.status(400).json({ error: priceUnavailableError('SELL') });
      }
      if (triggerNum <= bidNum) {
        const ref = executablePriceLabelLower('SELL');
        return res.status(400).json({
          error: `Trigger price must be higher than current ${ref} for sell limit orders.`,
          ltp: bidNum,
          bid: bidNum,
        });
      }

      const req = await computeOptionOpenSellGttRequirement({
        userId,
        gtt,
        inst,
        triggerPrice: triggerNum,
        lots: lotsNum,
      });

      const conn = await getConnection();
      try {
        await conn.beginTransaction();
        await assertLimitGttEnabled(userId, conn, { lock: true });
        const paper = await isPaperMode();
        const balCol = tradingBalanceColumn(paper);
        const [users] = await conn.execute(
          `SELECT id, ${balCol} AS balance FROM users WHERE id = ? FOR UPDATE`,
          [userId]
        );
        if (!users[0]) {
          await conn.rollback();
          return res.status(404).json({ error: 'User not found' });
        }
        try {
          await assertGttModifyMargin(conn, userId, {
            marginPortion: req.marginPortion,
            charges: req.orderCharges.total,
            premiumCredit: req.premiumCredit,
            mainBalance: Number(users[0].balance),
            excludeOptionGttId: id,
          });
        } catch (e) {
          await conn.rollback();
          return marginReject(e, bidNum);
        }
        await conn.execute(
          'UPDATE option_gtt_orders SET trigger_price = ?, lots = ?, brokerage = ?, total_amount = ? WHERE id = ? AND status = ?',
          [triggerNum, lotsNum, req.orderCharges.brokerage, req.totalRequired, id, 'pending']
        );
        await conn.commit();
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
    } else {
      const hasTrigger = triggerPrice !== undefined ? (triggerPrice != null && triggerPrice !== '') : (gtt.trigger_price != null);
      const hasStopLoss = stopLossPrice !== undefined ? (stopLossPrice != null && stopLossPrice !== '') : (gtt.stop_loss_price != null);
      if (!hasTrigger && !hasStopLoss) {
        return res.status(400).json({ error: 'At least one of trigger price or stop loss is required' });
      }
      const triggerNum = triggerPrice !== undefined
        ? (triggerPrice != null && triggerPrice !== '' ? Number(triggerPrice) : null)
        : (gtt.trigger_price != null ? Number(gtt.trigger_price) : null);
      const stopNum = stopLossPrice !== undefined
        ? (stopLossPrice != null && stopLossPrice !== '' ? Number(stopLossPrice) : null)
        : (gtt.stop_loss_price != null ? Number(gtt.stop_loss_price) : null);

      if (isGttLongExit(gtt)) {
        if (bidNum == null) {
          return res.status(400).json({ error: priceUnavailableError('SELL') });
        }
        const bidRef = executablePriceLabelLower('SELL');
        if (triggerNum != null && triggerNum <= bidNum) {
          return res.status(400).json({
            error: `Target (trigger) must be higher than current ${bidRef} for sell GTT.`,
            ltp: bidNum,
            bid: bidNum,
          });
        }
        if (stopNum != null && stopNum >= bidNum) {
          return res.status(400).json({
            error: `Stop loss must be lower than current ${bidRef} for sell GTT.`,
            ltp: bidNum,
            bid: bidNum,
          });
        }
      } else if (isGttCoverShortExit(gtt)) {
        if (askNum == null) {
          return res.status(400).json({ error: priceUnavailableError('BUY') });
        }
        const askRef = executablePriceLabelLower('BUY');
        if (triggerNum != null && triggerNum >= askNum) {
          return res.status(400).json({
            error: `Take-profit must be lower than current ${askRef} for short exits.`,
            ltp: askNum,
            ask: askNum,
          });
        }
        if (stopNum != null && stopNum <= askNum) {
          return res.status(400).json({
            error: `Stop-loss must be higher than current ${askRef} for short exits.`,
            ltp: askNum,
            ask: askNum,
          });
        }
      }

      await query(
        'UPDATE option_gtt_orders SET trigger_price = ?, stop_loss_price = ?, lots = ? WHERE id = ? AND status = ?',
        [triggerNum, stopNum, lotsNum, id, 'pending']
      );
    }

    const updated = await query(
      `SELECT id, instrument_token AS instrumentToken, display_name AS displayName, side,
              trigger_price AS triggerPrice, stop_loss_price AS stopLossPrice,
              lots, lot_size AS lotSize, total_amount AS totalAmount
       FROM option_gtt_orders WHERE id = ?`,
      [id]
    );
    res.json({ gttOrder: { ...(updated?.[0] || {}), source: 'option' } });
  } catch (err) {
    console.error('[user/gtt-orders PATCH]', err);
    res.status(err.status || 500).json({ error: err.message || 'Failed to update GTT', code: err.code });
  }
});

/**
 * DELETE /api/user/gtt-orders/:id
 * Cancel pending GTT. Pass source=market for non-option markets.
 */
router.delete('/gtt-orders/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const userId = req.userId;
    const source = String(req.query.source || 'option').toLowerCase();

    if (source === 'market') {
      const ok = await cancelMarketGtt(userId, id);
      if (!ok) return res.status(404).json({ error: 'GTT order not found' });
      return res.json({ ok: true });
    }

    const conn = await getConnection();
    try {
      await conn.beginTransaction();

      const [rows] = await conn.execute(
        `SELECT id, user_id, side, total_amount FROM option_gtt_orders WHERE id = ? AND status = 'pending' FOR UPDATE`,
        [id]
      );
      const gtt = rows?.[0];
      if (!gtt || Number(gtt.user_id) !== userId) {
        await conn.rollback();
        return res.status(404).json({ error: 'GTT order not found' });
      }

      await conn.execute(
        "UPDATE option_gtt_orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        [id]
      );

      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }

    res.json({ ok: true, message: 'GTT order cancelled' });
  } catch (err) {
    console.error('[user/gtt-orders DELETE]', err);
    res.status(500).json({ error: err.message || 'Failed to cancel GTT' });
  }
});

/**
 * POST /api/user/options/sell
 * Option sell (write/short). CE/PE: full fixed margin per lot (no leverage). FUT: LTP exposure + leverage.
 */
router.post('/options/sell', requireAuth, requirePaperPremium, async (req, res) => {
  try {
    const {
      instrumentToken,
      displayName,
      optionInstrumentId,
      strikeId,
      strikePrice,
      optionType,
      lots,
      price,
    } = req.body || {};
    const userId = req.userId;

    if (!instrumentToken || !displayName || !optionInstrumentId || !optionType) {
      return res.status(400).json({ error: 'instrumentToken, displayName, optionInstrumentId, and optionType are required' });
    }

    const marketCheck = await isMarketOpenForOptionInstrument(optionInstrumentId);
    if (!marketCheck.allowed) {
      return res.status(400).json({ error: marketCheck.message || 'Market is closed. Trading is disabled outside market hours.' });
    }
    let lotsNum;
    try {
      lotsNum = assertValidLots(lots);
    } catch (e) {
      return res.status(e.status || 400).json({ error: e.message });
    }
    lotsNum = Number(lotsNum);
    const instRows = await query(
      `SELECT id, lot_size AS lotSize, option_lot_size AS optionLotSize, future_lot_size AS futureLotSize,
              sell_margin_atm AS sellMarginAtm, is_mcx AS isMcx, is_future AS isFuture,
              spread_deviation AS spreadDeviation,
              option_spread_percent AS optionSpreadPercent, option_spread_cap_rs AS optionSpreadCapRs,
              leverage_intraday AS leverageIntraday, leverage_carry AS leverageCarry
       FROM option_instruments WHERE id = ?`,
      [optionInstrumentId]
    );
    if (!instRows || instRows.length === 0) {
      return res.status(400).json({ error: 'Invalid option instrument' });
    }
    try {
      await assertInstrumentAllowed(
        req.userId,
        resolveInstrumentMarket(instRows[0]),
        optionInstrumentId
      );
    } catch (e) {
      return res.status(e.status || 403).json({ error: e.message, code: e.code });
    }
    try {
      await assertNoOptionHedgeConflict(req.userId, {
        optionInstrumentId,
        strikeId,
        optionType,
      });
    } catch (e) {
      return res.status(e.status || 403).json({ error: e.message, code: e.code || 'OPTION_HEDGE_BLOCKED' });
    }
    const inst = instRows[0];

    const token = String(instrumentToken).trim();
    const exec = resolveMarketOrderPrice({
      instrumentToken: token,
      spreadDeviation: inst.spreadDeviation ?? 0,
      side: 'SELL',
      optionType,
      strikeId,
      isMcx: !!inst.isMcx,
      optionInstrument: inst,
    });
    if (!exec.ok) return res.status(400).json({ error: exec.error });
    const priceNum = exec.price;

    const lotSize = resolveOptionInstrumentLotSize(inst, optionType);
    const effectiveOptionType = resolveShortOptionType(optionType, inst);
    const segment = resolveTradingSegment({
      isMcx: !!inst.isMcx,
      isFuture: !!inst.isFuture,
      optionType: effectiveOptionType,
    });
    const isNonStrike = effectiveOptionType === 'FUT' || String(optionType || '').toUpperCase() === 'IDX';
    if (!isNonStrike && (strikeId == null || strikePrice == null)) {
      return res.status(400).json({ error: 'strikeId and strikePrice are required for option (CE/PE) sells' });
    }

    const conn = await getConnection();
    try {
      await conn.beginTransaction();

      const paper = await isPaperMode();
      const balCol = tradingBalanceColumn(paper);
      const [users] = await conn.execute(
        `SELECT id, ${balCol} AS balance FROM users WHERE id = ? FOR UPDATE`,
        [userId]
      );
      const user = users[0];
      if (!user) {
        await conn.rollback();
        return res.status(404).json({ error: 'User not found' });
      }

      const tradingBalance = Number(user.balance);
      const netting = await isPositionNettingEnabled(segment);
      let closeLots = 0;
      let openLots = lotsNum;
      let closeResult = null;
      if (netting) {
        const opposite = await findOppositeOptionPosition(conn, userId, token, 'SELL');
        ({ closeLots, openLots } = splitNettingLots(lotsNum, opposite ? Number(opposite.lots) : 0));
        if (closeLots > 0) {
          closeResult = await closeOptionPosition(conn, {
            positionId: opposite.id,
            userId,
            lots: closeLots,
            price: priceNum,
          });
        }
      }

      if (openLots <= 0) {
        await conn.commit();
        return res.status(200).json({
          ok: true,
          exitedLots: closeLots,
          openedLots: 0,
          closed: true,
          pnl: closeResult?.pnl ?? 0,
        });
      }

      const minSellLots = resolveMinOpenLots(inst.minLots ?? inst.min_lots);
      if (openLots > 0 && openLots < minSellLots - 1e-6) {
        await conn.rollback();
        return res.status(400).json({ error: `Minimum sell quantity is ${minSellLots} lots` });
      }

      try {
        await assertScriptLotLimit(
          userId,
          resolveInstrumentMarket(instRows[0]),
          optionInstrumentId,
          openLots,
          { conn }
        );
      } catch (e) {
        await conn.rollback();
        scheduleOrderAttemptLog(userId, {
          segment: 'options', action: 'sell', reasonCode: 'lot_limit',
          reasonMessage: e.message, instrumentName: displayName, requestedQty: openLots,
        });
        return res.status(e.status || 400).json({
          error: e.message,
          code: e.code,
          maxLots: e.maxLots,
          openLots: e.openLots,
          remainingLots: e.remainingLots,
        });
      }

      const openTurnover = priceNum * openLots * lotSize;
      const openCharges = await calculateOptionTransactionCharges(openTurnover, 'sell', { userId, segment });
      const marginCalc = await computeOptionShortMarginRequirement({
        inst,
        optionType: effectiveOptionType,
        lots: openLots,
        price: priceNum,
        lotSize,
        chargesTotal: openCharges.total,
        productType: 'intraday',
        userId: req.userId,
      });
      const { marginPortion, netRequired, leverage, marginMode, premiumCredit } = {
        marginPortion: marginCalc.marginPortion,
        netRequired: marginCalc.totalRequired,
        leverage: marginCalc.leverage,
        marginMode: marginCalc.marginMode,
        premiumCredit: marginCalc.premium ?? 0,
      };
      const marginNote =
        marginMode === 'fixed_per_lot'
          ? `fixed margin ₹${marginPortion.toFixed(2)}`
          : `${leverage}x, margin ₹${marginPortion.toFixed(2)}`;

      let sellMarginResult;
      try {
        sellMarginResult = await assertMarginAvailableForTrade(conn, userId, {
          marginRequired: marginPortion,
          charges: openCharges.total,
          premiumCredit,
          mainBalance: tradingBalance,
        });
      } catch (e) {
        await conn.rollback();
        return res.status(e.status || 400).json({
          error: e.message,
          available_balance: e.available_balance ?? e.available,
          margin_available: e.margin_available ?? e.available,
          required: e.required,
          leverage,
          requestedLots: lotsNum,
          openLots,
          closeLots,
          marginPortion,
        });
      }

      const [existing] = await conn.execute(
        `SELECT id, lots, avg_price AS avgPrice, brokerage FROM option_positions
         WHERE user_id = ? AND instrument_token = ? AND status = 'open' AND side = 'SELL'`,
        [userId, token]
      );

      if (existing.length > 0) {
        const pos = existing[0];
        const oldLots = Number(pos.lots);
        const oldAvg = Number(pos.avgPrice);
        const oldBrokerage = Number(pos.brokerage) || 0;
        const oldTotalQty = oldLots * lotSize;
        const newQty = openLots * lotSize;
        const newAvgPrice = (oldTotalQty * oldAvg + newQty * priceNum) / (oldTotalQty + newQty);
        const newLots = oldLots + openLots;
        const newBrokerage = oldBrokerage + openCharges.brokerage;

        await conn.execute(
          `UPDATE option_positions SET lots = ?, avg_price = ?, brokerage = ?, margin_used = margin_used + ?, last_added_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [newLots, newAvgPrice, newBrokerage, marginPortion, pos.id]
        );
        await recordPositionBonusMargin(conn, 'option_positions', pos.id, sellMarginResult.bonus_used, 'add');

        if (openCharges.total > 0) {
          await conn.execute(
            `UPDATE users SET ${balCol} = ${balCol} - ? WHERE id = ?`,
            [openCharges.total, userId]
          );
        }
        await creditDistributorFromCharges(conn, userId, openCharges, { paper });

        await conn.execute(
          `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
           VALUES (?, 'option_sell', ?, ?, ?, 'option_position', ?)`,
          [
            userId,
            closeLots > 0 ? 'Option sell (exit + add)' : 'Option sell (add)',
            closeLots > 0
              ? `Exited ${closeLots} lot(s) long, sold ${openLots} lot(s) short of ${displayName} @ ₹${priceNum.toFixed(2)} (${marginNote})`
              : `Added ${openLots} lot(s) short of ${displayName} @ ₹${priceNum.toFixed(2)} (${marginNote})`,
            openCharges.total > 0 ? -openCharges.total : 0,
            pos.id,
          ]
        );

        await conn.commit();

        const [updated] = await conn.execute(
          `SELECT id, instrument_token AS instrumentToken, display_name AS displayName, lots, lot_size AS lotSize,
                  avg_price AS avgPrice, brokerage, status, side, created_at AS createdAt, updated_at AS updatedAt
           FROM option_positions WHERE id = ?`,
          [pos.id]
        );
        const position = updated[0];
        if (position) {
          position.lots = Number(position.lots);
          position.lotSize = Number(position.lotSize);
          position.avgPrice = Number(position.avgPrice);
          position.brokerage = Number(position.brokerage);
        }
        return res.status(200).json({
          ok: true,
          position,
          added: true,
          exitedLots: closeLots,
          openedLots: openLots,
          pnl: closeResult?.pnl ?? 0,
        });
      }

      if (openCharges.total > 0) {
        await conn.execute(
          `UPDATE users SET ${balCol} = ${balCol} - ? WHERE id = ?`,
          [openCharges.total, userId]
        );
      }
      await creditDistributorFromCharges(conn, userId, openCharges, { paper });

      const [result] = await conn.execute(
        `INSERT INTO option_positions (user_id, instrument_token, display_name, option_instrument_id, strike_id, strike_price, option_type, side, lots, lot_size, avg_price, margin_used, product_type, brokerage, status, last_added_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'SELL', ?, ?, ?, ?, 'intraday', ?, 'open', CURRENT_TIMESTAMP)`,
        [
          userId,
          token,
          String(displayName).trim().slice(0, 255),
          optionInstrumentId,
          strikeId || null,
          strikePrice != null ? strikePrice : null,
          effectiveOptionType,
          openLots,
          lotSize,
          priceNum,
          marginPortion,
          openCharges.brokerage,
        ]
      );
      const positionId = result.insertId;
      await recordPositionBonusMargin(conn, 'option_positions', positionId, sellMarginResult.bonus_used, 'set');

      await conn.execute(
        `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
         VALUES (?, 'option_sell', ?, ?, ?, 'option_position', ?)`,
        [
          userId,
          closeLots > 0 ? 'Option sell (exit + open)' : 'Option sell',
          closeLots > 0
            ? `Exited ${closeLots} lot(s) long, sold ${openLots} lot(s) short of ${displayName} @ ₹${priceNum.toFixed(2)} (${marginNote})`
            : `Sold ${openLots} lot(s) of ${displayName} @ ₹${priceNum.toFixed(2)} (${marginNote})`,
          openCharges.total > 0 ? -openCharges.total : 0,
          positionId,
        ]
      );

      await conn.commit();

      const [newRows] = await conn.execute(
        `SELECT id, instrument_token AS instrumentToken, display_name AS displayName, lots, lot_size AS lotSize,
                avg_price AS avgPrice, brokerage, status, side, created_at AS createdAt, updated_at AS updatedAt
         FROM option_positions WHERE id = ?`,
        [positionId]
      );
      const position = newRows[0];
      if (position) {
        position.lots = Number(position.lots);
        position.lotSize = Number(position.lotSize);
        position.avgPrice = Number(position.avgPrice);
        position.brokerage = Number(position.brokerage);
      }
      return res.status(201).json({
        ok: true,
        position,
        exitedLots: closeLots,
        openedLots: openLots,
        pnl: closeResult?.pnl ?? 0,
      });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('[user/options/sell]', err);
    res.status(500).json({ error: err.message || 'Failed to place sell order' });
  }
});

/**
 * POST /api/user/options/close
 * Close an existing option position (sell to close for long, buy to close for short).
 * Body: { positionId, lots, price } - price is LTP for execution.
 */
router.post('/options/close', requireAuth, requirePaperPremium, async (req, res) => {
  try {
    const { positionId, lots } = req.body || {};
    const userId = req.userId;

    const posRows = await query(
      `SELECT op.id, op.instrument_token AS instrumentToken, op.side, op.option_type AS optionType, op.strike_id AS strikeId,
              oi.spread_deviation AS spreadDeviation, oi.is_mcx AS isMcx
       FROM option_positions op
       JOIN option_instruments oi ON oi.id = op.option_instrument_id
       WHERE op.id = ? AND op.user_id = ? AND op.status = 'open'`,
      [positionId, userId]
    );
    if (!posRows?.length) {
      return res.status(404).json({ error: 'Position not found or already closed' });
    }
    const pos = posRows[0];
    const exec = resolveCloseOrderPrice({
      instrumentToken: pos.instrumentToken,
      spreadDeviation: pos.spreadDeviation ?? 0,
      positionSide: pos.side,
      optionType: pos.optionType,
      strikeId: pos.strikeId,
      isMcx: !!pos.isMcx,
    });
    if (!exec.ok) return res.status(400).json({ error: exec.error });
    const price = exec.price;

    const conn = await getConnection();
    try {
      await conn.beginTransaction();
      const result = await closeOptionPosition(conn, { positionId, userId, lots, price });
      await conn.commit();
      return res.status(200).json({ ok: true, ...result });
    } catch (err) {
      await conn.rollback();
      if (err.status) {
        const body = { error: err.message };
        if (err.loss_limit != null) {
          body.loss_limit = err.loss_limit;
          body.loss = err.loss;
        }
        if (err.code === 'POLICY_HOLD') {
          body.code = err.code;
          body.waitSecondsRemaining = err.waitSecondsRemaining;
        }
        return res.status(err.status).json(body);
      }
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('[user/options/close]', err);
    res.status(500).json({ error: err.message || 'Failed to close position' });
  }
});

/**
 * GET /api/user/holdings
 * Returns stock holdings from stock_positions (single entry per stock).
 */
router.get('/holdings', requireAuth, async (req, res) => {
  try {
    const pnlMode = await getUserPnlMode(req.userId);
    const rows = await query(
      `SELECT sp.id AS positionId, sp.instrument_id AS instrumentId, i.name, i.instrument_token AS instrumentToken,
              sp.quantity, sp.avg_price AS avgPrice, sp.side, sp.product_type AS productType,
              sp.margin_used AS marginUsed, sp.created_at AS createdAt, sp.last_added_at AS lastAddedAt,
              i.spread_deviation AS spreadDeviation
       FROM stock_positions sp
       JOIN instruments i ON i.id = sp.instrument_id
       WHERE sp.user_id = ? AND sp.status = 'open' AND sp.quantity > 0`,
      [req.userId]
    );
    const openHoldings = rows.map((r) => ({
      positionId: r.positionId,
      instrumentId: r.instrumentId,
      name: r.name,
      instrumentToken: r.instrumentToken,
      quantity: Number(r.quantity) || 0,
      avgPrice: Number(r.avgPrice) || 0,
      marginUsed: Number(r.marginUsed) || 0,
      side: r.side || 'BUY',
      productType: r.productType || 'intraday',
      createdAt: r.createdAt,
      lastAddedAt: r.lastAddedAt,
      spreadDeviation: Number(r.spreadDeviation) || 0,
    }));

    const policySettings = await getTradingPolicySettings(req.userId);
    let marketGttByToken = {};
    try {
      marketGttByToken = await sumPendingMarketSellLotsByToken(req.userId);
    } catch (_) {}

    if (pnlMode === 'day') {
      const { holdings, totalPnl } = await buildDayHoldings(req.userId, openHoldings);
      const enriched = holdings.map((h) => attachPolicyFields({
        ...h,
        gttLots: marketGttByToken[String(h.instrumentToken || '').trim()] ?? 0,
      }, policySettings, {
        pnl: h.pnl,
      }));
      const { attachPendingExitGttForUser } = await import('../lib/adminPendingGtt.js');
      const withGtt = await attachPendingExitGttForUser(enriched, query, req.userId);
      return res.json({ holdings: withGtt, pnlMode, totalPnl });
    }

    const holdings = openHoldings.map((h) => {
      const ltp = getPositionMarkPrice(h.instrumentToken, h.spreadDeviation ?? 0, h.side || 'BUY');
      const ltpNum = ltp != null && !isNaN(Number(ltp)) ? Number(ltp) : null;
      const pnl = ltpNum != null
        ? (h.side === 'SELL' ? (h.avgPrice - ltpNum) * h.quantity : (ltpNum - h.avgPrice) * h.quantity)
        : null;
      return attachPolicyFields({
        ...h,
        spreadDeviation: Number(h.spreadDeviation) || 0,
        ltp: ltpNum,
        pnl,
        gttLots: marketGttByToken[String(h.instrumentToken || '').trim()] ?? 0,
        isClosed: false,
        productTag: productTypeToTag(h.productType, 'stock'),
      }, policySettings, { pnl });
    });
    const totalPnl = holdings.reduce((s, h) => s + (h.pnl ?? 0), 0);

    let usHoldings = [];
    try {
      const { toLtpToken } = await import('../lib/internationalSymbol.js');
      const usRows = await query(
        `SELECT sp.id AS positionId, sp.us_stock_instrument_id AS usStockInstrumentId, u.name, u.symbol,
                u.tradingview_symbol AS tradingviewSymbol,
                sp.quantity, sp.avg_price AS avgPrice, sp.side, sp.product_type AS productType,
                sp.margin_used AS marginUsed, sp.created_at AS createdAt, sp.last_added_at AS lastAddedAt, u.spread_deviation AS spreadDeviation
         FROM us_stock_positions sp
         JOIN us_stocks_instruments u ON u.id = sp.us_stock_instrument_id
         WHERE sp.user_id = ? AND sp.status = 'open' AND sp.quantity > 0`,
        [req.userId]
      );
      usHoldings = (usRows || []).map((r) => {
        const token = toLtpToken('stocks', r.symbol);
        const ltp = getSpreadAwarePrice(token, r.spreadDeviation ?? 0, r.side === 'SELL' ? 'BUY' : 'SELL');
        const ltpNum = ltp != null && !isNaN(Number(ltp)) ? Number(ltp) : null;
        const qty = Number(r.quantity) || 0;
        const avg = Number(r.avgPrice) || 0;
        const pnl = ltpNum != null
          ? (r.side === 'SELL' ? (avg - ltpNum) * qty : (ltpNum - avg) * qty)
          : null;
        return attachPolicyFields({
          positionId: r.positionId,
          instrumentId: r.usStockInstrumentId,
          usStockInstrumentId: r.usStockInstrumentId,
          isUsStock: true,
          name: r.name,
          symbol: r.symbol,
          tradingviewSymbol: r.tradingviewSymbol || null,
          instrumentToken: token,
          quantity: qty,
          avgPrice: avg,
          marginUsed: Number(r.marginUsed) || 0,
          side: r.side || 'BUY',
          productType: r.productType || 'intraday',
          createdAt: r.createdAt,
          lastAddedAt: r.lastAddedAt,
          spreadDeviation: Number(r.spreadDeviation) || 0,
          ltp: ltpNum,
          pnl,
          openPnl: pnl,
          gttLots: marketGttByToken[String(token || '').trim()] ?? 0,
          isClosed: false,
          productTag: productTypeToTag(r.productType, 'stock'),
        }, policySettings, { pnl });
      });
    } catch (_) {}

    const allHoldings = [...holdings, ...usHoldings];
    const allTotalPnl = totalPnl + usHoldings.reduce((s, h) => s + (h.pnl ?? 0), 0);
    const { attachPendingExitGttForUser } = await import('../lib/adminPendingGtt.js');
    const withGtt = await attachPendingExitGttForUser(allHoldings, query, req.userId);
    res.json({ holdings: withGtt, pnlMode, totalPnl: allTotalPnl });
  } catch (err) {
    console.error('[user/holdings]', err);
    res.status(500).json({ error: 'Failed to fetch holdings' });
  }
});

/**
 * GET /api/user/positions
 * Returns option positions (open only) with active GTT lots per position.
 */
router.get('/positions', requireAuth, async (req, res) => {
  try {
    await closeStaleOpenPositions(req.userId);

    const [rows, gttRows] = await Promise.all([
      query(
        `SELECT op.id, op.instrument_token AS instrumentToken, op.display_name AS displayName,
                op.option_instrument_id AS optionInstrumentId, op.strike_id AS strikeId, op.strike_price AS strikePrice,
                op.option_type AS optionType, op.side, op.lots, op.lot_size AS lotSize, op.avg_price AS avgPrice,
                op.margin_used AS marginUsed, op.brokerage, op.status, op.product_type AS productType,
                op.created_at AS createdAt, op.last_added_at AS lastAddedAt,
                oi.is_mcx AS isMcx, oi.is_future AS isFuture, oi.spread_deviation AS spreadDeviation,
                oi.option_spread_percent AS optionSpreadPercent, oi.option_spread_cap_rs AS optionSpreadCapRs,
                oi.leverage_intraday AS leverageIntraday, oi.leverage_carry AS leverageCarry,
                s.option_instrument_expire_id AS expireId,
                DATE_FORMAT(CONVERT_TZ(COALESCE(e_opt.expiry_date, e_fut.expiry_date), '+00:00', '+05:30'), '%Y-%m-%d') AS expiryDate
         FROM option_positions op
         LEFT JOIN option_instruments oi ON oi.id = op.option_instrument_id
         LEFT JOIN option_instrument_strikes s ON s.id = op.strike_id
         LEFT JOIN option_instrument_expires e_opt ON e_opt.id = s.option_instrument_expire_id
         LEFT JOIN option_instrument_expires e_fut ON (e_fut.option_instrument_id = op.option_instrument_id AND e_fut.future_token = op.instrument_token)
         WHERE op.user_id = ? AND op.status = 'open'
           AND (
             op.option_type = 'IDX'
             OR DATE(CONVERT_TZ(COALESCE(e_opt.expiry_date, e_fut.expiry_date), '+00:00', '+05:30')) >= DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'))
           )
         ORDER BY op.updated_at DESC`,
        [req.userId]
      ),
      query(
        `SELECT instrument_token AS instrumentToken, SUM(lots) AS gttLots
         FROM option_gtt_orders
         WHERE user_id = ? AND status = 'pending' AND side = 'SELL'
         GROUP BY instrument_token`,
        [req.userId]
      ),
    ]);
    const gttByToken = {};
    for (const g of gttRows || []) {
      const tok = String(g.instrumentToken || '').trim();
      if (tok) gttByToken[tok] = Number(g.gttLots) || 0;
    }
    let marketGttByToken = {};
    try {
      marketGttByToken = await sumPendingMarketSellLotsByToken(req.userId);
      for (const [tok, lots] of Object.entries(marketGttByToken)) {
        gttByToken[tok] = (gttByToken[tok] || 0) + lots;
      }
    } catch (_) {}
    const pnlMode = await getUserPnlMode(req.userId);
    const policySettings = await getTradingPolicySettings(req.userId);

    if (pnlMode === 'day') {
      const { positions, totalPnl } = await buildDayOptionPositions(req.userId, rows, gttByToken);
      const enriched = positions.map((p) => attachPolicyFields(p, policySettings, {
        pnl: p.openPnl ?? p.pnl,
      }));
      const { attachPendingExitGttForUser } = await import('../lib/adminPendingGtt.js');
      const withGtt = await attachPendingExitGttForUser(enriched, query, req.userId);
      return res.json({ positions: withGtt, pnlMode, totalPnl });
    }

    const positions = rows.map((r) => {
      const lots = Number(r.lots) || 0;
      const lotSize = Number(r.lotSize) || 1;
      const avgPrice = Number(r.avgPrice) || 0;
      const qty = lots * lotSize;
      const spreadDeviation = r.spreadDeviation != null ? Number(r.spreadDeviation) : 0;
      const ltpNum = getOptionPositionMarkPrice(r);
      let pnl = null;
      if (ltpNum != null) {
        pnl = r.side === 'SELL' ? (avgPrice - ltpNum) * qty : (ltpNum - avgPrice) * qty;
      }
      const tok = String(r.instrumentToken || '').trim();
      const gttLotsForPos = gttByToken[tok] ?? 0;
      const base = {
        id: r.id,
        instrumentToken: r.instrumentToken,
        displayName: r.displayName,
        optionInstrumentId: r.optionInstrumentId,
        strikeId: r.strikeId,
        strikePrice: r.strikePrice,
        optionType: r.optionType,
        side: r.side,
        lots,
        lotSize,
        quantity: r.side === 'SELL' ? -qty : qty,
        avgPrice,
        marginUsed: Number(r.marginUsed) || 0,
        brokerage: Number(r.brokerage) || 0,
        ltp: ltpNum,
        pnl,
        gttLots: gttLotsForPos,
        isClosed: false,
        productTag: productTypeToTag(r.productType, 'option'),
        createdAt: r.createdAt,
        lastAddedAt: r.lastAddedAt,
        isMcx: !!r.isMcx,
        isFuture: !!r.isFuture,
        leverageIntraday: r.leverageIntraday != null ? Number(r.leverageIntraday) : null,
        leverageCarry: r.leverageCarry != null ? Number(r.leverageCarry) : null,
        spreadDeviation: r.spreadDeviation != null ? Number(r.spreadDeviation) : 0,
        optionSpreadPercent: r.optionSpreadPercent != null ? Number(r.optionSpreadPercent) : null,
        optionSpreadCapRs: r.optionSpreadCapRs != null ? Number(r.optionSpreadCapRs) : null,
      };
      return attachPolicyFields(base, policySettings, { pnl });
    });
    const totalPnl = positions.reduce((s, p) => s + (p.pnl ?? 0), 0);

    let cryptoRows = [];
    try {
      cryptoRows = await query(
        `SELECT cp.id, cp.instrument_token AS instrumentToken, cp.display_name AS displayName,
                cp.crypto_instrument_id AS cryptoInstrumentId, cp.symbol, cp.side, cp.lots,
                cp.lot_size AS lotSize, cp.avg_price AS avgPrice, cp.brokerage, cp.status,
                cp.product_type AS productType, cp.created_at AS createdAt, cp.last_added_at AS lastAddedAt,
                ci.spread_deviation AS spreadDeviation, ci.tradingview_symbol AS tradingviewSymbol
         FROM crypto_positions cp
         JOIN crypto_instruments ci ON ci.id = cp.crypto_instrument_id
         WHERE cp.user_id = ? AND cp.status = 'open' AND cp.lots > 0
         ORDER BY cp.updated_at DESC`,
        [req.userId]
      );
    } catch (_) {}

    const cryptoPositions = (cryptoRows || []).map((r) => {
      const sym = parseCryptoToken(r.instrumentToken) || r.symbol;
      const spread = r.spreadDeviation ?? 0;
      const markSide = r.side === 'SELL' ? 'BUY' : 'SELL';
      const markLtp = sym ? getCryptoSpreadPrice(sym, spread, markSide) : null;
      const mapped = mapCryptoPositionRow(r, markLtp);
      return attachPolicyFields({
        ...mapped,
        spreadDeviation: Number(r.spreadDeviation) || mapped.spreadDeviation || 0,
        quantity: mapped.side === 'SELL' ? -mapped.quantity : mapped.quantity,
        gttLots: gttByToken[String(r.instrumentToken || '').trim()] ?? 0,
        isClosed: false,
        productTag: productTypeToTag(mapped.productType, 'crypto'),
        createdAt: r.createdAt,
        lastAddedAt: r.lastAddedAt,
        ltp: markLtp,
        openPnl: mapped.pnl,
      }, policySettings, { pnl: mapped.pnl });
    });

    const allPositions = [...positions, ...cryptoPositions];

    let intlPositions = [];
    try {
      const { getInternationalSpreadPrice, getInternationalInstrument } = await import('../lib/internationalPosition.js');
      const intlRows = await query(
        `SELECT ip.id, ip.instrument_token AS instrumentToken, ip.display_name AS displayName,
                ip.market, ip.symbol, ip.side, ip.lots, ip.lot_size AS lotSize, ip.avg_price AS avgPrice,
                ip.brokerage, ip.status, ip.product_type AS productType, ip.created_at AS createdAt,
                ip.last_added_at AS lastAddedAt,
                ip.instrument_id AS instrumentId, ip.margin_used AS marginUsed
         FROM international_positions ip
         WHERE ip.user_id = ? AND ip.status = 'open' AND ip.lots > 0
         ORDER BY ip.updated_at DESC`,
        [req.userId]
      );
      intlPositions = await Promise.all((intlRows || []).map(async (r) => {
        const inst = await getInternationalInstrument(r.market, r.instrumentId);
        const spread = inst?.spreadDeviation ?? 0;
        const markSide = r.side === 'SELL' ? 'BUY' : 'SELL';
        const markLtp = getInternationalSpreadPrice(r.instrumentToken, spread, markSide);
        const qty = Number(r.lots) * Number(r.lotSize);
        const avg = Number(r.avgPrice) || 0;
        const pnl = markLtp != null ? (r.side === 'BUY' ? (markLtp - avg) * qty : (avg - markLtp) * qty) : null;
        return attachPolicyFields({
          id: r.id,
          instrumentToken: r.instrumentToken,
          displayName: r.displayName,
          instrumentType: r.market,
          market: r.market,
          symbol: r.symbol,
          tradingviewSymbol: inst?.tradingviewSymbol || null,
          instrumentId: r.instrumentId,
          spreadDeviation: spread,
          side: r.side,
          lots: Number(r.lots),
          lotSize: Number(r.lotSize),
          quantity: r.side === 'SELL' ? -qty : qty,
          avgPrice: avg,
          marginUsed: Number(r.marginUsed) || 0,
          pnl,
          openPnl: pnl,
          ltp: markLtp,
          gttLots: gttByToken[String(r.instrumentToken || '').trim()] ?? 0,
          isClosed: false,
          productTag: productTypeToTag(r.productType, r.market),
          createdAt: r.createdAt,
          lastAddedAt: r.lastAddedAt,
        }, policySettings, { pnl });
      }));
    } catch (_) {}

    const combined = [...allPositions, ...intlPositions];
    const combinedTotalPnl = totalPnl + cryptoPositions.reduce((s, p) => s + (p.pnl ?? 0), 0)
      + intlPositions.reduce((s, p) => s + (p.pnl ?? 0), 0);
    const { attachPendingExitGttForUser } = await import('../lib/adminPendingGtt.js');
    const withGtt = await attachPendingExitGttForUser(combined, query, req.userId);
    res.json({ positions: withGtt, pnlMode, totalPnl: combinedTotalPnl });
  } catch (err) {
    console.error('[user/positions]', err);
    res.status(500).json({ error: 'Failed to fetch positions' });
  }
});

/**
 * GET /api/user/payment-details
 * Returns UPI ID, bank details, QR URL for Add Money (authenticated only).
 */
router.get('/payment-details', requireAuth, async (req, res) => {
  try {
    const details = await resolveUserDepositPaymentDetails(req.userId, query);
    res.json(details);
  } catch (err) {
    console.error('[user/payment-details]', err);
    res.status(500).json({ error: 'Failed to fetch payment details' });
  }
});

/**
 * POST /api/user/upload/deposit-screenshot
 * Uploads payment screenshot for deposit request. Returns { url }.
 */
router.post('/upload/deposit-screenshot', requireAuth, (req, res) => {
  depositUpload.single('file')(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message });
    if (!req.file) return res.status(400).json({ error: 'No file provided' });
    const url = `/uploads/deposits/${req.file.filename}`;
    res.json({ url });
  });
});

/**
 * POST /api/user/paper/add-balance
 * Paper trading only — instantly credits main wallet (virtual money).
 */
router.post('/paper/add-balance', requireAuth, async (req, res) => {
  try {
    if (!(await isPaperMode())) {
      return res.status(400).json({ error: 'Instant balance add is only available in paper trading mode.' });
    }
    const amountNum = Number(req.body?.amount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      return res.status(400).json({ error: 'Valid amount is required' });
    }
    if (amountNum > 100000000) {
      return res.status(400).json({ error: 'Amount exceeds maximum limit' });
    }

    const conn = await getConnection();
    try {
      await conn.beginTransaction();
      await conn.execute(
        'UPDATE users SET main_wallet_balance = main_wallet_balance + ? WHERE id = ?',
        [amountNum, req.userId]
      );
      await conn.execute(
        `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
         VALUES (?, 'paper_topup', 'Paper balance added', ?, ?, 'user', ?)`,
        [req.userId, `Added ₹${amountNum.toFixed(2)} virtual balance for paper trading`, amountNum, req.userId]
      );
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }

    const [rows] = await query('SELECT main_wallet_balance FROM users WHERE id = ?', [req.userId]);
    res.json({
      ok: true,
      amount: amountNum,
      main_wallet_balance: Number(rows?.[0]?.main_wallet_balance) || 0,
    });
  } catch (err) {
    console.error('[user/paper/add-balance]', err);
    res.status(500).json({ error: err.message || 'Failed to add balance' });
  }
});

/**
 * Load admin-configured wallet limits (₹). 0 = no minimum.
 */
async function getWalletLimits() {
  const rows = await query(
    "SELECT `key`, `value` FROM app_settings WHERE `key` IN ('min_deposit_amount', 'min_withdraw_amount', 'withdraw_timing_enabled', 'withdraw_allowed_start', 'withdraw_allowed_end')"
  );
  const map = {};
  for (const r of rows || []) map[r.key] = r.value;
  return {
    minDeposit: Math.max(0, Number(map.min_deposit_amount) || 0),
    minWithdraw: Math.max(0, Number(map.min_withdraw_amount) || 0),
    withdrawTimingEnabled: String(map.withdraw_timing_enabled || '0') === '1',
    withdrawAllowedStart: String(map.withdraw_allowed_start || '09:00').trim() || '09:00',
    withdrawAllowedEnd: String(map.withdraw_allowed_end || '18:00').trim() || '18:00',
  };
}

/** IST minutes since midnight from HH:mm. */
function parseHhMmToMinutes(str) {
  const raw = String(str || '').trim();
  if (!raw) return null;
  const [h, m] = raw.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

function getIstMinutesNow(now = new Date()) {
  const str = now.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  });
  const [h, m] = str.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** Inclusive window; overnight supported when start > end. */
function isWithinWithdrawWindow(nowMins, startMins, endMins) {
  if (startMins == null || endMins == null) return true;
  if (startMins === endMins) return true;
  if (startMins < endMins) return nowMins >= startMins && nowMins <= endMins;
  return nowMins >= startMins || nowMins <= endMins;
}

function assertWithdrawTimingAllowed(limits) {
  if (!limits?.withdrawTimingEnabled) return { ok: true };
  const startMins = parseHhMmToMinutes(limits.withdrawAllowedStart);
  const endMins = parseHhMmToMinutes(limits.withdrawAllowedEnd);
  const nowMins = getIstMinutesNow();
  if (isWithinWithdrawWindow(nowMins, startMins, endMins)) return { ok: true };
  return {
    ok: false,
    error: `Withdrawals are only allowed between ${limits.withdrawAllowedStart} and ${limits.withdrawAllowedEnd} IST`,
  };
}

/**
 * POST /api/user/deposit-request
 * Body: { amount, paymentReference?, screenshotUrl? }
 * Creates a pending deposit request. User pays via UPI/bank and submits.
 */
router.post('/deposit-request', requireAuth, async (req, res) => {
  try {
    if (await isPaperMode()) {
      return res.status(400).json({ error: 'Use Add Balance on the wallet page in paper trading mode.' });
    }
    const [depFlag] = await query(
      'SELECT enable_deposits FROM users WHERE id = ?',
      [req.userId]
    );
    if (Number(depFlag?.enable_deposits) === 0) {
      return res.status(403).json({ error: 'Deposits are disabled for your account. Contact support.' });
    }
    const { amount, paymentReference, screenshotUrl, paymentMethod, paymentAccountId } = req.body || {};
    const amountNum = Number(amount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      return res.status(400).json({ error: 'Valid amount is required' });
    }
    if (amountNum > 999999) {
      return res.status(400).json({ error: 'Amount exceeds maximum limit' });
    }
    const { minDeposit } = await getWalletLimits();
    if (minDeposit > 0 && amountNum < minDeposit) {
      return res.status(400).json({ error: `Minimum deposit is ₹${minDeposit.toLocaleString('en-IN')}` });
    }

    const payDetails = await resolveUserDepositPaymentDetails(req.userId, query);
    const payTarget = resolveDepositPaymentTargetFromDetails(payDetails, { paymentMethod, paymentAccountId });
    if (!payTarget.ok) {
      return res.status(400).json({ error: payTarget.error });
    }

    const ref = String(paymentReference || '').trim().slice(0, 120) || null;
    const screenshot = String(screenshotUrl || '').trim().slice(0, 255) || null;
    let usdtAmount = null;
    if (payTarget.paymentMethod === 'usdt' && payTarget.usdtConfig?.exchangeRate > 0) {
      usdtAmount = Math.round((amountNum / payTarget.usdtConfig.exchangeRate) * 1e8) / 1e8;
    }

    const [result] = await pool().execute(
      `INSERT INTO deposit_requests (user_id, amount, status, payment_reference, screenshot_url, payment_method, payment_account_id, payment_account_label, usdt_amount)
       VALUES (?, ?, 'pending', ?, ?, ?, ?, ?, ?)`,
      [
        req.userId,
        amountNum,
        ref,
        screenshot,
        payTarget.paymentMethod,
        payTarget.paymentAccountId,
        payTarget.paymentAccountLabel,
        usdtAmount,
      ]
    );
    const id = result.insertId;
    const reference = `DEP${String(id).padStart(6, '0')}`;

    notifyAdmins({
      type: 'deposits',
      permission: 'deposits',
      title: 'New deposit request',
      body: `₹${amountNum.toLocaleString('en-IN')} — ${reference}`,
      url: '/admin/deposit-requests',
      data: { depositId: String(id), reference },
    }).catch(() => {});

    emitDepositWebhook(id, 'deposit.created').catch(() => {});

    res.status(201).json({
      ok: true,
      depositRequest: {
        id,
        reference,
        amount: amountNum,
        status: 'pending',
      },
    });
  } catch (err) {
    console.error('[user/deposit-request]', err);
    res.status(500).json({ error: err.message || 'Failed to create deposit request' });
  }
});

/**
 * GET /api/user/deposit-requests
 * Returns user's deposit requests (pending and completed).
 */
router.get('/deposit-requests', requireAuth, async (req, res) => {
  try {
    const rows = await query(
      `SELECT id, amount, status, payment_reference AS paymentReference, screenshot_url AS screenshotUrl,
              payment_method AS paymentMethod, payment_account_label AS paymentAccountLabel, usdt_amount AS usdtAmount,
              rejection_note AS rejectionNote, created_at AS createdAt, completed_at AS completedAt
       FROM deposit_requests
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 50`,
      [req.userId]
    );
    const requests = (rows || []).map((r) => ({
      ...r,
      reference: `DEP${String(r.id).padStart(6, '0')}`,
      amount: Number(r.amount) || 0,
    }));
    res.json({ depositRequests: requests });
  } catch (err) {
    console.error('[user/deposit-requests]', err);
    res.status(500).json({ error: 'Failed to fetch deposit requests' });
  }
});

/**
 * POST /api/user/withdrawal-request
 * Body: { amount, upiId, accountName }
 * Creates a pending withdrawal request. Deducts from main_wallet when admin approves.
 */
router.post('/withdrawal-request', requireAuth, async (req, res) => {
  try {
    if (await isPaperMode()) {
      return res.status(400).json({ error: 'Withdrawals are not available in paper trading mode.' });
    }
    const [userRow] = await query(
      'SELECT enable_withdrawals FROM users WHERE id = ?',
      [req.userId]
    );
    if (!userRow) return res.status(404).json({ error: 'User not found' });
    if (Number(userRow.enable_withdrawals) === 0) {
      return res.status(403).json({ error: 'Withdrawals are disabled for your account. Contact support.' });
    }

    const { amount, upiId, accountName } = req.body || {};
    const amountNum = Number(amount);
    const upi = String(upiId || '').trim().slice(0, 120);
    const name = String(accountName || '').trim().slice(0, 120);

    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      return res.status(400).json({ error: 'Valid amount is required' });
    }
    if (amountNum > 999999) {
      return res.status(400).json({ error: 'Amount exceeds maximum limit' });
    }
    const limits = await getWalletLimits();
    const { minWithdraw } = limits;
    if (minWithdraw > 0 && amountNum < minWithdraw) {
      return res.status(400).json({ error: `Minimum withdrawal is ₹${minWithdraw.toLocaleString('en-IN')}` });
    }
    const timing = assertWithdrawTimingAllowed(limits);
    if (!timing.ok) {
      return res.status(400).json({ error: timing.error });
    }
    if (!upi) {
      return res.status(400).json({ error: 'UPI ID is required' });
    }
    if (!name) {
      return res.status(400).json({ error: 'Account name is required' });
    }

    let id;
    const conn = await getConnection();
    try {
      await conn.beginTransaction();

      const [users] = await conn.execute(
        'SELECT id, main_wallet_balance FROM users WHERE id = ? FOR UPDATE',
        [req.userId]
      );
      const user = users[0];
      if (!user) {
        await conn.rollback();
        return res.status(404).json({ error: 'User not found' });
      }
      const balance = Number(user.main_wallet_balance) || 0;
      if (balance < amountNum) {
        await conn.rollback();
        return res.status(400).json({
          error: 'Insufficient balance in main wallet',
          balance,
          required: amountNum,
        });
      }

      await conn.execute(
        'UPDATE users SET main_wallet_balance = main_wallet_balance - ? WHERE id = ?',
        [amountNum, req.userId]
      );
      const [result] = await conn.execute(
        `INSERT INTO withdrawal_requests (user_id, amount, upi_id, account_name, status)
         VALUES (?, ?, ?, ?, 'pending')`,
        [req.userId, amountNum, upi, name]
      );
      id = result.insertId;

      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }

    const reference = `WDR${String(id).padStart(6, '0')}`;

    notifyAdmins({
      type: 'withdrawals',
      permission: 'withdrawals',
      title: 'New withdrawal request',
      body: `₹${amountNum.toLocaleString('en-IN')} — ${reference}`,
      url: '/admin/withdrawals',
      data: { withdrawalId: String(id), reference },
    }).catch(() => {});

    emitWithdrawalWebhook(id, 'withdrawal.created').catch(() => {});

    res.status(201).json({
      ok: true,
      withdrawalRequest: {
        id,
        reference,
        amount: amountNum,
        status: 'pending',
      },
    });
  } catch (err) {
    console.error('[user/withdrawal-request]', err);
    res.status(500).json({ error: err.message || 'Failed to create withdrawal request' });
  }
});

/**
 * GET /api/user/withdrawal-requests
 * Returns user's withdrawal requests.
 */
router.get('/withdrawal-requests', requireAuth, async (req, res) => {
  try {
    const rows = await query(
      `SELECT id, amount, upi_id AS upiId, account_name AS accountName, status, rejection_note AS rejectionNote, created_at AS createdAt, completed_at AS completedAt
       FROM withdrawal_requests
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 50`,
      [req.userId]
    );
    const requests = (rows || []).map((r) => ({
      ...r,
      reference: `WDR${String(r.id).padStart(6, '0')}`,
      amount: Number(r.amount) || 0,
    }));
    res.json({ withdrawalRequests: requests });
  } catch (err) {
    console.error('[user/withdrawal-requests]', err);
    res.status(500).json({ error: 'Failed to fetch withdrawal requests' });
  }
});

/**
 * GET /api/user/transactions
 * Returns transaction log for the user (all types) with pagination.
 * Query: page (default 1), limit (default 30, max 50) — used for infinite scroll chunks.
 */
router.get('/transactions', requireAuth, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 30));
    const offset = (page - 1) * limit;
    const limitNum = Math.floor(limit);
    const offsetNum = Math.floor(offset);

    const countRows = await query('SELECT COUNT(*) AS total FROM transaction_log WHERE user_id = ?', [req.userId]);
    const total = Number(countRows?.[0]?.total ?? 0) || 0;

    const rows = await query(
      `SELECT id, type, title, description, amount, ref_type AS refType, ref_id AS refId, created_at AS createdAt
       FROM transaction_log
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT ${limitNum} OFFSET ${offsetNum}`,
      [req.userId]
    );
    const transactions = (Array.isArray(rows) ? rows : []).map((r) => {
      const refRaw = r.refId ?? r.ref_id;
      return {
        id: Number(r.id),
        type: r.type,
        title: r.title,
        description: r.description,
        amount: r.amount != null && r.amount !== "" ? Number(r.amount) : null,
        refType: r.refType ?? r.ref_type ?? null,
        refId: refRaw != null && refRaw !== "" ? Number(refRaw) : null,
        createdAt: r.createdAt ?? r.created_at,
      };
    });
    res.json({
      transactions,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    });
  } catch (err) {
    console.error('[user/transactions]', err);
    res.status(500).json({ error: 'Failed to fetch transactions' });
  }
});

async function enrichWatchlistItems(rows) {
  if (!rows?.length) return [];
  const { getNfoIndexByTokenMap, normalizeNfoIndexWatchlistRow } = await import('../lib/nfoIndexWatchlist.js');
  const nfoIndexMap = await getNfoIndexByTokenMap();
  const intlTables = {
    forex: 'forex_instruments',
    comex: 'comex_instruments',
    indices: 'indices_instruments',
    us_stocks: 'us_stocks_instruments',
  };

  return Promise.all(rows.map(async (row) => {
    row = await normalizeNfoIndexWatchlistRow(row, nfoIndexMap);
    let spreadDeviation = 0;
    let symbol = null;
    let tradingviewSymbol = null;
    const type = String(row.instrumentType || '').toLowerCase();
    const refId = row.optionInstrumentId || row.cryptoInstrumentId;

    try {
      if (type === 'crypto') {
        const id = row.cryptoInstrumentId;
        const rows2 = id
          ? await query('SELECT id, symbol, logo_url AS logoUrl, spread_deviation AS spreadDeviation, tradingview_symbol AS tradingviewSymbol FROM crypto_instruments WHERE id = ?', [id])
          : await query(
              'SELECT id, symbol, logo_url AS logoUrl, spread_deviation AS spreadDeviation, tradingview_symbol AS tradingviewSymbol FROM crypto_instruments WHERE LOWER(CONCAT("crypto:", symbol)) = ? OR LOWER(symbol) = ? LIMIT 1',
              [
                String(row.instrumentToken || '').toLowerCase(),
                String(row.instrumentToken || '').replace(/^crypto:/i, '').toLowerCase(),
              ]
            );
        if (rows2?.[0]) {
          symbol = rows2[0].symbol;
          spreadDeviation = rows2[0].spreadDeviation ?? 0;
          tradingviewSymbol = rows2[0].tradingviewSymbol;
          return {
            ...row,
            symbol,
            logoUrl: rows2[0].logoUrl || null,
            logo_url: rows2[0].logoUrl || null,
            spreadDeviation,
            tradingviewSymbol,
            cryptoInstrumentId: rows2[0].id,
            instrumentId: rows2[0].id,
          };
        }
      } else if (type === 'stock') {
        const rows2 = refId
          ? await query(
              'SELECT id, instrument_token AS instrumentToken, logo_url AS logoUrl, spread_deviation AS spreadDeviation FROM instruments WHERE id = ? AND is_active = 1',
              [refId]
            )
          : await query(
              'SELECT id, instrument_token AS instrumentToken, logo_url AS logoUrl, spread_deviation AS spreadDeviation FROM instruments WHERE instrument_token = ? AND is_active = 1 LIMIT 1',
              [row.instrumentToken]
            );
        if (rows2?.[0]) {
          spreadDeviation = rows2[0].spreadDeviation ?? 0;
          return {
            ...row,
            symbol,
            logoUrl: rows2[0].logoUrl || null,
            logo_url: rows2[0].logoUrl || null,
            spreadDeviation,
            tradingviewSymbol,
            optionInstrumentId: rows2[0].id,
            instrumentId: rows2[0].id,
          };
        }
      } else if (intlTables[type]) {
        const table = intlTables[type];
        const rows2 = refId
          ? await query(
              `SELECT id, symbol, logo_url AS logoUrl, spread_deviation AS spreadDeviation, tradingview_symbol AS tradingviewSymbol FROM ${table} WHERE id = ?`,
              [refId]
            )
          : await query(
              `SELECT id, symbol, logo_url AS logoUrl, spread_deviation AS spreadDeviation, tradingview_symbol AS tradingviewSymbol FROM ${table}
               WHERE REPLACE(UPPER(symbol), '/', '') = REPLACE(?, '/', '')
               OR UPPER(symbol) = UPPER(?) LIMIT 1`,
              [
                String(row.instrumentToken || '').split(':').pop() || '',
                String(row.instrumentToken || '').split(':').pop() || '',
              ]
            );
        if (rows2?.[0]) {
          symbol = rows2[0].symbol;
          spreadDeviation = rows2[0].spreadDeviation ?? 0;
          tradingviewSymbol = rows2[0].tradingviewSymbol;
          return {
            ...row,
            symbol,
            logoUrl: rows2[0].logoUrl || null,
            logo_url: rows2[0].logoUrl || null,
            spreadDeviation,
            tradingviewSymbol,
            optionInstrumentId: rows2[0].id,
            instrumentId: rows2[0].id,
          };
        }
      } else if (refId) {
        const rows2 = await query(
          'SELECT logo_url AS logoUrl, spread_deviation AS spreadDeviation FROM option_instruments WHERE id = ?',
          [refId]
        );
        if (rows2?.[0]) {
          spreadDeviation = rows2[0].spreadDeviation ?? 0;
          return {
            ...row,
            symbol,
            logoUrl: rows2[0].logoUrl || null,
            logo_url: rows2[0].logoUrl || null,
            spreadDeviation,
            tradingviewSymbol,
            instrumentId: refId,
          };
        }
      }
    } catch (_) {}

    return {
      ...row,
      symbol,
      logoUrl: row.logoUrl || row.logo_url || null,
      logo_url: row.logo_url || row.logoUrl || null,
      spreadDeviation,
      tradingviewSymbol,
      instrumentId: refId || row.optionInstrumentId || row.cryptoInstrumentId || null,
    };
  }));
}

async function cleanupStaleWatchlistItems(userId, slot = null) {
  const params = [userId];
  let slotClause = '';
  if (slot != null) {
    slotClause = ' AND w.slot = ?';
    params.push(slot);
  }
  await query(
    `DELETE w FROM user_watchlist w
     LEFT JOIN option_instrument_strikes s ON w.strike_id = s.id
     WHERE w.user_id = ?${slotClause}
       AND w.strike_id IS NOT NULL
       AND s.id IS NULL`,
    params
  );
}

/**
 * GET /api/user/watchlist
 * Returns user's watchlist items grouped by slot (1, 2, 3).
 * Filters out options where strike_id is set but strike was deleted.
 */
/**
 * GET /api/user/ohlc?tokens=1,2,3
 * Today's stored OHLC (prev close + open/high/low) for sparkline / day change.
 */
router.get('/ohlc', requireAuth, async (req, res) => {
  try {
    const { getOhlcForTokens } = await import('../lib/ohlcSync.js');
    const raw = String(req.query.tokens || '').trim();
    const tokens = raw
      ? raw.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 200)
      : [];
    const ohlc = await getOhlcForTokens(tokens);
    res.json({ ohlc, date: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) });
  } catch (err) {
    console.error('[user/ohlc]', err);
    res.status(500).json({ error: 'Failed to fetch OHLC' });
  }
});

/**
 * GET /api/user/sparkline?tokens=1,2,3
 * Real intraday closes (live samples + 5m history fill).
 */
router.get('/sparkline', requireAuth, async (req, res) => {
  try {
    const { hydrateSparklinesFromHistory, getSparklinesForTokens } = await import('../lib/sparklineCache.js');
    const raw = String(req.query.tokens || '').trim();
    const tokens = raw
      ? raw.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 24)
      : [];
    const fill = String(req.query.fill || '1') !== '0';
    const runHydrate = () =>
      hydrateSparklinesFromHistory(tokens, { maxTokens: 12, maxWallMs: 6000 });
    const sparklines = fill
      ? await Promise.race([
          runHydrate(),
          new Promise((resolve) =>
            setTimeout(() => resolve(getSparklinesForTokens(tokens)), 8000)
          ),
        ])
      : getSparklinesForTokens(tokens);
    res.json({ sparklines });
  } catch (err) {
    console.error('[user/sparkline]', err);
    res.status(500).json({ error: 'Failed to fetch sparklines' });
  }
});

router.get('/watchlist', requireAuth, async (req, res) => {
  try {
    await cleanupStaleWatchlistItems(req.userId);
    const rows = await query(
      `SELECT w.id, w.slot, w.sort_order AS sortOrder, w.instrument_token AS instrumentToken, w.display_name AS displayName,
              w.instrument_type AS instrumentType, w.option_instrument_id AS optionInstrumentId,
              w.crypto_instrument_id AS cryptoInstrumentId,
              w.strike_id AS strikeId, w.strike_price AS strikePrice, w.option_type AS optionType,
              w.created_at AS createdAt
       FROM user_watchlist w
       LEFT JOIN option_instrument_strikes s ON w.strike_id = s.id
       WHERE w.user_id = ?
         AND (w.strike_id IS NULL OR s.id IS NOT NULL)
       ORDER BY w.slot ASC, w.sort_order ASC, w.id ASC`,
      [req.userId]
    );
    const { visible, removeIds } = await filterWatchlistRowsForUser(req.userId, rows || []);
    if (removeIds.length) {
      await purgeBlockedWatchlistItems(req.userId, removeIds);
    }
    const enriched = await enrichWatchlistItems(visible);
    const bySlot = { 1: [], 2: [], 3: [] };
    for (const r of enriched) {
      const slot = Number(r.slot) || 1;
      if (bySlot[slot]) bySlot[slot].push(r);
    }
    res.json({ watchlist: bySlot });
  } catch (err) {
    console.error('[user/watchlist]', err);
    res.status(500).json({ error: 'Failed to fetch watchlist' });
  }
});

/**
 * POST/PATCH /api/user/watchlist/reorder
 * Body: { slot: 1|2|3, orderedIds: number[] }
 * Persists drag order for a watchlist slot.
 */
async function reorderWatchlistHandler(req, res) {
  try {
    const { slot, orderedIds } = req.body || {};
    const s = Number(slot);
    if (![1, 2, 3].includes(s)) {
      return res.status(400).json({ error: 'slot must be 1, 2, or 3' });
    }
    if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
      return res.status(400).json({ error: 'orderedIds must be a non-empty array' });
    }

    const ids = orderedIds.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0);
    if (ids.length !== orderedIds.length) {
      return res.status(400).json({ error: 'orderedIds must contain valid item ids' });
    }
    if (new Set(ids).size !== ids.length) {
      return res.status(400).json({ error: 'orderedIds must not contain duplicates' });
    }

    await cleanupStaleWatchlistItems(req.userId, s);

    const validInSlot = await query(
      `SELECT w.id FROM user_watchlist w
       LEFT JOIN option_instrument_strikes s ON w.strike_id = s.id
       WHERE w.user_id = ? AND w.slot = ?
         AND (w.strike_id IS NULL OR s.id IS NOT NULL)
       ORDER BY w.sort_order ASC, w.id ASC`,
      [req.userId, s]
    );
    const validIds = (validInSlot || []).map((row) => Number(row.id));
    const validSet = new Set(validIds);
    for (const id of ids) {
      if (!validSet.has(id)) {
        return res.status(400).json({ error: 'One or more watchlist items are invalid for this slot' });
      }
    }

    const sentSet = new Set(ids);
    const remaining = validIds.filter((id) => !sentSet.has(id));
    const finalOrder = [...ids, ...remaining];

    for (let i = 0; i < finalOrder.length; i++) {
      await query('UPDATE user_watchlist SET sort_order = ? WHERE id = ? AND user_id = ? AND slot = ?', [
        i,
        finalOrder[i],
        req.userId,
        s,
      ]);
    }

    res.json({ ok: true });
  } catch (err) {
    console.error('[user/watchlist reorder]', err);
    res.status(500).json({ error: err?.message || 'Failed to reorder watchlist' });
  }
}

router.patch('/watchlist/reorder', requireAuth, reorderWatchlistHandler);
router.post('/watchlist/reorder', requireAuth, reorderWatchlistHandler);

/**
 * DELETE /api/user/watchlist/:id
 * Removes item from user's watchlist.
 */
router.delete('/watchlist/:id', requireAuth, async (req, res) => {
  try {
    const id = req.params.id;
    const result = await query('DELETE FROM user_watchlist WHERE id = ? AND user_id = ?', [id, req.userId]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Watchlist item not found' });
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('[user/watchlist delete]', err);
    res.status(500).json({ error: 'Failed to remove from watchlist' });
  }
});

/**
 * GET /api/user/my-fds
 * Returns user's active FD investments with plan details, next payout, closure amount.
 */
router.get('/my-fds', requireAuth, async (req, res) => {
  try {
    if (await isPaperMode()) {
      return res.json({ investments: [] });
    }
    const rows = await query(
      `SELECT i.id, i.fd_plan_id AS fdPlanId, i.amount, i.status, i.started_at AS startedAt, i.next_payout_at AS nextPayoutAt, i.closed_at AS closedAt,
              p.name AS planName, p.min_investment AS minInvestment, p.max_investment AS maxInvestment,
              p.return_percentage AS returnPercentage, p.return_frequency AS returnFrequency
       FROM user_fd_investments i
       JOIN fd_plans p ON p.id = i.fd_plan_id
       WHERE i.user_id = ? AND i.status = 'active'
       ORDER BY i.started_at DESC`,
      [req.userId]
    );
    const DAYS = { daily: 1, weekly: 7, monthly: 30, yearly: 365 };
    const investments = (rows || []).map((r) => {
      const amount = Number(r.amount);
      const returnPct = Number(r.returnPercentage) || 0;
      const freq = (r.returnFrequency || 'monthly').toLowerCase();
      const interestPerPeriod = amount * (returnPct / 100);
      let nextPayoutAt = r.nextPayoutAt;
      if (!nextPayoutAt) {
        const daysPerPeriod = DAYS[freq] || 30;
        const startedAt = r.startedAt ? new Date(r.startedAt) : new Date();
        const d = new Date(startedAt);
        d.setDate(d.getDate() + daysPerPeriod);
        nextPayoutAt = d;
      }
      if (nextPayoutAt && typeof nextPayoutAt.toISOString === 'function') nextPayoutAt = nextPayoutAt.toISOString();
      if (nextPayoutAt && typeof nextPayoutAt !== 'string') nextPayoutAt = new Date(nextPayoutAt).toISOString();
      return {
        id: r.id,
        fdPlanId: r.fdPlanId,
        planName: r.planName,
        amount,
        status: r.status,
        startedAt: r.startedAt,
        nextPayoutAt: nextPayoutAt || null,
        nextPayoutAmount: interestPerPeriod,
        principalAmount: amount,
        returnFrequency: freq,
      };
    });
    res.json({ investments });
  } catch (err) {
    console.error('[user/my-fds]', err);
    res.status(500).json({ investments: [], error: err?.message || 'Failed to fetch bot deployments' });
  }
});

/**
 * POST /api/user/fd-invest
 * Body: { fdPlanId, amount }
 * Invests in an FD plan. Deducts from main wallet.
 */
router.post('/fd-invest', requireAuth, async (req, res) => {
  try {
    if (await isPaperMode()) {
      return res.status(400).json({ error: 'Algo trading is not available in paper trading mode.' });
    }
    const { fdPlanId, amount } = req.body || {};
    const planId = Number(fdPlanId);
    const amt = Number(amount);
    if (!Number.isFinite(planId) || planId <= 0) {
      return res.status(400).json({ error: 'Invalid algo bot' });
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      return res.status(400).json({ error: 'Invalid amount' });
    }

    const planRows = await query(
      `SELECT id, name, min_investment, max_investment, return_percentage, return_frequency, is_active
       FROM fd_plans WHERE id = ?`,
      [planId]
    );
    const plan = planRows?.[0];
    if (!plan || !plan.is_active) {
      return res.status(404).json({ error: 'Algo bot not found or inactive' });
    }
    const minInv = Number(plan.min_investment) || 0;
    const maxInv = Number(plan.max_investment) || 0;
    const DAYS = { daily: 1, weekly: 7, monthly: 30, yearly: 365 };
    const daysPerPeriod = DAYS[(plan.return_frequency || 'monthly').toLowerCase()] || 30;
    if (amt < minInv || amt > maxInv) {
      return res.status(400).json({
        error: `Amount must be between ₹${minInv.toLocaleString()} and ₹${maxInv.toLocaleString()}`,
      });
    }

    const conn = await getConnection();
    let investmentId;
    try {
      await conn.beginTransaction();
      const [users] = await conn.execute(
        'SELECT id, main_wallet_balance FROM users WHERE id = ? FOR UPDATE',
        [req.userId]
      );
      const user = users?.[0];
      if (!user) {
        await conn.rollback();
        return res.status(404).json({ error: 'User not found' });
      }
      const balance = Number(user.main_wallet_balance) || 0;
      if (balance < amt) {
        await conn.rollback();
        return res.status(400).json({ error: 'Insufficient balance in main wallet' });
      }

      await conn.execute(
        'UPDATE users SET main_wallet_balance = main_wallet_balance - ? WHERE id = ?',
        [amt, req.userId]
      );
      const [ins] = await conn.execute(
        `INSERT INTO user_fd_investments (user_id, fd_plan_id, amount, status, next_payout_at)
         VALUES (?, ?, ?, 'active', DATE_ADD(CURRENT_TIMESTAMP, INTERVAL ? DAY))`,
        [req.userId, planId, amt, daysPerPeriod]
      );
      investmentId = ins.insertId;
      await conn.execute(
        `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
         VALUES (?, 'fd_invest', 'Bot Deploy', ?, ?, 'user_fd_investment', ?)`,
        [req.userId, `Algo ${plan.name} - ₹${amt.toFixed(2)} deployed`, -amt, investmentId]
      );
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }

    const invRows = await query(
      `SELECT i.id, i.amount, i.started_at AS startedAt, p.name AS planName, p.return_frequency AS returnFrequency
       FROM user_fd_investments i
       JOIN fd_plans p ON p.id = i.fd_plan_id
       WHERE i.id = ?`,
      [investmentId]
    );
    res.status(201).json({
      ok: true,
      investment: invRows?.[0]
        ? {
            id: invRows[0].id,
            amount: Number(invRows[0].amount),
            startedAt: invRows[0].startedAt,
            planName: invRows[0].planName,
            returnFrequency: invRows[0].returnFrequency,
          }
        : null,
    });
  } catch (err) {
    console.error('[user/fd-invest]', err);
    res.status(500).json({ error: err?.message || 'Failed to deploy algo bot' });
  }
});

/**
 * POST /api/user/fd-close
 * Body: { investmentId }
 * Closes an FD investment and returns principal amount only to main wallet.
 */
router.post('/fd-close', requireAuth, async (req, res) => {
  try {
    if (await isPaperMode()) {
      return res.status(400).json({ error: 'Algo trading is not available in paper trading mode.' });
    }
    const { investmentId } = req.body || {};
    const id = Number(investmentId);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid investment ID' });
    }

    const invRows = await query(
      `SELECT i.id, i.user_id, i.amount, i.status,
              p.name AS planName
       FROM user_fd_investments i
       JOIN fd_plans p ON p.id = i.fd_plan_id
       WHERE i.id = ? AND i.user_id = ?`,
      [id, req.userId]
    );
    const inv = invRows?.[0];
    if (!inv || inv.status !== 'active') {
      return res.status(404).json({ error: 'Bot deployment not found or already stopped' });
    }

    const principalAmount = Number(inv.amount);

    const conn = await getConnection();
    try {
      await conn.beginTransaction();
      await conn.execute(
        'UPDATE users SET main_wallet_balance = main_wallet_balance + ? WHERE id = ?',
        [principalAmount, req.userId]
      );
      await conn.execute(
        `UPDATE user_fd_investments SET status = 'closed', closed_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?`,
        [id, req.userId]
      );
      await conn.execute(
        `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
         VALUES (?, 'fd_close', 'Bot Stopped', ?, ?, 'user_fd_investment', ?)`,
        [req.userId, `Algo ${inv.planName} stopped - capital ₹${principalAmount.toFixed(2)} returned`, principalAmount, id]
      );
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }

    res.json({
      ok: true,
      principalAmount,
      message: `Bot stopped. ₹${principalAmount.toFixed(2)} (capital) credited to main wallet.`,
    });
  } catch (err) {
    console.error('[user/fd-close]', err);
    res.status(500).json({ error: err?.message || 'Failed to stop bot' });
  }
});

/**
 * POST /api/user/watchlist
 * Body: { slot, instrumentToken, displayName, instrumentType?, optionInstrumentId?, strikePrice?, optionType? }
 * Adds item to user's watchlist slot (1, 2, or 3).
 */
router.post('/watchlist', requireAuth, async (req, res) => {
  try {
    const { slot, instrumentToken, displayName, instrumentType, optionInstrumentId, cryptoInstrumentId, strikeId, strikePrice, optionType } = req.body || {};
    const userId = req.userId;

    const s = Number(slot);
    if (![1, 2, 3].includes(s)) {
      return res.status(400).json({ error: 'slot must be 1, 2, or 3' });
    }
    if (!instrumentToken || !displayName) {
      return res.status(400).json({ error: 'instrumentToken and displayName are required' });
    }

    const token = String(instrumentToken).trim();
    const name = String(displayName).trim().slice(0, 120);
    const strikeIdVal = strikeId != null ? Number(strikeId) : null;

    const { coerceWatchlistAddPayload } = await import('../lib/nfoIndexWatchlist.js');
    const coerced = await coerceWatchlistAddPayload({
      slot: s,
      instrumentToken: token,
      displayName: name,
      instrumentType,
      optionInstrumentId,
      cryptoInstrumentId,
      strikeId: strikeIdVal,
      strikePrice,
      optionType,
    });

    await assertWatchlistItemAllowed(userId, {
      instrumentType: coerced.instrumentType,
      optionInstrumentId: coerced.optionInstrumentId,
      cryptoInstrumentId: coerced.cryptoInstrumentId,
      optionType: coerced.optionType,
    });

    await query('UPDATE user_watchlist SET sort_order = sort_order + 1 WHERE user_id = ? AND slot = ?', [userId, s]);

    await query(
      `INSERT INTO user_watchlist (user_id, slot, sort_order, instrument_token, display_name, instrument_type, option_instrument_id, crypto_instrument_id, strike_id, strike_price, option_type)
       VALUES (?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE display_name = VALUES(display_name), instrument_type = VALUES(instrument_type), option_instrument_id = VALUES(option_instrument_id), crypto_instrument_id = VALUES(crypto_instrument_id), strike_id = VALUES(strike_id), option_type = VALUES(option_type), created_at = CURRENT_TIMESTAMP`,
      [
        userId,
        s,
        token,
        name,
        coerced.instrumentType || 'option',
        coerced.optionInstrumentId || null,
        coerced.cryptoInstrumentId || null,
        strikeIdVal,
        coerced.strikePrice != null ? Number(coerced.strikePrice) : (strikePrice != null ? Number(strikePrice) : null),
        coerced.optionType || null,
      ]
    );

    res.status(201).json({ ok: true });
  } catch (err) {
    if (err?.status) return res.status(err.status).json({ error: err.message, code: err.code });
    console.error('[user/watchlist]', err);
    res.status(500).json({ error: 'Failed to add to watchlist' });
  }
});

/**
 * GET /api/user/subscription
 * Paper mode premium subscription status.
 */
router.get('/subscription', requireAuth, async (req, res) => {
  try {
    const paper = await isPaperMode();
    const subscription = await getUserSubscription(req.userId);
    const pending_order = await getPendingSubscriptionOrder(req.userId);
    res.json({
      paper_mode: paper,
      premium_required: paper && !subscription.active,
      subscription,
      pending_order,
    });
  } catch (err) {
    console.error('[user/subscription]', err);
    res.status(500).json({ error: 'Failed to fetch subscription' });
  }
});

/**
 * POST /api/user/subscription/start
 * Creates order_id and returns Razorpay gateway payment URL.
 */
router.post('/subscription/start', requireAuth, async (req, res) => {
  try {
    const paper = await isPaperMode();
    if (!paper) {
      return res.status(400).json({ error: 'Subscriptions are only required in paper trading mode' });
    }
    const rows = await query('SELECT name, email, phone FROM users WHERE id = ?', [req.userId]);
    const user = rows[0];
    const orderId = await createSubscriptionOrder(req.userId);
    const paymentUrl = buildPaymentUrl(orderId, user);
    res.json({ order_id: orderId, payment_url: paymentUrl });
  } catch (err) {
    console.error('[user/subscription/start]', err);
    res.status(500).json({ error: err.message || 'Failed to start subscription payment' });
  }
});

/**
 * POST /api/user/subscription/confirm
 * Body: { order_id }
 * Verifies payment via gateway status API and activates 30-day subscription.
 */
router.post('/subscription/confirm', requireAuth, async (req, res) => {
  try {
    let orderId = String(req.body?.order_id || '').trim();
    if (!orderId) {
      const pending = await getPendingSubscriptionOrder(req.userId);
      if (!pending?.order_id) {
        return res.status(400).json({ error: 'order_id is required' });
      }
      orderId = pending.order_id;
    }

    const orderRows = await query(
      'SELECT id, status FROM subscription_orders WHERE order_id = ? AND user_id = ?',
      [orderId, req.userId]
    );
    if (!orderRows[0]) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (orderRows[0].status === 'paid') {
      const subscription = await getUserSubscription(req.userId);
      return res.json({ message: 'Subscription already active', subscription });
    }

    const status = await checkGatewayStatus(orderId);
    if (!status?.success) {
      return res.status(502).json({ error: status?.message || 'Unable to verify payment with gateway' });
    }
    if (!status.is_paid) {
      return res.status(402).json({
        error: 'Payment not completed yet',
        gateway_status: status.status,
        is_paid: false,
      });
    }

    const subscription = await activateSubscription(req.userId, orderId);
    res.json({ message: 'Premium subscription activated', subscription });
  } catch (err) {
    console.error('[user/subscription/confirm]', err);
    res.status(500).json({ error: err.message || 'Failed to confirm subscription' });
  }
});

/* ─── NOTIFICATIONS CENTER ───────────────────────────────────── */

router.get('/notifications', requireAuth, async (req, res) => {
  try {
    const userRows = await query('SELECT role FROM users WHERE id = ? LIMIT 1', [req.userId]);
    if (!userRows.length) return res.status(404).json({ error: 'User not found' });
    const userRole = userRows[0].role;

    const where = userNotificationWhereSql('n');
    const rows = await query(
      `SELECT n.id, n.title, n.message, n.enable_popup, n.image_url, n.created_at,
              IFNULL(un.is_read, 0) AS is_read, IFNULL(un.popup_shown, 0) AS popup_shown
       FROM notifications n
       LEFT JOIN user_notifications un ON un.notification_id = n.id AND un.user_id = ?
       WHERE ${where}
       ORDER BY n.created_at DESC
       LIMIT 100`,
      [req.userId, userRole, req.userId, req.userId]
    );
    res.json(rows);
  } catch (err) {
    console.error('[user/notifications/list]', err);
    res.status(500).json({ error: err.message || 'Failed to list notifications' });
  }
});

router.post('/notifications/:id/read', requireAuth, async (req, res) => {
  try {
    const notificationId = Number(req.params.id);
    await query(
      `INSERT INTO user_notifications (user_id, notification_id, is_read, read_at)
       VALUES (?, ?, 1, NOW())
       ON DUPLICATE KEY UPDATE is_read = 1, read_at = NOW()`,
      [req.userId, notificationId]
    );
    res.json({ success: true });
  } catch (err) {
    console.error('[user/notifications/read]', err);
    res.status(500).json({ error: err.message || 'Failed to mark notification as read' });
  }
});

router.post('/notifications/popup-shown', requireAuth, async (req, res) => {
  try {
    const { notificationIds } = req.body;
    if (!Array.isArray(notificationIds) || notificationIds.length === 0) {
      return res.status(400).json({ error: 'notificationIds must be a non-empty array' });
    }
    for (const nid of notificationIds) {
      await query(
        `INSERT INTO user_notifications (user_id, notification_id, popup_shown)
         VALUES (?, ?, 1)
         ON DUPLICATE KEY UPDATE popup_shown = 1`,
        [req.userId, Number(nid)]
      );
    }
    res.json({ success: true });
  } catch (err) {
    console.error('[user/notifications/popup-shown]', err);
    res.status(500).json({ error: err.message || 'Failed to update popup status' });
  }
});

router.post('/notifications/read-all', requireAuth, async (req, res) => {
  try {
    const userRows = await query('SELECT role FROM users WHERE id = ? LIMIT 1', [req.userId]);
    if (!userRows.length) return res.status(404).json({ error: 'User not found' });
    const userRole = userRows[0].role;

    // Find all notifications matching this user's criteria
    const where = userNotificationWhereSql('n');
    const matchingNotifications = await query(
      `SELECT n.id FROM notifications n WHERE ${where}`,
      [userRole, req.userId, req.userId]
    );

    for (const n of matchingNotifications) {
      await query(
        `INSERT INTO user_notifications (user_id, notification_id, is_read, read_at)
         VALUES (?, ?, 1, NOW())
         ON DUPLICATE KEY UPDATE is_read = 1, read_at = NOW()`,
        [req.userId, n.id]
      );
    }
    res.json({ success: true });
  } catch (err) {
    console.error('[user/notifications/read-all]', err);
    res.status(500).json({ error: err.message || 'Failed to mark all notifications as read' });
  }
});

/* ─── FCM PUSH TOKENS ─────────────────────────────────────────── */

router.post('/fcm-token', requireAuth, async (req, res) => {
  try {
    const { token, platform = 'web' } = req.body;
    if (!token || typeof token !== 'string' || token.length < 20) {
      return res.status(400).json({ error: 'Valid FCM token is required' });
    }
    const plat = ['web', 'android', 'ios'].includes(platform) ? platform : 'web';
    const ua = String(req.headers['user-agent'] || '').slice(0, 512);

    await query(
      `INSERT INTO user_fcm_tokens (user_id, token, platform, user_agent)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE platform = VALUES(platform), user_agent = VALUES(user_agent), updated_at = NOW()`,
      [req.userId, token.trim(), plat, ua || null]
    );

    // One device token belongs to one user — move it from any previous account on this device
    await query(
      'DELETE FROM user_fcm_tokens WHERE token = ? AND user_id != ?',
      [token.trim(), req.userId]
    );

    const { pruneUserFcmTokens } = await import('../lib/fcmService.js');
    await pruneUserFcmTokens(req.userId, token.trim());

    res.json({ success: true });
  } catch (err) {
    console.error('[user/fcm-token]', err);
    res.status(500).json({ error: err.message || 'Failed to save FCM token' });
  }
});

router.delete('/fcm-token', requireAuth, async (req, res) => {
  try {
    const { token } = req.body;
    if (token) {
      await query('DELETE FROM user_fcm_tokens WHERE user_id = ? AND token = ?', [req.userId, token]);
    } else {
      await query('DELETE FROM user_fcm_tokens WHERE user_id = ?', [req.userId]);
    }
    res.json({ success: true });
  } catch (err) {
    console.error('[user/fcm-token/delete]', err);
    res.status(500).json({ error: err.message || 'Failed to remove FCM token' });
  }
});

router.get('/push-status', requireAuth, async (req, res) => {
  try {
    const tokens = await query(
      'SELECT id, platform, LEFT(token, 24) AS token_preview, updated_at FROM user_fcm_tokens WHERE user_id = ? ORDER BY updated_at DESC',
      [req.userId]
    );
    const [enabledRow] = await query(
      "SELECT `value` FROM app_settings WHERE `key` = 'firebase_enabled' LIMIT 1"
    );
    const [vapidRow] = await query(
      "SELECT `value` FROM app_settings WHERE `key` = 'firebase_vapid_key' LIMIT 1"
    );
    res.json({
      fcmEnabled: enabledRow?.value === '1',
      hasVapidKey: !!(vapidRow?.value && String(vapidRow.value).trim()),
      registeredDevices: tokens.length,
      accountRegistered: tokens.length > 0,
      pushActive: enabledRow?.value === '1' && tokens.length > 0,
      devices: tokens,
      hint: tokens.length
        ? 'Device registered. If push does not appear, keep the tab in background and send again.'
        : 'Enable notifications in Profile → Settings to register your device for push.',
    });
  } catch (err) {
    console.error('[user/push-status]', err);
    res.status(500).json({ error: err.message || 'Failed to load push status' });
  }
});

export default router;
