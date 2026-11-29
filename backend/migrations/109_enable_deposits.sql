-- Per-user deposit toggle (default enabled)
ALTER TABLE users
  ADD COLUMN enable_deposits TINYINT(1) NOT NULL DEFAULT 1
  AFTER enable_withdrawals;
