-- Per-instrument auto-maintain rules + nightly schedule settings
-- max_expiries: how many upcoming expiries to keep (NULL/0 = do not auto-add)
-- strike_count: total strikes around ATM (e.g. 20 → 10 down + 10 up); NULL/0 = do not auto-build
-- futures_auto_renew: when 1, nightly job adds next future expiry + refreshes future_token

ALTER TABLE option_instruments
  ADD COLUMN max_expiries INT NULL DEFAULT NULL AFTER strike_step,
  ADD COLUMN strike_count INT NULL DEFAULT NULL AFTER max_expiries,
  ADD COLUMN futures_auto_renew TINYINT(1) NOT NULL DEFAULT 0 AFTER strike_count;

INSERT INTO app_settings (`key`, `value`) VALUES
  ('instrument_maintain_check_time', '23:50'),
  ('instrument_maintain_last_run_date', '')
ON DUPLICATE KEY UPDATE `key` = `key`;
