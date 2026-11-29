-- Replace Twelve Data with Massive.com market data settings

DELETE FROM app_settings WHERE `key` IN (
  'twelvedata_enabled', 'twelvedata_api_key', 'twelvedata_rest_base_url', 'twelvedata_ws_base_url',
  'twelvedata_forex_symbols', 'twelvedata_comex_symbols', 'twelvedata_us_symbols'
);

INSERT INTO app_settings (`key`, `value`) VALUES
  ('massive_enabled', '0'),
  ('massive_api_key', ''),
  ('massive_ws_forex_url', 'wss://socket.massive.com/forex'),
  ('massive_ws_futures_url', 'wss://socket.massive.com/futures')
ON DUPLICATE KEY UPDATE `key` = `key`;

-- Reactivate COMEX symbols previously disabled for Twelve Data trial limits
UPDATE comex_instruments SET is_active = 1 WHERE symbol IN ('XAG/USD', 'WTI/USD');
