-- Add kite_search_name for Kite search (e.g. "NIFTY BANK", "NIFTY 50")
ALTER TABLE option_instruments ADD COLUMN kite_search_name VARCHAR(255) NULL AFTER name;
