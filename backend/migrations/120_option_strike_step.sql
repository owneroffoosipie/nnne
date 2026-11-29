-- Saved strike generation step for NFO/BFO index options (quick expiry setup)
ALTER TABLE option_instruments
  ADD COLUMN strike_step DECIMAL(12,2) NULL DEFAULT NULL AFTER step_range;
