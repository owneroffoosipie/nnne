-- Forex & COMEX instrument catalogs (Twelve Data symbols + TradingView charts)

CREATE TABLE IF NOT EXISTS forex_instruments (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(128) NOT NULL,
  symbol VARCHAR(32) NOT NULL COMMENT 'Twelve Data symbol e.g. EUR/USD',
  tradingview_symbol VARCHAR(96) DEFAULT NULL COMMENT 'TradingView widget symbol e.g. FX:EURUSD',
  logo_url VARCHAR(512) DEFAULT NULL,
  lot_size DECIMAL(24, 8) NOT NULL DEFAULT 1000,
  price_precision TINYINT UNSIGNED DEFAULT 5,
  sort_order INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_forex_symbol (symbol),
  KEY idx_forex_active_sort (is_active, sort_order, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS comex_instruments (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(128) NOT NULL,
  symbol VARCHAR(32) NOT NULL COMMENT 'Twelve Data symbol e.g. XAU/USD',
  tradingview_symbol VARCHAR(96) DEFAULT NULL COMMENT 'TradingView widget symbol e.g. TVC:GOLD',
  logo_url VARCHAR(512) DEFAULT NULL,
  lot_size DECIMAL(24, 8) NOT NULL DEFAULT 1,
  price_precision TINYINT UNSIGNED DEFAULT 2,
  sort_order INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_comex_symbol (symbol),
  KEY idx_comex_active_sort (is_active, sort_order, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO forex_instruments (name, symbol, tradingview_symbol, lot_size, price_precision, sort_order) VALUES
  ('Euro / US Dollar', 'EUR/USD', 'FX:EURUSD', 1000, 5, 1),
  ('British Pound / US Dollar', 'GBP/USD', 'FX:GBPUSD', 1000, 5, 2),
  ('US Dollar / Japanese Yen', 'USD/JPY', 'FX:USDJPY', 1000, 3, 3),
  ('Australian Dollar / US Dollar', 'AUD/USD', 'FX:AUDUSD', 1000, 5, 4)
ON DUPLICATE KEY UPDATE name = VALUES(name);

INSERT INTO comex_instruments (name, symbol, tradingview_symbol, lot_size, price_precision, sort_order) VALUES
  ('Gold Spot', 'XAU/USD', 'TVC:GOLD', 1, 2, 1),
  ('Silver Spot', 'XAG/USD', 'TVC:SILVER', 50, 3, 2),
  ('WTI Crude Oil', 'WTI/USD', 'TVC:USOIL', 1, 2, 3),
  ('Natural Gas', 'NG/USD', 'NYMEX:NG1!', 1, 3, 4)
ON DUPLICATE KEY UPDATE name = VALUES(name);
