-- Monthly PnL tracking for loss-share distributor payouts
-- monthly_pnl: running realized PnL since last reset (updated on each exit/liquidation)
-- monthly_pnl_opening_balance: main wallet snapshot at period start (for deposit/withdraw alignment)
-- last_loss_share_at: when admin last released loss-share for this distributor

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS monthly_pnl DECIMAL(18, 2) NOT NULL DEFAULT 0
    COMMENT 'Running realized PnL since last loss-share period reset' AFTER referral_wallet_balance,
  ADD COLUMN IF NOT EXISTS monthly_pnl_opening_balance DECIMAL(18, 2) NOT NULL DEFAULT 0
    COMMENT 'Main wallet balance at start of current monthly PnL period' AFTER monthly_pnl,
  ADD COLUMN IF NOT EXISTS last_loss_share_at DATETIME NULL DEFAULT NULL
    COMMENT 'Last loss-share payout release time (distributors only)' AFTER distributor_locked_brokerage_balance;

-- Seed opening balance from current wallet so first alignment period is sane
UPDATE users
SET monthly_pnl_opening_balance = COALESCE(main_wallet_balance, 0),
    monthly_pnl = 0
WHERE role = 'user';

-- Prefer datetime precision for payout periods
ALTER TABLE distributor_payout_batches
  MODIFY COLUMN period_from DATETIME NOT NULL,
  MODIFY COLUMN period_to DATETIME NOT NULL;
