-- Option CE/PE spread from LTP: min(LTP × percent / 100, cap_rs) each side
INSERT INTO app_settings (`key`, `value`) VALUES
  ('option_spread_percent', '1'),
  ('option_spread_cap_rs', '1')
ON DUPLICATE KEY UPDATE `key` = `key`;
