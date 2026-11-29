-- Trading policy: min hold time from position open when exiting / setting SL-TP in profit (0 = disabled)
INSERT INTO app_settings (`key`, `value`) VALUES
  ('policy_profit_exit_hold_minutes', '0'),
  ('policy_profit_sl_tp_hold_minutes', '0')
ON DUPLICATE KEY UPDATE `value` = `value`;
