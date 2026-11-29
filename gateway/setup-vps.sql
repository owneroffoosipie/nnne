-- Run on your VPS as MySQL root:
--   mysql -u root -p < setup-vps.sql
--   mysql -u root -p gateway < database.sql

CREATE DATABASE IF NOT EXISTS gateway
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

CREATE USER IF NOT EXISTS 'gateway'@'localhost' IDENTIFIED BY 'gateway890@';
CREATE USER IF NOT EXISTS 'gateway'@'127.0.0.1' IDENTIFIED BY 'gateway890@';

GRANT ALL PRIVILEGES ON gateway.* TO 'gateway'@'localhost';
GRANT ALL PRIVILEGES ON gateway.* TO 'gateway'@'127.0.0.1';

FLUSH PRIVILEGES;
