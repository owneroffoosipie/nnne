-- User watchlist: 3 slots per user, stores options/indices
CREATE TABLE IF NOT EXISTS user_watchlist (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  slot TINYINT UNSIGNED NOT NULL COMMENT '1, 2, or 3',
  instrument_token VARCHAR(50) NOT NULL,
  display_name VARCHAR(120) NOT NULL,
  instrument_type VARCHAR(20) NOT NULL DEFAULT 'option' COMMENT 'option, index, stock',
  option_instrument_id INT UNSIGNED NULL,
  strike_price DECIMAL(12,2) NULL,
  option_type VARCHAR(4) NULL COMMENT 'CE or PE',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_user_slot_token (user_id, slot, instrument_token),
  INDEX idx_user_slot (user_id, slot),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
