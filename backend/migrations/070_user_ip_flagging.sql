-- Track last IP per user, same-IP flagging, permanent exempt

ALTER TABLE users
  ADD COLUMN last_ip VARCHAR(45) NULL AFTER distributor_code,
  ADD COLUMN last_ip_at TIMESTAMP NULL AFTER last_ip,
  ADD COLUMN ip_flagged TINYINT(1) NOT NULL DEFAULT 0 AFTER last_ip_at,
  ADD COLUMN ip_flagged_at TIMESTAMP NULL AFTER ip_flagged,
  ADD COLUMN ip_flag_exempt TINYINT(1) NOT NULL DEFAULT 0 AFTER ip_flagged_at,
  ADD COLUMN ip_flag_cleared_ip VARCHAR(45) NULL AFTER ip_flag_exempt;

CREATE INDEX idx_users_last_ip ON users (last_ip);
CREATE INDEX idx_users_ip_flagged ON users (ip_flagged);

CREATE TABLE IF NOT EXISTS user_ip_sessions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  ip VARCHAR(45) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_user_ip_sessions_user (user_id),
  KEY idx_user_ip_sessions_ip (ip),
  KEY idx_user_ip_sessions_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
