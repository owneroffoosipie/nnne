-- Per-user access control for all limit, GTT and SL/TP orders.

ALTER TABLE users
  ADD COLUMN enable_limit_gtt TINYINT(1) NOT NULL DEFAULT 1
  COMMENT '1 = limit/GTT/SL-TP orders enabled, 0 = disabled'
  AFTER enable_withdrawals;
