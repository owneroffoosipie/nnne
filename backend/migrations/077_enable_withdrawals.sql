ALTER TABLE users
  ADD COLUMN enable_withdrawals TINYINT(1) NOT NULL DEFAULT 1
  COMMENT '1 = user can request withdrawals, 0 = blocked'
  AFTER enable_us_stocks;
