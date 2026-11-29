-- Single flat brokerage per user (NULL = use global app setting).

ALTER TABLE users
  ADD COLUMN brokerage_amount DECIMAL(14, 2) NULL DEFAULT NULL
  AFTER loss_limit_percent;

-- Prefer highest fixed amount previously set on any segment
UPDATE users u
INNER JOIN (
  SELECT user_id, MAX(fee_value) AS amt
  FROM user_brokerage_settings
  WHERE fee_type = 'fixed' AND fee_value IS NOT NULL
  GROUP BY user_id
) s ON s.user_id = u.id
SET u.brokerage_amount = s.amt;

-- Segment fully disabled with no fixed/percent -> free brokerage (0)
UPDATE users u
SET u.brokerage_amount = 0
WHERE u.brokerage_amount IS NULL
  AND EXISTS (
    SELECT 1 FROM user_brokerage_settings ub
    WHERE ub.user_id = u.id AND ub.fee_type = 'disabled'
  )
  AND NOT EXISTS (
    SELECT 1 FROM user_brokerage_settings ub
    WHERE ub.user_id = u.id AND ub.fee_type IN ('fixed', 'percent')
  );
