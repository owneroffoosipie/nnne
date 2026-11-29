-- User preference: open = P&L on open positions only (default), day = broker-style day cumulative P&L
ALTER TABLE users
  ADD COLUMN portfolio_pnl_mode ENUM('open', 'day') NOT NULL DEFAULT 'open' AFTER stocks_loss_limit;
