-- Per-user brokerage by market/segment (restores per-segment overrides).

ALTER TABLE user_brokerage_settings
  MODIFY COLUMN segment ENUM(
    'stocks', 'options', 'futures', 'mcx',
    'crypto', 'forex', 'comex', 'indices', 'us_stocks'
  ) NOT NULL;

-- Copy legacy single users.brokerage_amount into per-segment fixed rows when no overrides exist.
INSERT INTO user_brokerage_settings (user_id, segment, fee_type, fee_value, fee_cap)
SELECT u.id, seg.segment, 'fixed', u.brokerage_amount, NULL
FROM users u
CROSS JOIN (
  SELECT 'stocks' AS segment UNION ALL SELECT 'options' UNION ALL SELECT 'futures' UNION ALL SELECT 'mcx'
  UNION ALL SELECT 'crypto' UNION ALL SELECT 'forex' UNION ALL SELECT 'comex'
  UNION ALL SELECT 'indices' UNION ALL SELECT 'us_stocks'
) seg
WHERE u.brokerage_amount IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM user_brokerage_settings ub WHERE ub.user_id = u.id
  );
