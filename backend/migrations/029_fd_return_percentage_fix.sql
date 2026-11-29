-- Fix return_percentage size if migration 028 partially ran
ALTER TABLE fd_plans MODIFY return_percentage DECIMAL(7,4) NULL;
UPDATE fd_plans SET return_percentage = (return_amount / min_investment) * 100 WHERE min_investment > 0 AND (return_percentage IS NULL OR return_percentage = 0);
UPDATE fd_plans SET return_percentage = 0 WHERE return_percentage IS NULL;
ALTER TABLE fd_plans MODIFY return_percentage DECIMAL(7,4) NOT NULL DEFAULT 0;
