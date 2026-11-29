-- FCM device tokens per user
CREATE TABLE IF NOT EXISTS user_fcm_tokens (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  token VARCHAR(512) NOT NULL,
  platform ENUM('web', 'android', 'ios') NOT NULL DEFAULT 'web',
  user_agent VARCHAR(512) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_user_token (user_id, token),
  INDEX idx_fcm_token (token),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Multi-user notification targeting
CREATE TABLE IF NOT EXISTS notification_recipients (
  notification_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (notification_id, user_id),
  FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_nr_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Push flag + extend target type for selected users
ALTER TABLE notifications
  MODIFY target_type ENUM('all', 'group', 'user', 'users') NOT NULL DEFAULT 'all';

ALTER TABLE notifications
  ADD COLUMN send_push TINYINT(1) NOT NULL DEFAULT 1 AFTER enable_popup;

INSERT INTO app_settings (`key`, `value`) VALUES
  ('firebase_enabled', '0'),
  ('firebase_api_key', ''),
  ('firebase_auth_domain', ''),
  ('firebase_project_id', ''),
  ('firebase_messaging_sender_id', ''),
  ('firebase_app_id', ''),
  ('firebase_vapid_key', ''),
  ('firebase_client_email', ''),
  ('firebase_private_key', '')
ON DUPLICATE KEY UPDATE `key` = `key`;
