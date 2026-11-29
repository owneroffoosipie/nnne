-- Sales staff see all clients again; RM assignment stays per-user.
UPDATE users SET assigned_sales_id = NULL WHERE assigned_sales_id IS NOT NULL;
UPDATE users SET visible_to_sales = 1 WHERE role = 'user' AND visible_to_sales = 0;
