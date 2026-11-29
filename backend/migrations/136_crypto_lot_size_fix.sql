-- Re-apply canonical crypto lot sizes (fixes admin misconfiguration e.g. lot_size = 1 on ETHUSDT).
UPDATE crypto_instruments SET lot_size = CASE symbol
  WHEN 'BTCUSDT' THEN 0.001
  WHEN 'ETHUSDT' THEN 0.01
  WHEN 'SOLUSDT' THEN 0.1
  WHEN 'XRPUSDT' THEN 1
  WHEN 'BNBUSDT' THEN 0.01
  WHEN 'DOGEUSDT' THEN 1
  WHEN 'ADAUSDT' THEN 1
  WHEN 'SUIUSDT' THEN 1
  WHEN 'LINKUSDT' THEN 0.1
  WHEN 'AVAXUSDT' THEN 0.1
  ELSE lot_size
END
WHERE symbol IN (
  'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'BNBUSDT',
  'DOGEUSDT', 'ADAUSDT', 'SUIUSDT', 'LINKUSDT', 'AVAXUSDT'
);
