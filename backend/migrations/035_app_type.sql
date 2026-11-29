-- App mode: normal (live) or paper (simulated — future paper-specific settings)
INSERT INTO app_settings (`key`, `value`) VALUES ('app_type', 'normal')
ON DUPLICATE KEY UPDATE `key` = `key`;
