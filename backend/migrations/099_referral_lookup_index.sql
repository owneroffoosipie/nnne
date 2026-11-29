-- Speed up admin referral-count and referred-user lookups.

CREATE INDEX idx_users_referred_by_code
  ON users (referred_by_code);
