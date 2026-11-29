-- LSE provider: max 32 concurrent symbols — keep top sort_order per segment.

UPDATE forex_instruments SET is_active = 0;
UPDATE forex_instruments f
  INNER JOIN (
    SELECT id FROM forex_instruments ORDER BY sort_order ASC, id ASC LIMIT 8
  ) keep ON keep.id = f.id
SET f.is_active = 1;

UPDATE comex_instruments SET is_active = 0;
UPDATE comex_instruments c
  INNER JOIN (
    SELECT id FROM comex_instruments ORDER BY sort_order ASC, id ASC LIMIT 7
  ) keep ON keep.id = c.id
SET c.is_active = 1;

UPDATE indices_instruments SET is_active = 0;
UPDATE indices_instruments i
  INNER JOIN (
    SELECT id FROM indices_instruments ORDER BY sort_order ASC, id ASC LIMIT 5
  ) keep ON keep.id = i.id
SET i.is_active = 1;

UPDATE us_stocks_instruments SET is_active = 0;
UPDATE us_stocks_instruments u
  INNER JOIN (
    SELECT id FROM us_stocks_instruments ORDER BY sort_order ASC, id ASC LIMIT 12
  ) keep ON keep.id = u.id
SET u.is_active = 1;

INSERT INTO app_settings (`key`, `value`) VALUES ('lse_max_symbols', '32')
ON DUPLICATE KEY UPDATE `value` = '32';