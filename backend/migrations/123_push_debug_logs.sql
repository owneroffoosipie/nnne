-- Push delivery debug logs per notification send
CREATE TABLE IF NOT EXISTS notification_push_logs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  notification_id INT UNSIGNED NULL,
  user_id INT UNSIGNED NULL,
  token_id INT UNSIGNED NULL,
  token_preview VARCHAR(32) NULL,
  status ENUM('sent', 'failed', 'skipped') NOT NULL DEFAULT 'skipped',
  error_code VARCHAR(120) NULL,
  error_message TEXT NULL,
  fcm_message_id VARCHAR(255) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_npl_notification (notification_id),
  INDEX idx_npl_user (user_id),
  FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE SET NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE notifications
  ADD COLUMN push_result JSON NULL AFTER send_push;
