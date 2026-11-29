-- Backfill nightly maintain for all dedicated future instruments
UPDATE option_instruments
SET max_expiries = 1,
    futures_auto_renew = 1
WHERE is_future = 1;