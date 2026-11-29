-- Separate credential and immutable audit trail for destructive super-admin actions.

CREATE TABLE IF NOT EXISTS destructive_action_credentials (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  password_hash VARCHAR(255) NOT NULL,
  updated_by INT UNSIGNED DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS destructive_action_audit (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  actor_user_id INT UNSIGNED NOT NULL,
  actor_email VARCHAR(190) DEFAULT NULL,
  action ENUM('clear_trading_history', 'delete_user_account') NOT NULL,
  target_user_id INT UNSIGNED NOT NULL,
  target_snapshot JSON DEFAULT NULL,
  result_summary JSON DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_destructive_audit_actor_created (actor_user_id, created_at),
  KEY idx_destructive_audit_target_created (target_user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
