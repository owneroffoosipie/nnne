-- FD (Fixed Deposit) plans - admin managed
CREATE TABLE IF NOT EXISTS fd_plans (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  min_investment DECIMAL(15,2) NOT NULL,
  max_investment DECIMAL(15,2) NOT NULL,
  return_amount DECIMAL(15,2) NOT NULL COMMENT 'Interest/profit per period',
  return_frequency ENUM('daily','weekly','monthly','yearly') NOT NULL DEFAULT 'monthly',
  display_order INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
