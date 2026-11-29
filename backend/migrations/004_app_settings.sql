-- Key-value app settings for admin
CREATE TABLE IF NOT EXISTS app_settings (
  `key`   VARCHAR(128) PRIMARY KEY,
  `value` TEXT,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- Defaults: general
INSERT INTO app_settings (`key`, `value`) VALUES
  ('app_name', 'Trade Baazar'),
  ('app_logo_url', ''),
  ('brokerage_amount', '0'),
  ('option_transfer_multiplier', '1'),
  ('stocks_transfer_multiplier', '1'),
  ('market_start_1', '09:30'),
  ('market_end_1', '15:30'),
  ('market_start_2', '17:00'),
  ('market_end_2', '23:30'),
  ('weekend_holiday', '1'),
  ('today_holiday', '0'),
  ('today_holiday_date', NULL)
ON DUPLICATE KEY UPDATE `key` = `key`;
