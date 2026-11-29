-- Withdrawal allowed window (IST HH:mm). Disabled by default = 24/7.
INSERT INTO app_settings (`key`, `value`) VALUES
  ('withdraw_timing_enabled', '0'),
  ('withdraw_allowed_start', '09:00'),
  ('withdraw_allowed_end', '18:00')
ON DUPLICATE KEY UPDATE `value` = `value`;
