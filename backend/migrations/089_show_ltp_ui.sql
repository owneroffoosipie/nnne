-- Admin toggle: show LTP in user-facing bid/LTP/ask quote rows (default on).
INSERT INTO app_settings (`key`, `value`) VALUES ('show_ltp_ui', '1')
ON DUPLICATE KEY UPDATE `value` = `value`;
