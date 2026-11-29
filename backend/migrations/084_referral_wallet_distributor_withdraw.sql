-- Referral wallet (separate from main) + transfer requests + distributor withdrawals

ALTER TABLE users
  ADD COLUMN referral_wallet_balance DECIMAL(15,2) NOT NULL DEFAULT 0
  AFTER main_wallet_balance;

CREATE TABLE IF NOT EXISTS referral_transfer_requests (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  amount DECIMAL(15,2) NOT NULL,
  status ENUM('pending','completed','rejected') NOT NULL DEFAULT 'pending',
  completed_at TIMESTAMP NULL DEFAULT NULL,
  completed_by INT UNSIGNED NULL DEFAULT NULL,
  rejection_note VARCHAR(255) NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_rtr_user (user_id),
  INDEX idx_rtr_status (status),
  CONSTRAINT fk_rtr_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS distributor_withdrawal_requests (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  amount DECIMAL(15,2) NOT NULL,
  upi_id VARCHAR(120) NOT NULL,
  account_name VARCHAR(120) NOT NULL,
  status ENUM('pending','completed','rejected') NOT NULL DEFAULT 'pending',
  completed_at TIMESTAMP NULL DEFAULT NULL,
  completed_by INT UNSIGNED NULL DEFAULT NULL,
  rejection_note VARCHAR(255) NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_dwr_user (user_id),
  INDEX idx_dwr_status (status),
  CONSTRAINT fk_dwr_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

INSERT INTO app_settings (`key`, `value`) VALUES
  ('referral_transfer_requires_approval', '1')
ON DUPLICATE KEY UPDATE `key` = `key`;
