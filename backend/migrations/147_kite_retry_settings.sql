INSERT INTO app_settings (`key`, `value`) VALUES
  ('kite_auto_renew_retry_minutes', '5'),
  ('kite_auto_renew_max_attempts', '6')
ON DUPLICATE KEY UPDATE `key` = `key`;
