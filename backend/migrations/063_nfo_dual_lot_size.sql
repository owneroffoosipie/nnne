-- Separate lot sizes for NFO index instruments (Nifty 50, Sensex, Bank Nifty, Fin Nifty, etc.)
-- option_lot_size: CE/PE options | future_lot_size: index/future purchase
-- MCX and standalone future rows keep using lot_size only.

ALTER TABLE option_instruments
  ADD COLUMN option_lot_size DECIMAL(20,4) NULL COMMENT 'CE/PE lot size for NFO indices' AFTER lot_size,
  ADD COLUMN future_lot_size DECIMAL(20,4) NULL COMMENT 'Index/future lot size for NFO indices' AFTER option_lot_size;

UPDATE option_instruments
SET option_lot_size = lot_size,
    future_lot_size = lot_size
WHERE is_mcx = 0 AND is_future = 0;
