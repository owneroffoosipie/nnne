-- Landing page CMS content (JSON in app_settings)

INSERT INTO app_settings (`key`, `value`) VALUES
('landing_content', NULL)
ON DUPLICATE KEY UPDATE `key` = `key`;
