-- Beta notice popup on user dashboard (admin can enable/disable + edit message)
INSERT INTO app_settings (`key`, `value`) VALUES
  ('beta_popup_enabled', '1'),
  ('beta_popup_title', 'Beta Version'),
  ('beta_popup_message', 'This is a beta version of the app. If you encounter any problem in trading or find any bug, please report it to customer support immediately.'),
  ('beta_popup_version', '1')
ON DUPLICATE KEY UPDATE `value` = `value`;
