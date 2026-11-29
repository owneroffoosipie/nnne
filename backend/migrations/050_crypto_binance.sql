-- Crypto instruments (Binance spot pairs) + app settings + per-user access

CREATE TABLE IF NOT EXISTS crypto_instruments (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(128) NOT NULL,
  symbol VARCHAR(32) NOT NULL COMMENT 'Binance pair e.g. BTCUSDT',
  tradingview_symbol VARCHAR(96) DEFAULT NULL COMMENT 'TradingView widget symbol e.g. BINANCE:BTCUSDT',
  logo_url VARCHAR(512) DEFAULT NULL,
  base_asset VARCHAR(16) DEFAULT NULL,
  quote_asset VARCHAR(16) DEFAULT NULL,
  price_precision TINYINT UNSIGNED DEFAULT 8,
  qty_precision TINYINT UNSIGNED DEFAULT 8,
  min_qty DECIMAL(24, 12) DEFAULT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_crypto_symbol (symbol),
  KEY idx_crypto_active_sort (is_active, sort_order, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO app_settings (`key`, `value`) VALUES
  ('binance_enabled', '0'),
  ('binance_rest_base_url', 'https://api.binance.com'),
  ('binance_ws_base_url', 'wss://stream.binance.com:9443'),
  ('binance_default_quote', 'USDT')
ON DUPLICATE KEY UPDATE `key` = `key`;

ALTER TABLE users
  ADD COLUMN enable_crypto TINYINT(1) NOT NULL DEFAULT 1;
