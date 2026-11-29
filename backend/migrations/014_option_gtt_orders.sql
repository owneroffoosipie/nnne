-- GTT (Good Till Triggered) orders - separate from option_positions
CREATE TABLE IF NOT EXISTS option_gtt_orders (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  instrument_token VARCHAR(32) NOT NULL,
  display_name VARCHAR(255) NOT NULL,
  option_instrument_id INT UNSIGNED NOT NULL,
  strike_id INT UNSIGNED NOT NULL,
  strike_price DECIMAL(15,2) NOT NULL,
  option_type ENUM('CE','PE') NOT NULL,
  side ENUM('BUY','SELL') NOT NULL DEFAULT 'BUY',
  trigger_price DECIMAL(15,2) NOT NULL,
  lots INT UNSIGNED NOT NULL DEFAULT 1,
  lot_size INT UNSIGNED NOT NULL,
  brokerage DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  total_amount DECIMAL(15,2) NOT NULL,
  status ENUM('pending','triggered','cancelled') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_user (user_id),
  INDEX idx_status (status),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
