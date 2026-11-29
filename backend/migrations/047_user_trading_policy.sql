-- Per-user trading policy overrides. NULL = use global app_settings defaults.
ALTER TABLE users
  ADD COLUMN policy_profit_exit_hold_minutes INT NULL DEFAULT NULL AFTER loss_limit_percent,
  ADD COLUMN policy_profit_sl_tp_hold_minutes INT NULL DEFAULT NULL AFTER policy_profit_exit_hold_minutes;
