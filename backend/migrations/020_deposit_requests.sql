-- Deposit requests: user requests to add money, admin approves and credits main wallet
CREATE TABLE IF NOT EXISTS deposit_requests (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  amount DECIMAL(15,2) NOT NULL,
  status ENUM('pending','completed','rejected') NOT NULL DEFAULT 'pending',
  payment_reference VARCHAR(120) DEFAULT NULL COMMENT 'User-provided UPI ref / transaction ID',
  completed_at TIMESTAMP NULL DEFAULT NULL,
  completed_by INT UNSIGNED DEFAULT NULL COMMENT 'Admin user_id who approved',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_user (user_id),
  INDEX idx_status (status),
  INDEX idx_created (created_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
