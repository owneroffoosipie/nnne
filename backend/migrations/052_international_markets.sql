-- Forex, COMEX, and US stocks — global toggles, market hours, leverage, per-user access

INSERT INTO app_settings (`key`, `value`) VALUES
  ('forex_enabled', '0'),
  ('forex_market_start', '05:30'),
  ('forex_market_end', '02:30'),
  ('comex_enabled', '0'),
  ('comex_market_start', '19:00'),
  ('comex_market_end', '02:30'),
  ('us_stocks_enabled', '0'),
  ('us_stocks_market_start', '19:00'),
  ('us_stocks_market_end', '01:30'),
  ('leverage_forex_intraday', '50'),
  ('leverage_forex_carry', '20'),
  ('leverage_comex_intraday', '10'),
  ('leverage_comex_carry', '5'),
  ('leverage_us_stocks_intraday', '5'),
  ('leverage_us_stocks_carry', '2')
ON DUPLICATE KEY UPDATE `key` = `key`;

ALTER TABLE users
  ADD COLUMN enable_forex TINYINT(1) NOT NULL DEFAULT 1,
  ADD COLUMN enable_comex TINYINT(1) NOT NULL DEFAULT 1,
  ADD COLUMN enable_us_stocks TINYINT(1) NOT NULL DEFAULT 1;
