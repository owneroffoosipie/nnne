ALTER TABLE option_instruments ADD COLUMN exchange VARCHAR(20) NOT NULL DEFAULT 'NFO';

UPDATE option_instruments SET exchange = 'MCX' WHERE is_mcx = 1;
UPDATE option_instruments SET exchange = 'BFO' WHERE name = 'SENSEX';
