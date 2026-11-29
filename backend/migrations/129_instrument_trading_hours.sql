-- Per-instrument trading hours for international markets (forex, comex, indices, US stocks).
-- When use_custom_hours = 0, segment-level app_settings hours apply.

ALTER TABLE forex_instruments
  ADD COLUMN use_custom_hours TINYINT(1) NOT NULL DEFAULT 0 AFTER spread_deviation,
  ADD COLUMN market_start TIME NULL DEFAULT NULL AFTER use_custom_hours,
  ADD COLUMN market_end TIME NULL DEFAULT NULL AFTER market_start,
  ADD COLUMN new_trade_cutoff TIME NULL DEFAULT NULL AFTER market_end;

ALTER TABLE comex_instruments
  ADD COLUMN use_custom_hours TINYINT(1) NOT NULL DEFAULT 0 AFTER spread_deviation,
  ADD COLUMN market_start TIME NULL DEFAULT NULL AFTER use_custom_hours,
  ADD COLUMN market_end TIME NULL DEFAULT NULL AFTER market_start,
  ADD COLUMN new_trade_cutoff TIME NULL DEFAULT NULL AFTER market_end;

ALTER TABLE indices_instruments
  ADD COLUMN use_custom_hours TINYINT(1) NOT NULL DEFAULT 0 AFTER spread_deviation,
  ADD COLUMN market_start TIME NULL DEFAULT NULL AFTER use_custom_hours,
  ADD COLUMN market_end TIME NULL DEFAULT NULL AFTER market_start,
  ADD COLUMN new_trade_cutoff TIME NULL DEFAULT NULL AFTER market_end;

ALTER TABLE us_stocks_instruments
  ADD COLUMN use_custom_hours TINYINT(1) NOT NULL DEFAULT 0 AFTER spread_deviation,
  ADD COLUMN market_start TIME NULL DEFAULT NULL AFTER use_custom_hours,
  ADD COLUMN market_end TIME NULL DEFAULT NULL AFTER market_start,
  ADD COLUMN new_trade_cutoff TIME NULL DEFAULT NULL AFTER market_end;

-- Nikkei 225: Tokyo cash session ~05:30–11:30 IST (09:00–15:00 JST)
UPDATE indices_instruments
SET use_custom_hours = 1,
    market_start = '05:30:00',
    market_end = '11:30:00',
    new_trade_cutoff = NULL
WHERE symbol = 'JPN225';
