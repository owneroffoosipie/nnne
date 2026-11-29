-- Empty user + trade history data
-- Uses app .env (MYSQL_PORT=3307 / tradebaazarsecure1). Run: npm run db:empty

SET FOREIGN_KEY_CHECKS = 0;

-- Trade history & positions
TRUNCATE TABLE transaction_log;
TRUNCATE TABLE stock_orders;
TRUNCATE TABLE stock_positions;
TRUNCATE TABLE option_positions;
TRUNCATE TABLE option_gtt_orders;
TRUNCATE TABLE crypto_positions;
TRUNCATE TABLE crypto_gtt_orders;
TRUNCATE TABLE international_positions;
TRUNCATE TABLE us_stock_positions;
TRUNCATE TABLE market_gtt_orders;
TRUNCATE TABLE carry_forward_logs;
TRUNCATE TABLE order_attempts;
TRUNCATE TABLE trading_taxes;

-- Wallet / payments
TRUNCATE TABLE deposit_requests;
TRUNCATE TABLE withdrawal_requests;
TRUNCATE TABLE subscription_orders;
TRUNCATE TABLE referral_rewards;
TRUNCATE TABLE referral_transfer_requests;
TRUNCATE TABLE user_fd_investments;

-- Distributor earnings
TRUNCATE TABLE distributor_earnings;
TRUNCATE TABLE distributor_payout_lines;
TRUNCATE TABLE distributor_payout_batches;
TRUNCATE TABLE distributor_trade_brokerage_log;
TRUNCATE TABLE distributor_withdrawal_requests;

-- Chat & KYC
TRUNCATE TABLE chat_messages;
TRUNCATE TABLE chat_threads;
TRUNCATE TABLE chat_image_daily_usage;
TRUNCATE TABLE chat_image_limit_overrides;
TRUNCATE TABLE kyc_requests;

-- Notifications
TRUNCATE TABLE notification_push_logs;
TRUNCATE TABLE notification_recipients;
TRUNCATE TABLE user_notifications;
TRUNCATE TABLE notifications;

-- User sessions & prefs
TRUNCATE TABLE user_auth_sessions;
TRUNCATE TABLE user_ip_sessions;
TRUNCATE TABLE user_fcm_tokens;
TRUNCATE TABLE user_watchlist;
TRUNCATE TABLE user_comments;
TRUNCATE TABLE user_brokerage_settings;
TRUNCATE TABLE user_leverage_settings;
TRUNCATE TABLE user_instrument_blocks;
TRUNCATE TABLE user_instrument_lot_limits;

-- Staff / monitoring
TRUNCATE TABLE staff_follow_up_activity;
TRUNCATE TABLE staff_follow_ups;
TRUNCATE TABLE group_trading_evidence;
TRUNCATE TABLE group_trading_members;
TRUNCATE TABLE group_trading_groups;
TRUNCATE TABLE destructive_action_audit;

-- CRM webhook delivery logs (optional user events)
TRUNCATE TABLE crm_webhook_deliveries;

-- Remove all users except admin accounts (keeps your login access)
DELETE FROM admin_permissions
WHERE user_id IN (
  SELECT id FROM (SELECT id FROM users WHERE role NOT IN ('admin', 'super_admin')) AS t
);

DELETE FROM users WHERE role NOT IN ('admin', 'super_admin');

SET FOREIGN_KEY_CHECKS = 1;

SELECT 'Done. Remaining users:' AS status;
SELECT id, name, email, role, status FROM users ORDER BY id;

SELECT 'Counts after cleanup:' AS status;
SELECT 'transaction_log' AS tbl, COUNT(*) AS cnt FROM transaction_log
UNION ALL SELECT 'stock_positions', COUNT(*) FROM stock_positions
UNION ALL SELECT 'option_positions', COUNT(*) FROM option_positions
UNION ALL SELECT 'users', COUNT(*) FROM users;
