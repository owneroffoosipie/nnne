-- Broker / distributor payment QR management
ALTER TABLE users
  ADD COLUMN broker_qr_permission_enabled TINYINT(1) NOT NULL DEFAULT 0 AFTER deposit_commission_cap,
  ADD COLUMN broker_qr_enabled TINYINT(1) NOT NULL DEFAULT 0 AFTER broker_qr_permission_enabled,
  ADD COLUMN broker_upi_id VARCHAR(120) NULL AFTER broker_qr_enabled,
  ADD COLUMN broker_qr_url VARCHAR(255) NULL AFTER broker_upi_id,
  ADD COLUMN broker_qr_label VARCHAR(120) NULL AFTER broker_qr_url;

-- admin_only = always use Admin payment methods; broker_preferred = authorized broker QR when linked
INSERT INTO app_settings (`key`, `value`) VALUES
  ('broker_qr_resolution_mode', 'broker_preferred')
ON DUPLICATE KEY UPDATE `value` = `value`;
