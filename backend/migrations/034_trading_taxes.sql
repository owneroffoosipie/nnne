-- Configurable trading taxes/charges (STT, GST, exchange fees, etc.)
CREATE TABLE IF NOT EXISTS trading_taxes (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(40) NOT NULL,
  name VARCHAR(80) NOT NULL,
  rate_percent DECIMAL(12,6) NOT NULL DEFAULT 0,
  basis ENUM('turnover', 'taxable_charges') NOT NULL DEFAULT 'turnover',
  side ENUM('sell', 'buy', 'both') NOT NULL DEFAULT 'sell',
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_trading_taxes_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- India NSE index/stock options — typical rates (Apr 2026 STT, NSE exchange charges FY 25-26)
INSERT INTO trading_taxes (code, name, rate_percent, basis, side, enabled, sort_order) VALUES
  ('stt', 'STT (Options — sell premium)', 0.15, 'turnover', 'sell', 1, 1),
  ('exchange', 'Exchange transaction charges', 0.03503, 'turnover', 'both', 1, 2),
  ('sebi', 'SEBI turnover fee', 0.0001, 'turnover', 'both', 1, 3),
  ('stamp', 'Stamp duty (buy side)', 0.003, 'turnover', 'buy', 1, 4),
  ('gst', 'GST on brokerage + exchange + SEBI', 18, 'taxable_charges', 'both', 1, 5)
ON DUPLICATE KEY UPDATE name = VALUES(name);
