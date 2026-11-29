-- Concurrent login sessions per user (device limit).

INSERT INTO app_settings (`key`, `value`) VALUES ('max_concurrent_sessions_default', '3')
ON DUPLICATE KEY UPDATE `key` = `key`;

ALTER TABLE users
  ADD COLUMN max_concurrent_sessions INT UNSIGNED NULL DEFAULT NULL
  COMMENT 'NULL = use global default; 0 = unlimited'
  AFTER enable_withdrawals;

CREATE TABLE IF NOT EXISTS user_auth_sessions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  jti VARCHAR(64) NOT NULL,
  ip VARCHAR(45) NULL,
  user_agent VARCHAR(512) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  revoked_at TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_auth_session_jti (jti),
  KEY idx_auth_session_user_active (user_id, revoked_at, created_at),
  CONSTRAINT fk_auth_session_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
