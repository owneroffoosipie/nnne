-- Replace FXCM with Twelve Data market data settings

DELETE FROM app_settings WHERE `key` IN (
  'fxcm_enabled', 'fxcm_environment', 'fxcm_api_host', 'fxcm_access_token',
  'fxcm_forex_symbols', 'fxcm_comex_symbols', 'fxcm_us_symbols'
);

INSERT INTO app_settings (`key`, `value`) VALUES
  ('twelvedata_enabled', '0'),
  ('twelvedata_api_key', ''),
  ('twelvedata_rest_base_url', 'https://api.twelvedata.com'),
  ('twelvedata_ws_base_url', 'wss://ws.twelvedata.com'),
  ('twelvedata_forex_symbols', 'EUR/USD\nGBP/USD\nUSD/JPY\nUSD/CHF\nAUD/USD\nUSD/CAD\nNZD/USD\nEUR/GBP\nEUR/JPY\nGBP/JPY'),
  ('twelvedata_comex_symbols', 'XAU/USD\nXAG/USD\nWTI/USD\nBZ/USD\nHG/USD\nNG/USD'),
  ('twelvedata_us_symbols', 'AAPL\nTSLA\nNVDA\nMSFT\nAMZN\nMETA\nGOOGL\nSPY\nQQQ\nDIA')
ON DUPLICATE KEY UPDATE `key` = `key`;
