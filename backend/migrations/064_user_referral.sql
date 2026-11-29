-- User referral codes + referral rewards ledger + admin settings

ALTER TABLE users
  ADD COLUMN own_refer_code VARCHAR(16) NULL UNIQUE COMMENT 'User own referral code' AFTER phone,
  ADD COLUMN referred_by_code VARCHAR(16) NULL COMMENT 'Refer code used at signup' AFTER own_refer_code,
  ADD COLUMN distributor_code VARCHAR(32) NULL COMMENT 'Distributor code at signup' AFTER referred_by_code;

CREATE TABLE IF NOT EXISTS referral_rewards (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  referrer_user_id INT UNSIGNED NOT NULL,
  referred_user_id INT UNSIGNED NOT NULL,
  deposit_request_id INT UNSIGNED NOT NULL,
  deposit_amount DECIMAL(14,2) NOT NULL,
  commission_percent DECIMAL(8,2) NOT NULL,
  commission_amount DECIMAL(14,2) NOT NULL,
  commission_cap DECIMAL(14,2) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_referral_deposit (deposit_request_id),
  KEY idx_referrer (referrer_user_id),
  KEY idx_referred (referred_user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO app_settings (`key`, `value`) VALUES
  ('refer_commission_percent', '5'),
  ('refer_commission_cap', '500')
ON DUPLICATE KEY UPDATE `value` = VALUES(`value`);
