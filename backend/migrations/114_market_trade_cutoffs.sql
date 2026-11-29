-- Per-market new-trade cutoffs, trading halt, and day holidays.
-- After cutoff (before session end): close/exit allowed; open/add qty blocked.
-- Crypto stays 24/7 (halt toggle only).

INSERT INTO app_settings (`key`, `value`) VALUES
  ('market_new_trade_cutoff_1', '15:15'),
  ('market_new_trade_cutoff_2', '23:15'),
  ('equity_trading_halted', '0'),
  ('mcx_trading_halted', '0'),
  ('equity_today_holiday', '0'),
  ('equity_today_holiday_date', NULL),
  ('mcx_today_holiday', '0'),
  ('mcx_today_holiday_date', NULL),
  ('forex_new_trade_cutoff', ''),
  ('forex_trading_halted', '0'),
  ('forex_today_holiday', '0'),
  ('forex_today_holiday_date', NULL),
  ('forex_weekend_holiday', '1'),
  ('comex_new_trade_cutoff', ''),
  ('comex_trading_halted', '0'),
  ('comex_today_holiday', '0'),
  ('comex_today_holiday_date', NULL),
  ('indices_new_trade_cutoff', ''),
  ('indices_trading_halted', '0'),
  ('indices_today_holiday', '0'),
  ('indices_today_holiday_date', NULL),
  ('us_stocks_new_trade_cutoff', ''),
  ('us_stocks_trading_halted', '0'),
  ('us_stocks_today_holiday', '0'),
  ('us_stocks_today_holiday_date', NULL),
  ('us_stocks_weekend_holiday', '1'),
  ('crypto_trading_halted', '0')
ON DUPLICATE KEY UPDATE `key` = `key`;
