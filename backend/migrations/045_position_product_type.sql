-- Intraday (MIS) vs carry forward (NRML/CNC). New trades default to intraday.
ALTER TABLE stock_positions
  ADD COLUMN product_type ENUM('intraday', 'carry') NOT NULL DEFAULT 'intraday' AFTER margin_used;

ALTER TABLE option_positions
  ADD COLUMN product_type ENUM('intraday', 'carry') NOT NULL DEFAULT 'intraday' AFTER margin_used;

INSERT INTO app_settings (`key`, `value`)
VALUES ('carry_forward_check_time', '15:15')
ON DUPLICATE KEY UPDATE `key` = `key`;
