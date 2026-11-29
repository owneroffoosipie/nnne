-- Payment settings
INSERT INTO app_settings (`key`, `value`) VALUES
  ('upi_id', ''),
  ('payment_qr_url', ''),
  ('bank_account_name', ''),
  ('bank_account_number', ''),
  ('bank_ifsc', ''),
  ('bank_branch', ''),
  ('bank_name', ''),
  ('support_telegram', ''),
  ('support_whatsapp', ''),
  ('support_phone', ''),
  ('support_email', '')
ON DUPLICATE KEY UPDATE `key` = `key`;
