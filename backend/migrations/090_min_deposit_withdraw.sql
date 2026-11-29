-- Minimum deposit / withdrawal amounts (₹). 0 = no minimum.
INSERT INTO app_settings (`key`, `value`) VALUES
  ('min_deposit_amount', '0'),
  ('min_withdraw_amount', '0')
ON DUPLICATE KEY UPDATE `value` = `value`;
