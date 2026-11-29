ALTER TABLE market_gtt_orders
  ADD COLUMN position_id INT UNSIGNED NULL AFTER instrument_id,
  ADD COLUMN position_side ENUM('BUY','SELL') NULL AFTER position_id;

ALTER TABLE option_gtt_orders
  ADD COLUMN position_id INT UNSIGNED NULL AFTER option_instrument_id,
  ADD COLUMN position_side ENUM('BUY','SELL') NULL AFTER position_id;
