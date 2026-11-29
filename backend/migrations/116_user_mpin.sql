-- 4-digit app MPIN (bcrypt hash). Used as lock when app is reopened.
ALTER TABLE users
  ADD COLUMN mpin_hash VARCHAR(255) NULL DEFAULT NULL
  COMMENT 'bcrypt hash of 4-digit MPIN'
  AFTER password_hash;
