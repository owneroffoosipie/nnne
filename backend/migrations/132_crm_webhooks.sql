-- CRM webhook endpoints & delivery log (Zoho, Zapier, custom CRM push)
CREATE TABLE IF NOT EXISTS crm_webhook_endpoints (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  url VARCHAR(2048) NOT NULL,
  secret VARCHAR(64) NOT NULL COMMENT 'HMAC-SHA256 signing secret',
  events JSON NOT NULL COMMENT 'Subscribed events, e.g. ["user.registered","deposit.created"]',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_by INT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_crm_webhook_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS crm_webhook_deliveries (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  endpoint_id INT UNSIGNED NOT NULL,
  event_type VARCHAR(64) NOT NULL,
  payload JSON NOT NULL,
  status ENUM('pending', 'success', 'failed') NOT NULL DEFAULT 'pending',
  http_status INT DEFAULT NULL,
  response_body TEXT DEFAULT NULL,
  error_message VARCHAR(512) DEFAULT NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  delivered_at DATETIME DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_crm_delivery_endpoint (endpoint_id),
  KEY idx_crm_delivery_status (status, created_at),
  CONSTRAINT fk_crm_delivery_endpoint
    FOREIGN KEY (endpoint_id) REFERENCES crm_webhook_endpoints (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
