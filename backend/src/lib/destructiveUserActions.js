const TRADE_LOG_TYPES = [
  'stock_buy',
  'stock_sell',
  'option_buy',
  'option_sell',
  'option_close',
  'option_gtt',
  'option_gtt_exec',
  'us_stock_buy',
  'us_stock_sell',
  'crypto_buy',
  'crypto_sell',
  'crypto_close',
  'intl_buy',
  'intl_sell',
  'intl_close',
  'portfolio_square_off',
  'intraday_square_off',
  'carry_forward',
];

async function remove(conn, sql, params) {
  const [result] = await conn.execute(sql, params);
  return Number(result.affectedRows) || 0;
}

async function loadTarget(conn, userId) {
  const [rows] = await conn.execute(
    `SELECT id, name, email, phone, role, status, own_refer_code AS ownReferCode
     FROM users WHERE id = ? LIMIT 1 FOR UPDATE`,
    [userId]
  );
  if (!rows[0]) {
    const error = new Error('User not found');
    error.status = 404;
    throw error;
  }
  return rows[0];
}

async function countProtectedTradingRows(conn, userId) {
  const [rows] = await conn.execute(
    `SELECT
       (SELECT COUNT(*) FROM stock_positions WHERE user_id = ? AND status = 'open') +
       (SELECT COUNT(*) FROM option_positions WHERE user_id = ? AND status = 'open') +
       (SELECT COUNT(*) FROM crypto_positions WHERE user_id = ? AND status = 'open') +
       (SELECT COUNT(*) FROM international_positions WHERE user_id = ? AND status = 'open') +
       (SELECT COUNT(*) FROM us_stock_positions WHERE user_id = ? AND status = 'open')
         AS openPositions,
       (SELECT COUNT(*) FROM option_gtt_orders WHERE user_id = ? AND status = 'pending') +
       (SELECT COUNT(*) FROM crypto_gtt_orders WHERE user_id = ? AND status = 'pending') +
       (SELECT COUNT(*) FROM market_gtt_orders WHERE user_id = ? AND status = 'pending')
         AS pendingOrders`,
    [userId, userId, userId, userId, userId, userId, userId, userId]
  );
  return {
    openPositions: Number(rows[0]?.openPositions) || 0,
    pendingOrders: Number(rows[0]?.pendingOrders) || 0,
  };
}

export async function clearUserTradingHistory(conn, userId, actor) {
  const target = await loadTarget(conn, userId);
  if (!['user', 'distributor'].includes(target.role)) {
    const error = new Error('Trading records can only be cleared for client accounts');
    error.status = 400;
    throw error;
  }

  const protectedBefore = await countProtectedTradingRows(conn, userId);
  const counts = {};

  counts.transactionLogs = await remove(
    conn,
    `DELETE tl FROM transaction_log tl
     WHERE tl.user_id = ?
       AND tl.type IN (${TRADE_LOG_TYPES.map(() => '?').join(', ')})
       AND NOT (
         (tl.ref_type = 'stock_position' AND EXISTS (
           SELECT 1 FROM stock_positions p
           WHERE p.id = tl.ref_id AND p.user_id = tl.user_id AND p.status = 'open'
         ))
         OR (tl.ref_type = 'option_position' AND EXISTS (
           SELECT 1 FROM option_positions p
           WHERE p.id = tl.ref_id AND p.user_id = tl.user_id AND p.status = 'open'
         ))
         OR (tl.ref_type = 'crypto_position' AND EXISTS (
           SELECT 1 FROM crypto_positions p
           WHERE p.id = tl.ref_id AND p.user_id = tl.user_id AND p.status = 'open'
         ))
         OR (tl.ref_type = 'international_position' AND EXISTS (
           SELECT 1 FROM international_positions p
           WHERE p.id = tl.ref_id AND p.user_id = tl.user_id AND p.status = 'open'
         ))
         OR (tl.ref_type = 'us_stock_position' AND EXISTS (
           SELECT 1 FROM us_stock_positions p
           WHERE p.id = tl.ref_id AND p.user_id = tl.user_id AND p.status = 'open'
         ))
       )`,
    [userId, ...TRADE_LOG_TYPES]
  );
  counts.orderAttempts = await remove(conn, 'DELETE FROM order_attempts WHERE user_id = ?', [userId]);
  counts.legacyStockOrders = await remove(conn, 'DELETE FROM stock_orders WHERE user_id = ?', [userId]);
  counts.optionGttOrders = await remove(
    conn,
    "DELETE FROM option_gtt_orders WHERE user_id = ? AND status <> 'pending'",
    [userId]
  );
  counts.cryptoGttOrders = await remove(
    conn,
    "DELETE FROM crypto_gtt_orders WHERE user_id = ? AND status <> 'pending'",
    [userId]
  );
  counts.marketGttOrders = await remove(
    conn,
    "DELETE FROM market_gtt_orders WHERE user_id = ? AND status <> 'pending'",
    [userId]
  );
  counts.stockPositions = await remove(
    conn,
    "DELETE FROM stock_positions WHERE user_id = ? AND status = 'closed'",
    [userId]
  );
  counts.optionPositions = await remove(
    conn,
    "DELETE FROM option_positions WHERE user_id = ? AND status = 'closed'",
    [userId]
  );
  counts.cryptoPositions = await remove(
    conn,
    "DELETE FROM crypto_positions WHERE user_id = ? AND status = 'closed'",
    [userId]
  );
  counts.internationalPositions = await remove(
    conn,
    "DELETE FROM international_positions WHERE user_id = ? AND status = 'closed'",
    [userId]
  );
  counts.usStockPositions = await remove(
    conn,
    "DELETE FROM us_stock_positions WHERE user_id = ? AND status = 'closed'",
    [userId]
  );

  const protectedAfter = await countProtectedTradingRows(conn, userId);
  if (
    protectedAfter.openPositions !== protectedBefore.openPositions
    || protectedAfter.pendingOrders !== protectedBefore.pendingOrders
  ) {
    throw new Error('Safety check failed: open positions or pending orders changed');
  }

  await conn.execute(
    `INSERT INTO destructive_action_audit
       (actor_user_id, actor_email, action, target_user_id, target_snapshot, result_summary)
     VALUES (?, ?, 'clear_trading_history', ?, ?, ?)`,
    [
      actor.userId,
      actor.email || null,
      userId,
      JSON.stringify(target),
      JSON.stringify({ ...counts, preserved: protectedAfter }),
    ]
  );

  return { target, counts, preserved: protectedAfter };
}

/** Remove all rows tied to a client/distributor before deleting the users row. */
async function purgeAllUserRecords(conn, userId) {
  const counts = {};

  counts.authSessions = await remove(conn, 'DELETE FROM user_auth_sessions WHERE user_id = ?', [userId]);
  counts.authOtpChallenges = await remove(conn, 'DELETE FROM auth_otp_challenges WHERE user_id = ?', [userId]);
  counts.transactionLogs = await remove(conn, 'DELETE FROM transaction_log WHERE user_id = ?', [userId]);
  counts.orderAttempts = await remove(conn, 'DELETE FROM order_attempts WHERE user_id = ?', [userId]);
  counts.stockOrders = await remove(conn, 'DELETE FROM stock_orders WHERE user_id = ?', [userId]);
  counts.stockPositions = await remove(conn, 'DELETE FROM stock_positions WHERE user_id = ?', [userId]);
  counts.optionPositions = await remove(conn, 'DELETE FROM option_positions WHERE user_id = ?', [userId]);
  counts.optionGttOrders = await remove(conn, 'DELETE FROM option_gtt_orders WHERE user_id = ?', [userId]);
  counts.cryptoPositions = await remove(conn, 'DELETE FROM crypto_positions WHERE user_id = ?', [userId]);
  counts.cryptoGttOrders = await remove(conn, 'DELETE FROM crypto_gtt_orders WHERE user_id = ?', [userId]);
  counts.internationalPositions = await remove(conn, 'DELETE FROM international_positions WHERE user_id = ?', [
    userId,
  ]);
  counts.usStockPositions = await remove(conn, 'DELETE FROM us_stock_positions WHERE user_id = ?', [userId]);
  counts.marketGttOrders = await remove(conn, 'DELETE FROM market_gtt_orders WHERE user_id = ?', [userId]);
  counts.carryForwardLogs = await remove(conn, 'DELETE FROM carry_forward_logs WHERE user_id = ?', [userId]);
  counts.watchlist = await remove(conn, 'DELETE FROM user_watchlist WHERE user_id = ?', [userId]);
  counts.depositRequests = await remove(conn, 'DELETE FROM deposit_requests WHERE user_id = ?', [userId]);
  counts.withdrawalRequests = await remove(conn, 'DELETE FROM withdrawal_requests WHERE user_id = ?', [userId]);
  counts.kycRequests = await remove(conn, 'DELETE FROM kyc_requests WHERE user_id = ?', [userId]);
  counts.fdInvestments = await remove(conn, 'DELETE FROM user_fd_investments WHERE user_id = ?', [userId]);
  counts.subscriptionOrders = await remove(conn, 'DELETE FROM subscription_orders WHERE user_id = ?', [userId]);
  counts.referralTransferRequests = await remove(
    conn,
    'DELETE FROM referral_transfer_requests WHERE user_id = ?',
    [userId]
  );
  counts.distributorWithdrawalRequests = await remove(
    conn,
    'DELETE FROM distributor_withdrawal_requests WHERE user_id = ?',
    [userId]
  );
  counts.userBrokerageSettings = await remove(conn, 'DELETE FROM user_brokerage_settings WHERE user_id = ?', [userId]);
  counts.userLeverageSettings = await remove(conn, 'DELETE FROM user_leverage_settings WHERE user_id = ?', [userId]);
  counts.userNotifications = await remove(conn, 'DELETE FROM user_notifications WHERE user_id = ?', [userId]);
  counts.notificationRecipients = await remove(conn, 'DELETE FROM notification_recipients WHERE user_id = ?', [
    userId,
  ]);
  counts.fcmTokens = await remove(conn, 'DELETE FROM user_fcm_tokens WHERE user_id = ?', [userId]);
  counts.pushDebugLogs = await remove(conn, 'DELETE FROM push_debug_logs WHERE user_id = ?', [userId]);
  counts.userComments = await remove(conn, 'DELETE FROM user_comments WHERE user_id = ? OR author_id = ?', [
    userId,
    userId,
  ]);
  counts.staffFollowUps = await remove(
    conn,
    'DELETE FROM staff_follow_ups WHERE user_id = ? OR creator_id = ?',
    [userId, userId]
  );
  counts.staffFollowUpActivity = await remove(conn, 'DELETE FROM staff_follow_up_activity WHERE actor_id = ?', [
    userId,
  ]);
  counts.userStatusEvents = await remove(conn, 'DELETE FROM user_status_events WHERE user_id = ?', [userId]);
  counts.groupTradingMembers = await remove(conn, 'DELETE FROM group_trading_members WHERE user_id = ?', [userId]);
  counts.distributorAllowedMarkets = await remove(
    conn,
    'DELETE FROM distributor_allowed_markets WHERE distributor_user_id = ?',
    [userId]
  );
  counts.distributorAllowedInstruments = await remove(
    conn,
    'DELETE FROM distributor_allowed_instruments WHERE distributor_user_id = ?',
    [userId]
  );
  counts.ipSessions = await remove(conn, 'DELETE FROM user_ip_sessions WHERE user_id = ?', [userId]);
  counts.instrumentBlocks = await remove(conn, 'DELETE FROM user_instrument_blocks WHERE user_id = ?', [userId]);

  return counts;
}

export async function deleteUserAccount(conn, userId, actor) {
  const target = await loadTarget(conn, userId);
  if (Number(actor.userId) === Number(userId)) {
    const error = new Error('You cannot delete your own account');
    error.status = 400;
    throw error;
  }
  if (!['user', 'distributor'].includes(target.role)) {
    const error = new Error('Admin and staff accounts cannot be deleted here');
    error.status = 400;
    throw error;
  }

  const counts = {};
  counts.referralLinks = await remove(
    conn,
    `UPDATE users
     SET referred_by_code = CASE
           WHEN referred_by_user_id = ? OR referred_by_code = ? THEN NULL
           ELSE referred_by_code
         END,
         referred_by_user_id = CASE WHEN referred_by_user_id = ? THEN NULL ELSE referred_by_user_id END,
         distributor_code = CASE
           WHEN distributor_user_id = ? OR distributor_code = ? THEN NULL
           ELSE distributor_code
         END,
         distributor_user_id = CASE WHEN distributor_user_id = ? THEN NULL ELSE distributor_user_id END
     WHERE referred_by_user_id = ? OR distributor_user_id = ?
        OR referred_by_code = ? OR distributor_code = ?`,
    [
      userId,
      target.ownReferCode,
      userId,
      userId,
      target.ownReferCode,
      userId,
      userId,
      userId,
      target.ownReferCode,
      target.ownReferCode,
    ]
  );

  await conn.execute('UPDATE deposit_requests SET completed_by = NULL WHERE completed_by = ?', [userId]);
  await conn.execute('UPDATE withdrawal_requests SET completed_by = NULL WHERE completed_by = ?', [userId]);
  await conn.execute('UPDATE kyc_requests SET verified_by = NULL WHERE verified_by = ?', [userId]);
  await conn.execute('UPDATE referral_transfer_requests SET completed_by = NULL WHERE completed_by = ?', [userId]);
  await conn.execute('UPDATE distributor_withdrawal_requests SET completed_by = NULL WHERE completed_by = ?', [userId]);
  await conn.execute('UPDATE chat_threads SET hidden_by = NULL WHERE hidden_by = ?', [userId]);
  await conn.execute('UPDATE chat_threads SET banned_by = NULL WHERE banned_by = ?', [userId]);

  counts.referralRewards = await remove(
    conn,
    'DELETE FROM referral_rewards WHERE referrer_user_id = ? OR referred_user_id = ?',
    [userId, userId]
  );
  counts.distributorEarnings = await remove(
    conn,
    'DELETE FROM distributor_earnings WHERE distributor_id = ? OR user_id = ?',
    [userId, userId]
  );

  const purgeCounts = await purgeAllUserRecords(conn, userId);
  Object.assign(counts, purgeCounts);

  await remove(conn, 'DELETE FROM chat_image_limit_overrides WHERE set_by = ?', [userId]);
  await remove(
    conn,
    `DELETE FROM chat_image_daily_usage
     WHERE participant_id = ? AND participant_type IN ('user', 'distributor')`,
    [userId]
  );
  await remove(
    conn,
    `DELETE FROM chat_image_limit_overrides
     WHERE participant_id = ? AND participant_type IN ('user', 'distributor')`,
    [userId]
  );
  await remove(
    conn,
    `DELETE FROM chat_messages
     WHERE sender_id = ? AND sender_role IN ('user', 'distributor')`,
    [userId]
  );
  counts.chatThreads = await remove(
    conn,
    `DELETE FROM chat_threads
     WHERE participant_id = ? AND participant_type IN ('user', 'distributor')`,
    [userId]
  );

  const deletedUsers = await remove(conn, 'DELETE FROM users WHERE id = ?', [userId]);
  if (deletedUsers !== 1) throw new Error('User account was not deleted');

  await conn.execute(
    `INSERT INTO destructive_action_audit
       (actor_user_id, actor_email, action, target_user_id, target_snapshot, result_summary)
     VALUES (?, ?, 'delete_user_account', ?, ?, ?)`,
    [
      actor.userId,
      actor.email || null,
      userId,
      JSON.stringify(target),
      JSON.stringify({ ...counts, userDeleted: true }),
    ]
  );

  return { target, counts };
}
