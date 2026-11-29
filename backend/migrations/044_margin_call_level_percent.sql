-- Default margin call warning level (Margin Level = Equity / Used Margin × 100)
INSERT INTO app_settings (`key`, `value`)
VALUES ('margin_call_level_percent', '120')
ON DUPLICATE KEY UPDATE `key` = `key`;
