-- Add image_url column to notifications
ALTER TABLE notifications
  ADD COLUMN image_url VARCHAR(512) NULL DEFAULT NULL AFTER enable_popup;
