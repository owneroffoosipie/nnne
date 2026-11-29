-- Separate CE/PE spread defaults for MCX vs NFO index options (NSE/BSE).

INSERT INTO app_settings (`key`, `value`)
SELECT 'mcx_option_spread_percent', COALESCE(
  (SELECT `value` FROM app_settings WHERE `key` = 'option_spread_percent' LIMIT 1),
  '1'
)
WHERE NOT EXISTS (
  SELECT 1 FROM app_settings WHERE `key` = 'mcx_option_spread_percent'
);

INSERT INTO app_settings (`key`, `value`)
SELECT 'mcx_option_spread_cap_rs', COALESCE(
  (SELECT `value` FROM app_settings WHERE `key` = 'option_spread_cap_rs' LIMIT 1),
  '1'
)
WHERE NOT EXISTS (
  SELECT 1 FROM app_settings WHERE `key` = 'mcx_option_spread_cap_rs'
);
