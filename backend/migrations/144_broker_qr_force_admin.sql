-- Per-distributor Admin override: force referred users onto Admin default payment QR
-- even if the broker still has upload permission and an uploaded QR on file.
ALTER TABLE users
  ADD COLUMN broker_qr_force_admin TINYINT(1) NOT NULL DEFAULT 0
  AFTER broker_qr_permission_enabled;
