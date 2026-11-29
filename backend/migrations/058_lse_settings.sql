-- London Strategic Edge: replace Massive, add indices + US stocks instruments

DELETE FROM app_settings WHERE `key` IN (
  'massive_enabled', 'massive_api_key', 'massive_ws_forex_url', 'massive_ws_futures_url'
);

INSERT INTO app_settings (`key`, `value`) VALUES
  ('lse_enabled', '0'),
  ('lse_ws_url', 'wss://data-ws.londonstrategicedge.com'),
  ('lse_api_keys', '')
ON DUPLICATE KEY UPDATE `key` = `key`;

INSERT INTO app_settings (`key`, `value`) VALUES
  ('indices_enabled', '0'),
  ('indices_market_start', '19:00'),
  ('indices_market_end', '01:30'),
  ('leverage_indices_intraday', '10'),
  ('leverage_indices_carry', '5')
ON DUPLICATE KEY UPDATE `key` = `key`;

ALTER TABLE users
  ADD COLUMN enable_indices TINYINT(1) NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS indices_instruments (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(128) NOT NULL,
  symbol VARCHAR(32) NOT NULL COMMENT 'LSE symbol e.g. US30',
  tradingview_symbol VARCHAR(96) DEFAULT NULL,
  logo_url VARCHAR(512) DEFAULT NULL,
  lot_size DECIMAL(24, 8) NOT NULL DEFAULT 1,
  price_precision TINYINT UNSIGNED DEFAULT 2,
  sort_order INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_indices_symbol (symbol),
  KEY idx_indices_active_sort (is_active, sort_order, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS us_stocks_instruments (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(128) NOT NULL,
  symbol VARCHAR(32) NOT NULL COMMENT 'LSE symbol e.g. AAPL',
  tradingview_symbol VARCHAR(96) DEFAULT NULL,
  logo_url VARCHAR(512) DEFAULT NULL,
  lot_size DECIMAL(24, 8) NOT NULL DEFAULT 1,
  price_precision TINYINT UNSIGNED DEFAULT 2,
  sort_order INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_us_stocks_symbol (symbol),
  KEY idx_us_stocks_active_sort (is_active, sort_order, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Reseed forex (10)
DELETE FROM forex_instruments;
INSERT INTO forex_instruments (name, symbol, tradingview_symbol, lot_size, price_precision, sort_order) VALUES
  ('Euro / US Dollar', 'EUR/USD', 'FX:EURUSD', 1000, 5, 1),
  ('British Pound / US Dollar', 'GBP/USD', 'FX:GBPUSD', 1000, 5, 2),
  ('US Dollar / Japanese Yen', 'USD/JPY', 'FX:USDJPY', 1000, 3, 3),
  ('Australian Dollar / US Dollar', 'AUD/USD', 'FX:AUDUSD', 1000, 5, 4),
  ('US Dollar / Canadian Dollar', 'USD/CAD', 'FX:USDCAD', 1000, 5, 5),
  ('US Dollar / Swiss Franc', 'USD/CHF', 'FX:USDCHF', 1000, 5, 6),
  ('New Zealand Dollar / US Dollar', 'NZD/USD', 'FX:NZDUSD', 1000, 5, 7),
  ('Euro / British Pound', 'EUR/GBP', 'FX:EURGBP', 1000, 5, 8),
  ('Euro / Japanese Yen', 'EUR/JPY', 'FX:EURJPY', 1000, 3, 9),
  ('British Pound / Japanese Yen', 'GBP/JPY', 'FX:GBPJPY', 1000, 3, 10);

-- Reseed COMEX (7)
DELETE FROM comex_instruments;
INSERT INTO comex_instruments (name, symbol, tradingview_symbol, lot_size, price_precision, sort_order) VALUES
  ('Gold Spot', 'XAU/USD', 'TVC:GOLD', 1, 2, 1),
  ('Silver Spot', 'XAG/USD', 'TVC:SILVER', 50, 3, 2),
  ('Copper Grade A', 'COPPER', 'TVC:COPPER', 1, 3, 3),
  ('WTI Crude Oil', 'WTI', 'TVC:USOIL', 1, 2, 4),
  ('Brent Crude Oil', 'BRENT', 'TVC:UKOIL', 1, 2, 5),
  ('Natural Gas', 'NATGAS', 'NYMEX:NG1!', 1, 3, 6),
  ('Platinum Spot', 'PLATINUM', 'TVC:PLATINUM', 1, 2, 7);

INSERT INTO indices_instruments (name, symbol, tradingview_symbol, lot_size, price_precision, sort_order) VALUES
  ('Dow Jones Industrials', 'US30', 'DJ:DJI', 1, 2, 1),
  ('NASDAQ 100', 'NAS100', 'NASDAQ:NDX', 1, 2, 2),
  ('S&P 500', 'SP500', 'SP:SPX', 1, 2, 3),
  ('Russell 2000', 'US2000', 'TVC:RUT', 1, 2, 4),
  ('Nikkei 225', 'JPN225', 'TVC:NI225', 1, 2, 5)
ON DUPLICATE KEY UPDATE name = VALUES(name);

INSERT INTO us_stocks_instruments (name, symbol, tradingview_symbol, lot_size, price_precision, sort_order) VALUES
  ('Apple Inc.', 'AAPL', 'NASDAQ:AAPL', 1, 2, 1),
  ('Microsoft Corp.', 'MSFT', 'NASDAQ:MSFT', 1, 2, 2),
  ('Amazon.com Inc.', 'AMZN', 'NASDAQ:AMZN', 1, 2, 3),
  ('NVIDIA Corporation', 'NVDA', 'NASDAQ:NVDA', 1, 2, 4),
  ('Alphabet Inc.', 'GOOGL', 'NASDAQ:GOOGL', 1, 2, 5),
  ('Meta Platforms Inc.', 'META', 'NASDAQ:META', 1, 2, 6),
  ('Broadcom Inc.', 'AVGO', 'NASDAQ:AVGO', 1, 2, 7),
  ('Tesla Inc.', 'TSLA', 'NASDAQ:TSLA', 1, 2, 8),
  ('Netflix Inc.', 'NFLX', 'NASDAQ:NFLX', 1, 2, 9),
  ('Adobe Inc.', 'ADBE', 'NASDAQ:ADBE', 1, 2, 10),
  ('Berkshire Hathaway Inc.', 'BRKB', 'NYSE:BRK.B', 1, 2, 11),
  ('JPMorgan Chase & Co.', 'JPM', 'NYSE:JPM', 1, 2, 12),
  ('Bank of America Corp.', 'BAC', 'NYSE:BAC', 1, 2, 13),
  ('Wells Fargo & Co.', 'WFC', 'NYSE:WFC', 1, 2, 14),
  ('Morgan Stanley', 'MS', 'NYSE:MS', 1, 2, 15),
  ('Goldman Sachs Group', 'GS', 'NYSE:GS', 1, 2, 16),
  ('Visa Inc.', 'V', 'NYSE:V', 1, 2, 17),
  ('Mastercard Inc.', 'MA', 'NYSE:MA', 1, 2, 18),
  ('American Express Co.', 'AXP', 'NYSE:AXP', 1, 2, 19),
  ('BlackRock Inc.', 'BLK', 'NYSE:BLK', 1, 2, 20),
  ('Eli Lilly & Co.', 'LLY', 'NYSE:LLY', 1, 2, 21),
  ('UnitedHealth Group Inc.', 'UNH', 'NYSE:UNH', 1, 2, 22),
  ('Johnson & Johnson', 'JNJ', 'NYSE:JNJ', 1, 2, 23),
  ('Merck & Co. Inc.', 'MRK', 'NYSE:MRK', 1, 2, 24),
  ('AbbVie Inc.', 'ABBV', 'NYSE:ABBV', 1, 2, 25),
  ('Pfizer Inc.', 'PFE', 'NYSE:PFE', 1, 2, 26),
  ('Thermo Fisher Scientific', 'TMO', 'NYSE:TMO', 1, 2, 27),
  ('Abbott Laboratories', 'ABT', 'NYSE:ABT', 1, 2, 28),
  ('Intuitive Surgical Inc.', 'ISRG', 'NASDAQ:ISRG', 1, 2, 29),
  ('Danaher Corp.', 'DHR', 'NYSE:DHR', 1, 2, 30),
  ('Caterpillar Inc.', 'CAT', 'NYSE:CAT', 1, 2, 31),
  ('General Electric Co.', 'GE', 'NYSE:GE', 1, 2, 32),
  ('Honeywell International', 'HON', 'NASDAQ:HON', 1, 2, 33),
  ('Union Pacific Corp.', 'UNP', 'NYSE:UNP', 1, 2, 34),
  ('United Parcel Service', 'UPS', 'NYSE:UPS', 1, 2, 35),
  ('Deere & Co.', 'DE', 'NYSE:DE', 1, 2, 36),
  ('Lockheed Martin Corp.', 'LMT', 'NYSE:LMT', 1, 2, 37),
  ('RTX Corporation', 'RTX', 'NYSE:RTX', 1, 2, 38),
  ('Waste Management Inc.', 'WM', 'NYSE:WM', 1, 2, 39),
  ('Freeport-McMoRan Inc.', 'FCX', 'NYSE:FCX', 1, 2, 40),
  ('Walmart Inc.', 'WMT', 'NYSE:WMT', 1, 2, 41),
  ('Procter & Gamble Co.', 'PG', 'NYSE:PG', 1, 2, 42),
  ('Coca-Cola Co.', 'KO', 'NYSE:KO', 1, 2, 43),
  ('PepsiCo Inc.', 'PEP', 'NASDAQ:PEP', 1, 2, 44),
  ('Costco Wholesale Corp.', 'COST', 'NASDAQ:COST', 1, 2, 45),
  ('Nike Inc.', 'NKE', 'NYSE:NKE', 1, 2, 46),
  ('Home Depot Inc.', 'HD', 'NYSE:HD', 1, 2, 47),
  ('McDonald''s Corp.', 'MCD', 'NYSE:MCD', 1, 2, 48),
  ('Walt Disney Co.', 'DIS', 'NYSE:DIS', 1, 2, 49),
  ('Starbucks Corp.', 'SBUX', 'NASDAQ:SBUX', 1, 2, 50)
ON DUPLICATE KEY UPDATE name = VALUES(name);
