-- Align distributors collation with users table (utf8mb4_unicode_ci)
ALTER TABLE distributors CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
