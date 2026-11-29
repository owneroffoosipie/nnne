-- Separate app logos for light and dark UI themes
INSERT INTO app_settings (`key`, `value`) VALUES
  ('app_logo_dark_url', '')
ON DUPLICATE KEY UPDATE `value` = `value`;
