-- Per-user loss limit override (% of main wallet balance). NULL = use global app_loss_limit_percent.
ALTER TABLE users
  ADD COLUMN loss_limit_percent DECIMAL(5,2) NULL DEFAULT NULL AFTER options_loss_limit;
