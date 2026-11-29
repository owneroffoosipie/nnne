-- Long (BUY) vs short (SELL) for stocks and index
ALTER TABLE stock_positions
  ADD COLUMN side ENUM('BUY','SELL') NOT NULL DEFAULT 'BUY' AFTER avg_price;
