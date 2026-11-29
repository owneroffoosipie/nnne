-- Add side column for long (BUY) vs short (SELL) positions
ALTER TABLE option_positions ADD COLUMN side ENUM('BUY','SELL') NOT NULL DEFAULT 'BUY' AFTER option_type;
