-- Persist custom order per watchlist slot
ALTER TABLE user_watchlist
  ADD COLUMN sort_order INT UNSIGNED NOT NULL DEFAULT 0 AFTER slot;
