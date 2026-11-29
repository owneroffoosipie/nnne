-- Group trading / collusion detection

ALTER TABLE users
  ADD COLUMN group_trading_flagged TINYINT(1) NOT NULL DEFAULT 0 AFTER ip_flag_exempt,
  ADD COLUMN group_trading_flagged_at DATETIME NULL DEFAULT NULL AFTER group_trading_flagged,
  ADD COLUMN group_trading_group_id INT UNSIGNED NULL DEFAULT NULL AFTER group_trading_flagged_at;

CREATE TABLE IF NOT EXISTS group_trading_groups (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  status ENUM('flagged', 'released') NOT NULL DEFAULT 'flagged',
  confidence TINYINT UNSIGNED NOT NULL DEFAULT 0,
  member_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  coincidence_count INT UNSIGNED NOT NULL DEFAULT 0,
  instrument_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  day_span SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  summary VARCHAR(512) NULL,
  scan_window_start DATETIME NULL,
  scan_window_end DATETIME NULL,
  first_detected_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_scanned_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  released_at DATETIME NULL,
  released_by INT UNSIGNED NULL,
  release_note VARCHAR(512) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_gtg_status_confidence (status, confidence DESC),
  INDEX idx_gtg_last_scanned (last_scanned_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_trading_members (
  group_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  pair_hits INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (group_id, user_id),
  INDEX idx_gtm_user (user_id),
  CONSTRAINT fk_gtm_group FOREIGN KEY (group_id) REFERENCES group_trading_groups(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_trading_evidence (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  group_id INT UNSIGNED NOT NULL,
  user_a_id INT UNSIGNED NOT NULL,
  user_b_id INT UNSIGNED NOT NULL,
  segment VARCHAR(32) NOT NULL,
  instrument_key VARCHAR(128) NOT NULL,
  instrument_name VARCHAR(255) NULL,
  side_a VARCHAR(8) NOT NULL,
  side_b VARCHAR(8) NOT NULL,
  trade_a_log_id BIGINT UNSIGNED NULL,
  trade_b_log_id BIGINT UNSIGNED NULL,
  trade_a_at DATETIME NOT NULL,
  trade_b_at DATETIME NOT NULL,
  time_diff_seconds INT UNSIGNED NOT NULL DEFAULT 0,
  amount_a DECIMAL(18, 4) NULL,
  amount_b DECIMAL(18, 4) NULL,
  trade_a_title VARCHAR(255) NULL,
  trade_b_title VARCHAR(255) NULL,
  trade_a_desc VARCHAR(512) NULL,
  trade_b_desc VARCHAR(512) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_gte_group (group_id, trade_a_at DESC),
  INDEX idx_gte_pair (user_a_id, user_b_id),
  CONSTRAINT fk_gte_group FOREIGN KEY (group_id) REFERENCES group_trading_groups(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO app_settings (`key`, `value`)
VALUES
  ('group_trading_monitor_last_slot', ''),
  ('group_trading_monitor_last_run_at', '')
ON DUPLICATE KEY UPDATE `key` = `key`;
