-- Create carry_forward_logs table
CREATE TABLE IF NOT EXISTS carry_forward_logs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  run_date DATE NOT NULL,
  settlement_date DATE NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  action ENUM('carried', 'partial', 'liquidated', 'skipped', 'failed') NOT NULL,
  converted_count INT UNSIGNED NOT NULL DEFAULT 0,
  closed_count INT UNSIGNED NOT NULL DEFAULT 0,
  margin_increase DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
  pnl DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
  details TEXT NULL,
  error_message VARCHAR(512) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_cfl_run_date (run_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
