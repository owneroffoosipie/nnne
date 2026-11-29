-- Crypto trading: positions, GTT, lot_size, leverage, watchlist support

ALTER TABLE crypto_instruments
  ADD COLUMN lot_size DECIMAL(24, 12) NOT NULL DEFAULT 0.001 COMMENT 'Base asset qty per 1 lot';

UPDATE crypto_instruments SET lot_size = CASE symbol
  WHEN 'BTCUSDT' THEN 0.001
  WHEN 'ETHUSDT' THEN 0.01
  WHEN 'SOLUSDT' THEN 0.1
  WHEN 'XRPUSDT' THEN 1
  WHEN 'BNBUSDT' THEN 0.01
  WHEN 'DOGEUSDT' THEN 1
  WHEN 'ADAUSDT' THEN 1
  WHEN 'SUIUSDT' THEN 1
  WHEN 'LINKUSDT' THEN 0.1
  WHEN 'AVAXUSDT' THEN 0.1
  ELSE 0.001
END;

INSERT INTO app_settings (`key`, `value`) VALUES
  ('leverage_crypto_intraday', '5'),
  ('leverage_crypto_carry', '3')
ON DUPLICATE KEY UPDATE `key` = `key`;

CREATE TABLE IF NOT EXISTS crypto_positions (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  crypto_instrument_id INT UNSIGNED NOT NULL,
  instrument_token VARCHAR(64) NOT NULL COMMENT 'crypto:BTCUSDT',
  display_name VARCHAR(128) NOT NULL,
  symbol VARCHAR(32) NOT NULL,
  side ENUM('BUY','SELL') NOT NULL DEFAULT 'BUY',
  lots DECIMAL(24, 12) NOT NULL DEFAULT 0,
  lot_size DECIMAL(24, 12) NOT NULL DEFAULT 0.001,
  avg_price DECIMAL(24, 12) NOT NULL DEFAULT 0 COMMENT 'USDT price',
  margin_used DECIMAL(18, 4) NOT NULL DEFAULT 0,
  product_type ENUM('intraday','carry') NOT NULL DEFAULT 'intraday',
  brokerage DECIMAL(12, 4) NOT NULL DEFAULT 0,
  status ENUM('open','closed') NOT NULL DEFAULT 'open',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_crypto_pos_user_status (user_id, status),
  KEY idx_crypto_pos_token (user_id, instrument_token, status),
  KEY idx_crypto_pos_symbol (symbol),
  CONSTRAINT fk_crypto_pos_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_crypto_pos_inst FOREIGN KEY (crypto_instrument_id) REFERENCES crypto_instruments(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS crypto_gtt_orders (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  crypto_instrument_id INT UNSIGNED NOT NULL,
  instrument_token VARCHAR(64) NOT NULL,
  display_name VARCHAR(128) NOT NULL,
  symbol VARCHAR(32) NOT NULL,
  side ENUM('BUY','SELL') NOT NULL,
  order_type ENUM('LIMIT','SL') NOT NULL DEFAULT 'LIMIT',
  lots DECIMAL(24, 12) NOT NULL,
  lot_size DECIMAL(24, 12) NOT NULL,
  trigger_price DECIMAL(24, 12) NOT NULL,
  limit_price DECIMAL(24, 12) DEFAULT NULL,
  status ENUM('pending','executed','cancelled') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_crypto_gtt_user_status (user_id, status),
  CONSTRAINT fk_crypto_gtt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_crypto_gtt_inst FOREIGN KEY (crypto_instrument_id) REFERENCES crypto_instruments(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE user_watchlist
  ADD COLUMN crypto_instrument_id INT UNSIGNED NULL AFTER option_instrument_id;
