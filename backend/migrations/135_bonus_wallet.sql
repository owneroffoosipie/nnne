-- Bonus wallet: admin-granted balance usable on trades up to bonus_usage_percent of order total.
ALTER TABLE users
  ADD COLUMN bonus_wallet_balance DECIMAL(15,2) NOT NULL DEFAULT 0.00
    AFTER referral_wallet_balance,
  ADD COLUMN bonus_usage_percent DECIMAL(5,2) NULL DEFAULT NULL
    COMMENT 'Max % of order total payable from bonus wallet; NULL = global default'
    AFTER bonus_wallet_balance;

INSERT INTO app_settings (`key`, `value`)
VALUES ('bonus_wallet_usage_percent', '5')
ON DUPLICATE KEY UPDATE `key` = `key`;
