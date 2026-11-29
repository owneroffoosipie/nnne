-- Unique public alphanumeric client ID for users (support/search identity)

ALTER TABLE users
  ADD COLUMN client_id VARCHAR(16) NULL DEFAULT NULL
    COMMENT 'Public alphanumeric client ID'
    AFTER phone;

CREATE UNIQUE INDEX uk_users_client_id ON users (client_id);
