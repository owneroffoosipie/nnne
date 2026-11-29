-- Per-instrument MCX leverage overrides (NULL = use global leverage_mcx_* app settings)
ALTER TABLE option_instruments
  ADD COLUMN leverage_intraday DECIMAL(10, 2) NULL DEFAULT NULL COMMENT 'MCX intraday leverage override',
  ADD COLUMN leverage_carry DECIMAL(10, 2) NULL DEFAULT NULL COMMENT 'MCX carry leverage override';
