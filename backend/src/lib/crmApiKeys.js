/**
 * CRM API key generation, hashing, and validation.
 */
import crypto from 'crypto';
import { query } from '../db/index.js';

export const CRM_SCOPES = [
  { key: 'users:read', label: 'Users — list & profile' },
  { key: 'deposits:read', label: 'Deposit requests' },
  { key: 'withdrawals:read', label: 'Withdrawal requests' },
  { key: 'kyc:read', label: 'KYC requests' },
  { key: 'trades:read', label: 'Trade history' },
];

export const CRM_SCOPE_KEYS = CRM_SCOPES.map((s) => s.key);

export function hashApiKey(rawKey) {
  return crypto.createHash('sha256').update(String(rawKey)).digest('hex');
}

export function generateApiKey() {
  const secret = crypto.randomBytes(24).toString('base64url');
  const rawKey = `tbk_live_${secret}`;
  const prefix = rawKey.slice(0, 16);
  return { rawKey, prefix, hash: hashApiKey(rawKey) };
}

export function parseScopes(scopes) {
  if (!Array.isArray(scopes)) return CRM_SCOPE_KEYS.slice();
  return scopes.filter((s) => CRM_SCOPE_KEYS.includes(s));
}

export function hasScope(apiKeyRecord, scope) {
  if (!apiKeyRecord?.scopes) return false;
  let scopes = apiKeyRecord.scopes;
  if (typeof scopes === 'string') {
    try {
      scopes = JSON.parse(scopes);
    } catch {
      return false;
    }
  }
  return Array.isArray(scopes) && scopes.includes(scope);
}

export async function validateApiKey(rawKey) {
  const trimmed = String(rawKey || '').trim();
  if (!trimmed.startsWith('tbk_live_') || trimmed.length < 20) return null;

  const hash = hashApiKey(trimmed);
  const rows = await query(
    `SELECT id, name, key_prefix AS keyPrefix, scopes, is_active AS isActive
     FROM crm_api_keys
     WHERE key_hash = ? AND is_active = 1 AND revoked_at IS NULL
     LIMIT 1`,
    [hash]
  ).catch(() => []);

  if (!rows?.length) return null;

  const record = rows[0];
  let scopes = record.scopes;
  if (typeof scopes === 'string') {
    try {
      scopes = JSON.parse(scopes);
    } catch {
      scopes = [];
    }
  }
  record.scopes = scopes;

  await query(
    'UPDATE crm_api_keys SET last_used_at = UTC_TIMESTAMP() WHERE id = ?',
    [record.id]
  ).catch(() => {});

  return record;
}

export async function listApiKeys() {
  const rows = await query(
    `SELECT id, name, key_prefix AS keyPrefix, scopes, is_active AS isActive,
            last_used_at AS lastUsedAt, created_at AS createdAt, revoked_at AS revokedAt
     FROM crm_api_keys
     ORDER BY created_at DESC`
  ).catch(() => []);
  return (rows || []).map((row) => {
    let scopes = row.scopes;
    if (typeof scopes === 'string') {
      try {
        scopes = JSON.parse(scopes);
      } catch {
        scopes = [];
      }
    }
    return { ...row, scopes, isActive: !!Number(row.isActive) };
  });
}

export async function createApiKey({ name, scopes, createdBy }) {
  const label = String(name || '').trim().slice(0, 120);
  if (!label) throw new Error('Key name is required');

  const allowedScopes = parseScopes(scopes);
  const { rawKey, prefix, hash } = generateApiKey();

  const result = await query(
    `INSERT INTO crm_api_keys (name, key_prefix, key_hash, scopes, created_by)
     VALUES (?, ?, ?, ?, ?)`,
    [label, prefix, hash, JSON.stringify(allowedScopes), createdBy || null]
  );

  return {
    id: result?.insertId,
    name: label,
    keyPrefix: prefix,
    rawKey,
    scopes: allowedScopes,
  };
}

export async function revokeApiKey(id) {
  await query(
    `UPDATE crm_api_keys SET is_active = 0, revoked_at = UTC_TIMESTAMP() WHERE id = ? AND revoked_at IS NULL`,
    [id]
  );
}
