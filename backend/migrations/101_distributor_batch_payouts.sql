-- Distributor earnings: batch brokerage-share + loss-share payouts (admin release)
-- Discontinues deposit commission and extra brokerage on customers.

ALTER TABLE users
  MODIFY COLUMN brokerage_mode ENUM('none', 'share', 'loss_share') NOT NULL DEFAULT 'none';

UPDATE users SET brokerage_mode = 'none' WHERE role = 'distributor' AND brokerage_mode = 'extra';
UPDATE users SET deposit_commission_percent = 0, deposit_commission_cap = 0 WHERE role = 'distributor';

CREATE TABLE IF NOT EXISTS distributor_trade_brokerage_log (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  distributor_user_id INT UNSIGNED NOT NULL,
  transaction_log_id INT UNSIGNED NULL,
  base_brokerage DECIMAL(14, 2) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_dtb_dist_created (distributor_user_id, created_at),
  KEY idx_dtb_user_created (user_id, created_at),
  KEY idx_dtb_txlog (transaction_log_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS distributor_payout_batches (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  admin_user_id INT UNSIGNED NULL,
  period_from DATE NOT NULL,
  period_to DATE NOT NULL,
  period_preset VARCHAR(32) NULL,
  status ENUM('draft', 'released', 'cancelled') NOT NULL DEFAULT 'draft',
  notes TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  released_at TIMESTAMP NULL,
  KEY idx_dpb_status (status),
  KEY idx_dpb_period (period_from, period_to)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS distributor_payout_lines (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  batch_id INT UNSIGNED NOT NULL,
  distributor_id INT UNSIGNED NOT NULL,
  earning_model ENUM('share', 'loss_share', 'none') NOT NULL DEFAULT 'none',
  rate_percent DECIMAL(8, 2) NOT NULL DEFAULT 0,
  user_count INT UNSIGNED NOT NULL DEFAULT 0,
  total_brokerage_base DECIMAL(14, 2) NOT NULL DEFAULT 0,
  total_user_loss DECIMAL(14, 2) NOT NULL DEFAULT 0,
  calculated_amount DECIMAL(14, 2) NOT NULL DEFAULT 0,
  adjusted_amount DECIMAL(14, 2) NULL,
  final_amount DECIMAL(14, 2) NOT NULL DEFAULT 0,
  admin_note VARCHAR(255) NULL,
  selected TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_dpl_batch (batch_id),
  KEY idx_dpl_dist (distributor_id),
  CONSTRAINT fk_dpl_batch FOREIGN KEY (batch_id) REFERENCES distributor_payout_batches(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE distributor_earnings
  MODIFY COLUMN type ENUM('brokerage', 'deposit', 'brokerage_share', 'loss_share') NOT NULL;
