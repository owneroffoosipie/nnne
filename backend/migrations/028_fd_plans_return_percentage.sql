-- Add return_percentage to fd_plans. Percentage is the source of truth.
ALTER TABLE fd_plans ADD COLUMN return_percentage DECIMAL(7,4) NULL AFTER return_amount;
UPDATE fd_plans SET return_percentage = (return_amount / min_investment) * 100 WHERE min_investment > 0;
UPDATE fd_plans SET return_percentage = 0 WHERE return_percentage IS NULL;
ALTER TABLE fd_plans MODIFY return_percentage DECIMAL(7,4) NOT NULL DEFAULT 0;
