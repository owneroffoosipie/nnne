-- Durable last-seen for online/offline presence
ALTER TABLE users
  ADD COLUMN last_seen_at DATETIME NULL DEFAULT NULL AFTER updated_at;
