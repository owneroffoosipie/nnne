-- Per-user instrument blocks (deny specific symbols within an enabled market)

CREATE TABLE IF NOT EXISTS user_instrument_blocks (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  market VARCHAR(32) NOT NULL,
  instrument_id INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_user_instrument_block (user_id, market, instrument_id),
  KEY idx_user_instrument_blocks_user (user_id),
  KEY idx_user_instrument_blocks_market (market)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
