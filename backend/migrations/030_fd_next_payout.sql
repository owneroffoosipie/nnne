-- Add next_payout_at to track when to credit FD profit
ALTER TABLE user_fd_investments ADD COLUMN next_payout_at TIMESTAMP NULL DEFAULT NULL AFTER started_at;

-- Backfill: set next_payout_at for active FDs (first payout = started_at + 1 period)
UPDATE user_fd_investments i
JOIN fd_plans p ON p.id = i.fd_plan_id
SET i.next_payout_at = CASE
  WHEN LOWER(p.return_frequency) = 'daily' THEN DATE_ADD(i.started_at, INTERVAL 1 DAY)
  WHEN LOWER(p.return_frequency) = 'weekly' THEN DATE_ADD(i.started_at, INTERVAL 7 DAY)
  WHEN LOWER(p.return_frequency) = 'monthly' THEN DATE_ADD(i.started_at, INTERVAL 30 DAY)
  WHEN LOWER(p.return_frequency) = 'yearly' THEN DATE_ADD(i.started_at, INTERVAL 365 DAY)
  ELSE DATE_ADD(i.started_at, INTERVAL 30 DAY)
END
WHERE i.status = 'active' AND i.next_payout_at IS NULL;
