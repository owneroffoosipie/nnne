-- Per-user leverage overrides by segment (NULL = use global app_settings leverage)
CREATE TABLE IF NOT EXISTS user_leverage_settings (
  user_id INT UNSIGNED NOT NULL,
  segment VARCHAR(32) NOT NULL,
  leverage_intraday DECIMAL(10, 2) NULL DEFAULT NULL,
  leverage_carry DECIMAL(10, 2) NULL DEFAULT NULL,
  PRIMARY KEY (user_id, segment),
  KEY idx_user_leverage_user (user_id),
  CONSTRAINT fk_user_leverage_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
