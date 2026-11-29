ALTER TABLE deposit_requests ADD COLUMN screenshot_url VARCHAR(255) DEFAULT NULL COMMENT 'User-uploaded payment screenshot' AFTER payment_reference;
