-- Super admin vs admin roles + per-admin permission toggles
ALTER TABLE users
  MODIFY COLUMN role ENUM('user', 'admin', 'super_admin', 'distributor', 'sales', 'rm') NOT NULL DEFAULT 'user';

-- Existing admins become super_admin so nothing breaks
UPDATE users SET role = 'super_admin' WHERE role = 'admin';

CREATE TABLE IF NOT EXISTS admin_permissions (
  user_id INT UNSIGNED NOT NULL,
  permission_key VARCHAR(64) NOT NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 0,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, permission_key),
  CONSTRAINT fk_admin_permissions_user
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
