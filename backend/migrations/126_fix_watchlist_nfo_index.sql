-- Fix watchlist rows saved as stock but token is an NFO index spot (Nifty, Bank Nifty, etc.)
UPDATE user_watchlist w
JOIN option_instruments oi
  ON oi.is_active = 1 AND oi.is_mcx = 0 AND oi.is_future = 0
 AND oi.instrument_token IS NOT NULL AND oi.instrument_token != ''
 AND CAST(oi.instrument_token AS CHAR) COLLATE utf8mb4_unicode_ci = CAST(w.instrument_token AS CHAR) COLLATE utf8mb4_unicode_ci
SET w.instrument_type = 'index',
    w.option_instrument_id = oi.id,
    w.option_type = COALESCE(NULLIF(w.option_type, ''), 'IDX')
WHERE w.strike_id IS NULL
  AND (w.option_type IS NULL OR UPPER(w.option_type) NOT IN ('CE', 'PE'))
  AND (w.instrument_type = 'stock' OR w.option_instrument_id != oi.id);

-- Index rows missing option_type
UPDATE user_watchlist w
SET w.option_type = 'IDX'
WHERE w.strike_id IS NULL
  AND w.instrument_type = 'index'
  AND (w.option_type IS NULL OR w.option_type = '');
