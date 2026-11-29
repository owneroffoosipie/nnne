-- Cap for percent brokerage (₹). NULL / 0 = no upper limit.
ALTER TABLE user_brokerage_settings
  ADD COLUMN fee_cap DECIMAL(14, 2) NULL DEFAULT NULL
  AFTER fee_value;
