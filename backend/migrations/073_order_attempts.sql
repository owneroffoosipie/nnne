-- Log rejected/failed trade attempts for admin user reports

CREATE TABLE IF NOT EXISTS order_attempts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  segment VARCHAR(32) NOT NULL,
  action VARCHAR(16) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'rejected',
  reason_code VARCHAR(64) NOT NULL,
  reason_message VARCHAR(255) NULL,
  instrument_name VARCHAR(255) NULL,
  requested_qty DECIMAL(18,6) NULL,
  requested_price DECIMAL(18,6) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_order_attempts_user_created (user_id, created_at),
  KEY idx_order_attempts_reason (reason_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
