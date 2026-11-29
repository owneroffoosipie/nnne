-- Assign clients to a specific Sales / RM staff member (not all staff).
ALTER TABLE users
  ADD COLUMN assigned_sales_id INT NULL DEFAULT NULL AFTER visible_to_rm,
  ADD COLUMN assigned_rm_id INT NULL DEFAULT NULL AFTER assigned_sales_id;

CREATE INDEX idx_users_assigned_sales_id ON users (assigned_sales_id);
CREATE INDEX idx_users_assigned_rm_id ON users (assigned_rm_id);
