-- Transaction log: short title + description for all transaction types
-- Extensible for stocks, options, MCX, wallet, etc.
CREATE TABLE IF NOT EXISTS transaction_log (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  type VARCHAR(32) NOT NULL COMMENT 'e.g. stock_buy, stock_sell, option_buy, wallet_deposit',
  title VARCHAR(120) NOT NULL COMMENT 'Short title',
  description VARCHAR(255) NOT NULL COMMENT 'Concise description',
  amount DECIMAL(15,2) DEFAULT NULL COMMENT 'Amount if applicable',
  ref_type VARCHAR(32) DEFAULT NULL COMMENT 'e.g. stock_order, option_order',
  ref_id INT UNSIGNED DEFAULT NULL COMMENT 'FK to related table',
  metadata JSON DEFAULT NULL COMMENT 'Extra data',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_user (user_id),
  INDEX idx_created (created_at),
  INDEX idx_type (type),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
