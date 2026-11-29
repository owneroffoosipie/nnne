-- Stock positions: single entry per stock per user (like option_positions)
CREATE TABLE IF NOT EXISTS stock_positions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  instrument_id INT UNSIGNED NOT NULL,
  quantity INT UNSIGNED NOT NULL DEFAULT 0,
  avg_price DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  status ENUM('open','closed') NOT NULL DEFAULT 'open',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_user_instrument (user_id, instrument_id),
  INDEX idx_user (user_id),
  INDEX idx_status (status),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (instrument_id) REFERENCES instruments(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Migrate existing holdings from stock_orders into stock_positions
INSERT INTO stock_positions (user_id, instrument_id, quantity, avg_price, status)
SELECT so.user_id, so.instrument_id,
  SUM(CASE WHEN so.side = 'BUY' THEN so.quantity ELSE -so.quantity END),
  SUM(CASE WHEN so.side = 'BUY' THEN so.quantity * so.avg_price ELSE -so.quantity * so.avg_price END) /
    NULLIF(SUM(CASE WHEN so.side = 'BUY' THEN so.quantity ELSE -so.quantity END), 0),
  'open'
FROM stock_orders so
GROUP BY so.user_id, so.instrument_id
HAVING SUM(CASE WHEN so.side = 'BUY' THEN so.quantity ELSE -so.quantity END) > 0
ON DUPLICATE KEY UPDATE quantity = VALUES(quantity), avg_price = VALUES(avg_price), updated_at = CURRENT_TIMESTAMP;
