-- Per-user brokerage overrides by segment (NULL fee_type = use global app settings).
CREATE TABLE IF NOT EXISTS user_brokerage_settings (
  user_id INT UNSIGNED NOT NULL,
  segment ENUM('stocks', 'options', 'futures', 'mcx') NOT NULL,
  fee_type ENUM('global', 'fixed', 'percent', 'disabled') NOT NULL DEFAULT 'global',
  fee_value DECIMAL(12, 4) NULL DEFAULT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, segment),
  CONSTRAINT fk_user_brokerage_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
