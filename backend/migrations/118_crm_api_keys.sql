-- CRM / external integration API keys (Zoho, HubSpot, Zapier, etc.)
CREATE TABLE IF NOT EXISTS crm_api_keys (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  key_prefix VARCHAR(16) NOT NULL COMMENT 'First chars of key for identification',
  key_hash CHAR(64) NOT NULL COMMENT 'SHA-256 hex of full API key',
  scopes JSON NOT NULL COMMENT 'Allowed scopes, e.g. ["users:read","deposits:read"]',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  last_used_at DATETIME DEFAULT NULL,
  created_by INT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at DATETIME DEFAULT NULL,
  UNIQUE KEY uq_crm_key_hash (key_hash),
  KEY idx_crm_keys_active (is_active),
  KEY idx_crm_keys_prefix (key_prefix)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
