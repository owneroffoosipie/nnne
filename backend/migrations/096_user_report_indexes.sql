-- Composite indexes for date-ranged user reports and chunked activity loading.

CREATE INDEX idx_transaction_log_user_created_id
  ON transaction_log (user_id, created_at, id);

CREATE INDEX idx_deposit_requests_user_created_id
  ON deposit_requests (user_id, created_at, id);

CREATE INDEX idx_withdrawal_requests_user_created_id
  ON withdrawal_requests (user_id, created_at, id);

CREATE INDEX idx_option_gtt_user_updated_id
  ON option_gtt_orders (user_id, updated_at, id);
