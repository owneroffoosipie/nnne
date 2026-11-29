-- Unify distributors into users.role = 'distributor'
-- One referral-code namespace: users.own_refer_code
-- Distributor earnings live on the same user row

ALTER TABLE users
  MODIFY COLUMN role ENUM('user', 'admin', 'distributor') NOT NULL DEFAULT 'user';

ALTER TABLE users
  ADD COLUMN distributor_wallet_balance DECIMAL(14, 2) NOT NULL DEFAULT 0
    COMMENT 'Distributor commission wallet (separate from trading main_wallet)' AFTER distributor_code,
  ADD COLUMN brokerage_mode ENUM('none', 'extra', 'share') NOT NULL DEFAULT 'none'
    AFTER distributor_wallet_balance,
  ADD COLUMN brokerage_value DECIMAL(14, 2) NOT NULL DEFAULT 0
    AFTER brokerage_mode,
  ADD COLUMN deposit_commission_percent DECIMAL(8, 2) NOT NULL DEFAULT 0
    AFTER brokerage_value,
  ADD COLUMN deposit_commission_cap DECIMAL(14, 2) NOT NULL DEFAULT 0
    AFTER deposit_commission_percent,
  ADD COLUMN distributor_user_id INT UNSIGNED NULL
    COMMENT 'users.id of distributor whose invite code was used'
    AFTER deposit_commission_cap,
  ADD COLUMN referred_by_user_id INT UNSIGNED NULL
    COMMENT 'users.id of user whose referral code was used'
    AFTER distributor_user_id;

CREATE INDEX idx_users_distributor_user_id ON users (distributor_user_id);
CREATE INDEX idx_users_referred_by_user_id ON users (referred_by_user_id);
CREATE INDEX idx_users_role ON users (role);
