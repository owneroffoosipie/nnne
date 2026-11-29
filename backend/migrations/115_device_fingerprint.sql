-- Device fingerprint + last user-agent for multi-account signals beyond IP.

ALTER TABLE users
  ADD COLUMN signup_device_fp VARCHAR(64) NULL DEFAULT NULL COMMENT 'Device fingerprint at signup' AFTER signup_country,
  ADD COLUMN last_device_fp VARCHAR(64) NULL DEFAULT NULL COMMENT 'Latest device fingerprint' AFTER signup_device_fp,
  ADD COLUMN last_user_agent VARCHAR(512) NULL DEFAULT NULL COMMENT 'Latest browser user-agent' AFTER last_device_fp;

CREATE INDEX idx_users_last_device_fp ON users (last_device_fp);
CREATE INDEX idx_users_signup_device_fp ON users (signup_device_fp);
