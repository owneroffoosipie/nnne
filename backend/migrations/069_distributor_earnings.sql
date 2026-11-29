-- Per-distributor earning rules + wallet + ledger

ALTER TABLE distributors
  ADD COLUMN wallet_balance DECIMAL(14,2) NOT NULL DEFAULT 0 AFTER status,
  ADD COLUMN brokerage_mode ENUM('none','extra','share') NOT NULL DEFAULT 'none' AFTER wallet_balance,
  ADD COLUMN brokerage_value DECIMAL(14,2) NOT NULL DEFAULT 0 AFTER brokerage_mode,
  ADD COLUMN deposit_commission_percent DECIMAL(8,2) NOT NULL DEFAULT 0 AFTER brokerage_value,
  ADD COLUMN deposit_commission_cap DECIMAL(14,2) NOT NULL DEFAULT 0 AFTER deposit_commission_percent;

CREATE TABLE IF NOT EXISTS distributor_earnings (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  distributor_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NULL,
  type ENUM('brokerage','deposit') NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  base_amount DECIMAL(14,2) NULL,
  rate DECIMAL(14,2) NULL,
  note VARCHAR(255) NULL,
  ref_type VARCHAR(64) NULL,
  ref_id INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_distributor_earnings_dist (distributor_id),
  KEY idx_distributor_earnings_user (user_id),
  KEY idx_distributor_earnings_type (type),
  KEY idx_distributor_earnings_ref (ref_type, ref_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
