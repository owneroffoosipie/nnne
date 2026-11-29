-- 1. Modify users.role ENUM to allow 'sales' and 'rm'
ALTER TABLE users
  MODIFY COLUMN role ENUM('user', 'admin', 'distributor', 'sales', 'rm') NOT NULL DEFAULT 'user';

-- 2. Add visible_to_sales and visible_to_rm columns
ALTER TABLE users
  ADD COLUMN visible_to_sales TINYINT(1) NOT NULL DEFAULT 1,
  ADD COLUMN visible_to_rm TINYINT(1) NOT NULL DEFAULT 0;

-- 3. Create user_comments table
CREATE TABLE IF NOT EXISTS user_comments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  author_id INT UNSIGNED NOT NULL,
  comment TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_user_comments_user_id (user_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
);
