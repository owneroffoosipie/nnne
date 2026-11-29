-- 130: Track last quantity add time to enforce profit exit hold after adds (prevents timer bypass)

ALTER TABLE option_positions
  ADD COLUMN last_added_at TIMESTAMP NULL DEFAULT NULL AFTER created_at;

ALTER TABLE stock_positions
  ADD COLUMN last_added_at TIMESTAMP NULL DEFAULT NULL AFTER created_at;

ALTER TABLE us_stock_positions
  ADD COLUMN last_added_at TIMESTAMP NULL DEFAULT NULL AFTER created_at;

ALTER TABLE international_positions
  ADD COLUMN last_added_at TIMESTAMP NULL DEFAULT NULL AFTER created_at;

ALTER TABLE crypto_positions
  ADD COLUMN last_added_at TIMESTAMP NULL DEFAULT NULL AFTER created_at;

UPDATE option_positions SET last_added_at = created_at WHERE last_added_at IS NULL;
UPDATE stock_positions SET last_added_at = created_at WHERE last_added_at IS NULL;
UPDATE us_stock_positions SET last_added_at = created_at WHERE last_added_at IS NULL;
UPDATE international_positions SET last_added_at = created_at WHERE last_added_at IS NULL;
UPDATE crypto_positions SET last_added_at = created_at WHERE last_added_at IS NULL;
