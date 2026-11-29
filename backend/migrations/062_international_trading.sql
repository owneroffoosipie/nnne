-- International lots-based trading (forex, comex, indices) + US stock share positions

CREATE TABLE IF NOT EXISTS international_positions (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  market ENUM('forex', 'comex', 'indices') NOT NULL,
  instrument_id INT UNSIGNED NOT NULL,
  instrument_token VARCHAR(64) NOT NULL,
  display_name VARCHAR(128) NOT NULL,
  symbol VARCHAR(64) NOT NULL,
  side ENUM('BUY', 'SELL') NOT NULL DEFAULT 'BUY',
  lots DECIMAL(24, 12) NOT NULL DEFAULT 0,
  lot_size DECIMAL(24, 12) NOT NULL DEFAULT 1,
  avg_price DECIMAL(24, 12) NOT NULL DEFAULT 0,
  margin_used DECIMAL(18, 4) NOT NULL DEFAULT 0,
  product_type ENUM('intraday', 'carry') NOT NULL DEFAULT 'intraday',
  brokerage DECIMAL(12, 4) NOT NULL DEFAULT 0,
  status ENUM('open', 'closed') NOT NULL DEFAULT 'open',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_intl_pos_user_status (user_id, status),
  KEY idx_intl_pos_token (user_id, instrument_token, status),
  CONSTRAINT fk_intl_pos_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS us_stock_positions (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  us_stock_instrument_id INT UNSIGNED NOT NULL,
  quantity INT UNSIGNED NOT NULL DEFAULT 0,
  avg_price DECIMAL(15, 4) NOT NULL DEFAULT 0,
  margin_used DECIMAL(18, 4) NOT NULL DEFAULT 0,
  side ENUM('BUY', 'SELL') NOT NULL DEFAULT 'BUY',
  product_type ENUM('intraday', 'carry') NOT NULL DEFAULT 'intraday',
  status ENUM('open', 'closed') NOT NULL DEFAULT 'open',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_user_us_stock (user_id, us_stock_instrument_id),
  KEY idx_us_stock_pos_user (user_id, status),
  CONSTRAINT fk_us_stock_pos_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_us_stock_pos_inst FOREIGN KEY (us_stock_instrument_id) REFERENCES us_stocks_instruments(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
