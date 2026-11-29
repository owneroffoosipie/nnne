ALTER TABLE chat_threads
  ADD COLUMN hidden_at TIMESTAMP NULL DEFAULT NULL,
  ADD COLUMN hidden_by INT UNSIGNED NULL DEFAULT NULL,
  ADD COLUMN chat_banned TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN banned_at TIMESTAMP NULL DEFAULT NULL,
  ADD COLUMN banned_by INT UNSIGNED NULL DEFAULT NULL,
  ADD COLUMN ban_reason VARCHAR(255) NULL DEFAULT NULL;

ALTER TABLE chat_messages
  ADD COLUMN attachment_url VARCHAR(512) NULL DEFAULT NULL,
  ADD COLUMN attachment_type VARCHAR(32) NULL DEFAULT NULL;

CREATE TABLE IF NOT EXISTS chat_image_daily_usage (
  participant_type ENUM('user', 'distributor') NOT NULL,
  participant_id INT UNSIGNED NOT NULL,
  usage_date DATE NOT NULL,
  upload_count INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (participant_type, participant_id, usage_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS chat_image_limit_overrides (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  participant_type ENUM('user', 'distributor') NOT NULL,
  participant_id INT UNSIGNED NOT NULL,
  override_date DATE NOT NULL,
  daily_limit INT UNSIGNED NOT NULL,
  set_by INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_chat_image_override (participant_type, participant_id, override_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
