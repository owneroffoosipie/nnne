-- Paper mode premium subscription (30-day plan via payment gateway)
ALTER TABLE users
  ADD COLUMN subscription_active TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN subscription_started_at DATETIME NULL,
  ADD COLUMN subscription_expires_at DATETIME NULL,
  ADD COLUMN subscription_order_id VARCHAR(64) NULL;

CREATE TABLE IF NOT EXISTS subscription_orders (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  order_id VARCHAR(64) NOT NULL,
  status ENUM('pending', 'paid', 'failed') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  paid_at DATETIME NULL,
  UNIQUE KEY uk_subscription_order_id (order_id),
  KEY idx_subscription_orders_user (user_id),
  CONSTRAINT fk_subscription_orders_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
