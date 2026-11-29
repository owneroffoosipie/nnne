-- Expiry dates for each option instrument (e.g. weekly/monthly expiries for Nifty)
CREATE TABLE IF NOT EXISTS option_instrument_expires (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  option_instrument_id INT UNSIGNED NOT NULL,
  expiry_date DATE NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_instrument_expiry (option_instrument_id, expiry_date),
  FOREIGN KEY (option_instrument_id) REFERENCES option_instruments(id) ON DELETE CASCADE,
  INDEX idx_instrument (option_instrument_id),
  INDEX idx_expiry (expiry_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
