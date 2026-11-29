-- Allow re-entering a stock after close: unique must not apply to closed rows.
-- MySQL/MariaDB treat NULL as distinct in UNIQUE indexes, so only open rows collide.

ALTER TABLE stock_positions DROP INDEX uk_user_instrument;

ALTER TABLE stock_positions
  ADD COLUMN open_uniq_key VARCHAR(64)
    GENERATED ALWAYS AS (
      IF(status = 'open', CONCAT(user_id, '-', instrument_id), NULL)
    ) STORED,
  ADD UNIQUE KEY uk_open_user_instrument (open_uniq_key);
