-- Persist last-known LSE (forex / COMEX / indices / US stocks) quotes across restarts.

CREATE TABLE IF NOT EXISTS international_ltp_cache (
  instrument_token VARCHAR(64) NOT NULL COMMENT 'e.g. forex:eurusd, stocks:aapl',
  market VARCHAR(16) NOT NULL,
  symbol VARCHAR(32) NOT NULL,
  last_price DECIMAL(24, 8) NOT NULL,
  bid DECIMAL(24, 8) DEFAULT NULL,
  ask DECIMAL(24, 8) DEFAULT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (instrument_token),
  KEY idx_intl_ltp_market (market),
  KEY idx_intl_ltp_updated (updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
