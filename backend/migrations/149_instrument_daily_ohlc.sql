-- Daily OHLC cache per instrument token (prev close + today's O/H/L/LTP)

CREATE TABLE IF NOT EXISTS instrument_daily_ohlc (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  instrument_token VARCHAR(64) NOT NULL,
  trade_date DATE NOT NULL,
  open_price DECIMAL(18, 6) NULL,
  high_price DECIMAL(18, 6) NULL,
  low_price DECIMAL(18, 6) NULL,
  close_price DECIMAL(18, 6) NULL COMMENT 'Previous trading day close (day P&L baseline)',
  last_price DECIMAL(18, 6) NULL,
  change_abs DECIMAL(18, 6) NULL,
  change_pct DECIMAL(18, 6) NULL,
  source VARCHAR(32) NOT NULL DEFAULT 'kite',
  synced_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_token_date (instrument_token, trade_date),
  KEY idx_trade_date (trade_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
