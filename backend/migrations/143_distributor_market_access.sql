-- Broker/distributor market + instrument allowlists for referred users.
-- When market_access_restricted=1 on a distributor, linked users only see/trade
-- markets in distributor_allowed_markets. If a market also has rows in
-- distributor_allowed_instruments, only those instruments are allowed.

ALTER TABLE users
  ADD COLUMN market_access_restricted TINYINT(1) NOT NULL DEFAULT 0 AFTER broker_qr_label;

CREATE TABLE IF NOT EXISTS distributor_allowed_markets (
  distributor_user_id INT UNSIGNED NOT NULL,
  market VARCHAR(32) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (distributor_user_id, market),
  KEY idx_dam_distributor (distributor_user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS distributor_allowed_instruments (
  distributor_user_id INT UNSIGNED NOT NULL,
  market VARCHAR(32) NOT NULL,
  instrument_id INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (distributor_user_id, market, instrument_id),
  KEY idx_dai_distributor_market (distributor_user_id, market)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
