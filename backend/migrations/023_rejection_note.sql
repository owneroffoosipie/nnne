ALTER TABLE deposit_requests ADD COLUMN rejection_note VARCHAR(255) DEFAULT NULL AFTER completed_by;
ALTER TABLE withdrawal_requests ADD COLUMN rejection_note VARCHAR(255) DEFAULT NULL AFTER completed_by;
