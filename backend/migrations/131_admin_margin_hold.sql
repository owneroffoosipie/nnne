-- Manual admin margin block/release (reduces free margin without opening a position)
ALTER TABLE users
  ADD COLUMN admin_margin_hold DECIMAL(15,2) NOT NULL DEFAULT 0.00 AFTER main_wallet_balance;
