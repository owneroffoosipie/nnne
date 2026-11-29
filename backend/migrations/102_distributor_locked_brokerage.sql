-- Brokerage share accrues to locked balance on each trade, admin releases to wallet
-- Loss share remains batch-calculated separately

ALTER TABLE users
  ADD COLUMN distributor_locked_brokerage_balance DECIMAL(14, 2) NOT NULL DEFAULT 0
    COMMENT 'Unreleased brokerage-share earnings (share mode only)'
    AFTER distributor_wallet_balance;

ALTER TABLE distributor_trade_brokerage_log
  ADD COLUMN share_amount DECIMAL(14, 2) NOT NULL DEFAULT 0 AFTER base_brokerage,
  ADD COLUMN rate_percent DECIMAL(8, 2) NOT NULL DEFAULT 0 AFTER share_amount,
  ADD COLUMN segment VARCHAR(32) NULL AFTER rate_percent,
  ADD COLUMN released TINYINT(1) NOT NULL DEFAULT 0 AFTER segment,
  ADD KEY idx_dtb_dist_released (distributor_user_id, released, created_at);

ALTER TABLE distributor_payout_batches
  ADD COLUMN payout_type ENUM('brokerage_share', 'loss_share') NOT NULL DEFAULT 'loss_share' AFTER period_preset;

-- Backfill share_amount for rows logged before share column existed (best-effort from distributor rate).
UPDATE distributor_trade_brokerage_log l
JOIN users d ON d.id = l.distributor_user_id AND d.role = 'distributor'
SET l.share_amount = ROUND(l.base_brokerage * GREATEST(0, COALESCE(d.brokerage_value, 0)) / 100, 2),
    l.rate_percent = GREATEST(0, COALESCE(d.brokerage_value, 0))
WHERE l.share_amount = 0 AND l.base_brokerage > 0;

UPDATE users d
SET d.distributor_locked_brokerage_balance = (
  SELECT COALESCE(SUM(l.share_amount), 0)
  FROM distributor_trade_brokerage_log l
  WHERE l.distributor_user_id = d.id AND l.released = 0
)
WHERE d.role = 'distributor' AND d.brokerage_mode = 'share';
