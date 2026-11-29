-- Capture basic signup location (IP geolocation) for state-wise analytics.

ALTER TABLE users
  ADD COLUMN signup_ip VARCHAR(45) NULL DEFAULT NULL COMMENT 'Client IP at signup' AFTER last_seen_at,
  ADD COLUMN signup_state VARCHAR(80) NULL DEFAULT NULL COMMENT 'State/region at signup' AFTER signup_ip,
  ADD COLUMN signup_city VARCHAR(80) NULL DEFAULT NULL COMMENT 'City at signup' AFTER signup_state,
  ADD COLUMN signup_country VARCHAR(80) NULL DEFAULT NULL COMMENT 'Country at signup' AFTER signup_city;

CREATE INDEX idx_users_signup_state ON users (signup_state);
