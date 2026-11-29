-- Add wallet balance and loss limit columns to users table
ALTER TABLE users
  ADD COLUMN main_wallet_balance   DECIMAL(15,2) NOT NULL DEFAULT 0.00 AFTER status,
  ADD COLUMN options_balance       DECIMAL(15,2) NOT NULL DEFAULT 0.00 AFTER main_wallet_balance,
  ADD COLUMN options_loss_limit    DECIMAL(15,2) NOT NULL DEFAULT 0.00 AFTER options_balance,
  ADD COLUMN stocks_balance        DECIMAL(15,2) NOT NULL DEFAULT 0.00 AFTER options_loss_limit,
  ADD COLUMN stocks_loss_limit     DECIMAL(15,2) NOT NULL DEFAULT 0.00 AFTER stocks_balance;
