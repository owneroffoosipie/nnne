-- Withdrawal requests: user requests to withdraw from main wallet, admin approves and debits
CREATE TABLE IF NOT EXISTS withdrawal_requests (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  amount DECIMAL(15,2) NOT NULL,
  upi_id VARCHAR(120) NOT NULL COMMENT 'User UPI ID for payout',
  account_name VARCHAR(120) NOT NULL COMMENT 'Name as per UPI/bank',
  status ENUM('pending','completed','rejected') NOT NULL DEFAULT 'pending',
  completed_at TIMESTAMP NULL DEFAULT NULL,
  completed_by INT UNSIGNED DEFAULT NULL COMMENT 'Admin user_id who processed',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_user (user_id),
  INDEX idx_status (status),
  INDEX idx_created (created_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
