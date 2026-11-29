-- Deactivate COMEX symbols invalid or requiring Twelve Data Grow+ on Basic plan

UPDATE comex_instruments SET is_active = 0 WHERE symbol IN ('XAG/USD', 'WTI/USD', 'NG/USD');
