-- Multiple deposit methods (UPI / bank / USDT) on deposit requests
ALTER TABLE deposit_requests
  ADD COLUMN payment_method VARCHAR(20) NOT NULL DEFAULT 'upi' AFTER screenshot_url,
  ADD COLUMN payment_account_id VARCHAR(64) DEFAULT NULL AFTER payment_method,
  ADD COLUMN payment_account_label VARCHAR(120) DEFAULT NULL AFTER payment_account_id,
  ADD COLUMN usdt_amount DECIMAL(18,8) DEFAULT NULL AFTER payment_account_label;

INSERT INTO app_settings (`key`, `value`) VALUES
  ('deposit_upi_accounts', '[]'),
  ('deposit_bank_accounts', '[]'),
  ('deposit_usdt_config', '{"enabled":false,"walletAddress":"","network":"TRC20","exchangeRate":"0","label":"USDT"}')
ON DUPLICATE KEY UPDATE `key` = `key`;
