-- Track bonus wallet margin blocked per open position (returned to bonus on exit).
ALTER TABLE stock_positions
  ADD COLUMN bonus_margin_used DECIMAL(15,2) NOT NULL DEFAULT 0.00 AFTER margin_used;

ALTER TABLE us_stock_positions
  ADD COLUMN bonus_margin_used DECIMAL(15,2) NOT NULL DEFAULT 0.00 AFTER margin_used;

ALTER TABLE crypto_positions
  ADD COLUMN bonus_margin_used DECIMAL(15,2) NOT NULL DEFAULT 0.00 AFTER margin_used;

ALTER TABLE international_positions
  ADD COLUMN bonus_margin_used DECIMAL(15,2) NOT NULL DEFAULT 0.00 AFTER margin_used;

ALTER TABLE option_positions
  ADD COLUMN bonus_margin_used DECIMAL(15,2) NOT NULL DEFAULT 0.00 AFTER margin_used;
