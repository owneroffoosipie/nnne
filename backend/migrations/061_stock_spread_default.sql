-- Default 0.5 spread deviation for Indian NSE stocks and US stocks

UPDATE instruments SET spread_deviation = 0.5;

UPDATE us_stocks_instruments SET spread_deviation = 0.5;

ALTER TABLE instruments
  MODIFY COLUMN spread_deviation DECIMAL(24, 8) NOT NULL DEFAULT 0.5 COMMENT 'Bid/ask offset from LTP';

ALTER TABLE us_stocks_instruments
  MODIFY COLUMN spread_deviation DECIMAL(24, 8) NOT NULL DEFAULT 0.5 COMMENT 'Bid/ask offset from LTP';
