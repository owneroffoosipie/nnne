-- Normalize platform name and refresh landing defaults (remove homie template artifacts)
UPDATE app_settings
SET `value` = 'Trade Baazar'
WHERE `key` = 'app_name'
  AND LOWER(`value`) IN ('apna bazar', 'apna baazar', 'trade baazar', 'apnaapna');
