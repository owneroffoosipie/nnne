-- Add kyc_status: 0 = not verified, 1 = verified (show blue tick)
ALTER TABLE users ADD COLUMN kyc_status TINYINT(1) NOT NULL DEFAULT 0 AFTER status;
