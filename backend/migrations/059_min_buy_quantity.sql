-- Minimum buy quantity / lots per instrument type

ALTER TABLE instruments
  ADD COLUMN min_qty INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'Minimum shares per buy order';

ALTER TABLE option_instruments
  ADD COLUMN min_lots DECIMAL(12, 4) NOT NULL DEFAULT 1 COMMENT 'Minimum lots per buy order';

ALTER TABLE forex_instruments
  ADD COLUMN min_lots DECIMAL(12, 4) NOT NULL DEFAULT 1 COMMENT 'Minimum lots per buy order';

ALTER TABLE comex_instruments
  ADD COLUMN min_lots DECIMAL(12, 4) NOT NULL DEFAULT 1 COMMENT 'Minimum lots per buy order';

ALTER TABLE indices_instruments
  ADD COLUMN min_lots DECIMAL(12, 4) NOT NULL DEFAULT 1 COMMENT 'Minimum lots per buy order';

ALTER TABLE us_stocks_instruments
  ADD COLUMN min_lots DECIMAL(12, 4) NOT NULL DEFAULT 1 COMMENT 'Minimum lots per buy order';
