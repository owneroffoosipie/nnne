-- Strikes for each expiry (CE/PE tokens filled later)
CREATE TABLE IF NOT EXISTS option_instrument_strikes (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  option_instrument_expire_id INT UNSIGNED NOT NULL,
  strike_price DECIMAL(12,2) NOT NULL,
  ce_token VARCHAR(50) NULL,
  pe_token VARCHAR(50) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_expire_strike (option_instrument_expire_id, strike_price),
  FOREIGN KEY (option_instrument_expire_id) REFERENCES option_instrument_expires(id) ON DELETE CASCADE,
  INDEX idx_expire (option_instrument_expire_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
