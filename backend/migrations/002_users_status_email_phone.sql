-- Add status (pending until admin approves), and separate email + phone for new signups
ALTER TABLE users
  ADD COLUMN status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending' AFTER role,
  ADD COLUMN email VARCHAR(255) NULL AFTER name,
  ADD COLUMN phone VARCHAR(20) NULL AFTER email;

-- Unique constraints for email and phone (allow nulls for existing rows)
ALTER TABLE users ADD UNIQUE KEY uk_email (email);
ALTER TABLE users ADD UNIQUE KEY uk_phone (phone);
