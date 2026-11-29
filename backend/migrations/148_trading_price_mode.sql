INSERT INTO app_settings (`key`, `value`) VALUES
  ('trading_price_mode', 'bid_ask')
ON DUPLICATE KEY UPDATE `key` = `key`;
