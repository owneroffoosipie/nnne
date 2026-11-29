-- Add stop_loss_price for SELL GTT orders (exit from bought position)
ALTER TABLE option_gtt_orders
  ADD COLUMN stop_loss_price DECIMAL(15,2) NULL DEFAULT NULL AFTER trigger_price;
