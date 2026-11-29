-- Fixed option-sell margins (CE/PE only; NSE + MCX options). Per lot in ₹.

INSERT INTO app_settings (`key`, `value`) VALUES
  ('option_sell_intraday_margin', '10000'),
  ('option_sell_carry_margin', '20000')
ON DUPLICATE KEY UPDATE `key` = `key`;
