-- Make trigger_price nullable for SELL GTT (when only stop loss is provided)
ALTER TABLE option_gtt_orders
  MODIFY COLUMN trigger_price DECIMAL(15,2) NULL DEFAULT NULL;
