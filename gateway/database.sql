-- Payment Gateway Database Schema
-- VPS: run setup-vps.sql first, then import this file

CREATE DATABASE IF NOT EXISTS gateway
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE gateway;

CREATE TABLE IF NOT EXISTS payments (
    id                  BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    order_id            VARCHAR(100)  NOT NULL COMMENT 'Order ID from external app',
    razorpay_order_id   VARCHAR(100)  DEFAULT NULL,
    razorpay_payment_id VARCHAR(100)  DEFAULT NULL,
    razorpay_signature  VARCHAR(255)  DEFAULT NULL,
    amount              INT UNSIGNED  NOT NULL COMMENT 'Amount in paise',
    currency            VARCHAR(10)   NOT NULL DEFAULT 'INR',
    status              ENUM('pending', 'paid', 'failed') NOT NULL DEFAULT 'pending',
    payment_method      VARCHAR(50)   DEFAULT NULL,
    customer_email      VARCHAR(255)  DEFAULT NULL,
    customer_phone      VARCHAR(20)   DEFAULT NULL,
    webhook_received    TINYINT(1)    NOT NULL DEFAULT 0,
    paid_at             DATETIME      DEFAULT NULL,
    created_at          DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    UNIQUE KEY uk_order_id (order_id),
    INDEX idx_razorpay_order_id (razorpay_order_id),
    INDEX idx_razorpay_payment_id (razorpay_payment_id),
    INDEX idx_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS webhook_logs (
    id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    event       VARCHAR(100) NOT NULL,
    payload     JSON         NOT NULL,
    order_id    VARCHAR(100) DEFAULT NULL,
    processed   TINYINT(1)   NOT NULL DEFAULT 0,
    created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_event (event),
    INDEX idx_order_id (order_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
