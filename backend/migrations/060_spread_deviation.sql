-- Admin-defined bid/ask deviation from LTP: bid = ltp - spread, ask = ltp + spread

ALTER TABLE instruments
  ADD COLUMN spread_deviation DECIMAL(24, 8) NOT NULL DEFAULT 0 COMMENT 'Bid/ask offset from LTP';

ALTER TABLE option_instruments
  ADD COLUMN spread_deviation DECIMAL(24, 8) NOT NULL DEFAULT 0 COMMENT 'Bid/ask offset from LTP';

ALTER TABLE crypto_instruments
  ADD COLUMN spread_deviation DECIMAL(24, 8) NOT NULL DEFAULT 0 COMMENT 'Bid/ask offset from LTP';

ALTER TABLE forex_instruments
  ADD COLUMN spread_deviation DECIMAL(24, 8) NOT NULL DEFAULT 0 COMMENT 'Bid/ask offset from LTP';

ALTER TABLE comex_instruments
  ADD COLUMN spread_deviation DECIMAL(24, 8) NOT NULL DEFAULT 0 COMMENT 'Bid/ask offset from LTP';

ALTER TABLE indices_instruments
  ADD COLUMN spread_deviation DECIMAL(24, 8) NOT NULL DEFAULT 0 COMMENT 'Bid/ask offset from LTP';

ALTER TABLE us_stocks_instruments
  ADD COLUMN spread_deviation DECIMAL(24, 8) NOT NULL DEFAULT 0 COMMENT 'Bid/ask offset from LTP';
