-- Extend carry_forward_logs.action for revalidation and carry liquidation events
ALTER TABLE carry_forward_logs
  MODIFY COLUMN action ENUM(
    'carried',
    'partial',
    'liquidated',
    'revalidated',
    'carry_liquidated',
    'skipped',
    'failed'
  ) NOT NULL;
