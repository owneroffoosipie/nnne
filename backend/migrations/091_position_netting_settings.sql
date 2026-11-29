-- Per-market position netting toggles (1 = net opposite side on order, 0 = keep long/short separate)
INSERT INTO app_settings (`key`, `value`) VALUES
  ('position_netting_stocks', '1'),
  ('position_netting_us_stocks', '1'),
  ('position_netting_crypto', '1'),
  ('position_netting_forex', '1'),
  ('position_netting_comex', '1'),
  ('position_netting_indices', '1'),
  ('position_netting_options', '1'),
  ('position_netting_futures', '1'),
  ('position_netting_mcx', '1')
ON DUPLICATE KEY UPDATE `key` = `key`;

-- Allow simultaneous open long + short rows (one row per side per instrument)
ALTER TABLE stock_positions DROP INDEX uk_open_user_instrument;
ALTER TABLE stock_positions DROP COLUMN open_uniq_key;

ALTER TABLE stock_positions
  ADD COLUMN open_side_uniq_key VARCHAR(80)
    GENERATED ALWAYS AS (
      IF(status = 'open', CONCAT(user_id, '-', instrument_id, '-', side), NULL)
    ) STORED,
  ADD UNIQUE KEY uk_open_user_instrument_side (open_side_uniq_key);

ALTER TABLE us_stock_positions DROP INDEX uk_user_us_stock;

ALTER TABLE us_stock_positions
  ADD COLUMN open_side_uniq_key VARCHAR(80)
    GENERATED ALWAYS AS (
      IF(status = 'open', CONCAT(user_id, '-', us_stock_instrument_id, '-', side), NULL)
    ) STORED,
  ADD UNIQUE KEY uk_open_user_us_stock_side (open_side_uniq_key);
