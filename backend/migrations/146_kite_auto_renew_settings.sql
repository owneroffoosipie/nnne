-- Kite auto-login / daily renew settings (values stored in app_settings)
INSERT INTO app_settings (`key`, `value`) VALUES
  ('kite_user_id', ''),
  ('kite_password', ''),
  ('kite_totp_secret', ''),
  ('kite_auto_renew_enabled', '0'),
  ('kite_auto_renew_check_time', '06:05'),
  ('kite_auto_renew_last_run_date', ''),
  ('kite_auto_renew_last_status', '')
ON DUPLICATE KEY UPDATE `key` = `key`;
