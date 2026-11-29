-- Leverage margin tracking: margin_used on positions (blocked from available balance).
ALTER TABLE stock_positions
  ADD COLUMN margin_used DECIMAL(15,2) NOT NULL DEFAULT 0.00 AFTER avg_price;

ALTER TABLE option_positions
  ADD COLUMN margin_used DECIMAL(15,2) NOT NULL DEFAULT 0.00 AFTER avg_price;
