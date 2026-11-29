CREATE TABLE IF NOT EXISTS auth_otp_challenges (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  purpose VARCHAR(32) NOT NULL,
  phone VARCHAR(15) NOT NULL,
  user_id BIGINT UNSIGNED NULL,
  otp_hash VARCHAR(255) NOT NULL,
  expires_at DATETIME NOT NULL,
  verified_at DATETIME NULL,
  attempt_count INT NOT NULL DEFAULT 0,
  ip VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_otp_phone_purpose (phone, purpose),
  KEY idx_otp_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS auth_otp_rate_buckets (
  bucket_key VARCHAR(128) NOT NULL,
  hit_count INT NOT NULL DEFAULT 0,
  window_start DATETIME NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (bucket_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO app_settings (`key`, `value`) VALUES
  ('sms_renflair_api_key', ''),
  ('sms_otp_app_label', ''),
  ('otp_enabled', '0'),
  ('otp_signup_enabled', '1'),
  ('otp_login_enabled', '0'),
  ('otp_withdraw_enabled', '0'),
  ('otp_forgot_password_enabled', '0'),
  ('otp_length', '4'),
  ('otp_ttl_minutes', '10'),
  ('otp_resend_cooldown_seconds', '60'),
  ('otp_max_verify_attempts', '5'),
  ('otp_rate_limit_phone_per_hour', '5'),
  ('otp_rate_limit_ip_per_hour', '25'),
  ('signup_requires_admin_approval', '')
ON DUPLICATE KEY UPDATE `value` = `value`;