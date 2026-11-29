-- Support fractional option lots (e.g. 0.1)
ALTER TABLE option_positions
  MODIFY lots DECIMAL(12,4) UNSIGNED NOT NULL DEFAULT 1.0000;

ALTER TABLE option_gtt_orders
  MODIFY lots DECIMAL(12,4) UNSIGNED NOT NULL DEFAULT 1.0000;
