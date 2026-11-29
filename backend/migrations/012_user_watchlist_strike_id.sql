-- Add strike_id to user_watchlist (option_instrument_strikes.id)
-- When strike is deleted after expiry, we can filter out invalid items
ALTER TABLE user_watchlist
  ADD COLUMN strike_id INT UNSIGNED NULL COMMENT 'option_instrument_strikes.id' AFTER option_type,
  ADD INDEX idx_strike (strike_id);
