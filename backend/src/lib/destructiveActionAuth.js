import bcrypt from 'bcryptjs';
import { query } from '../db/index.js';

const SALT_ROUNDS = 12;
const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60 * 1000;
const failures = new Map();

function failureState(actorId) {
  const key = String(actorId || 'unknown');
  const now = Date.now();
  const current = failures.get(key);
  if (!current || now - current.startedAt >= WINDOW_MS) {
    const next = { count: 0, startedAt: now };
    failures.set(key, next);
    return { key, state: next };
  }
  return { key, state: current };
}

export async function getDestructivePasswordStatus() {
  const rows = await query(
    'SELECT updated_at AS updatedAt FROM destructive_action_credentials WHERE id = 1 LIMIT 1'
  );
  return {
    configured: !!rows[0],
    updatedAt: rows[0]?.updatedAt || null,
  };
}

export async function setDestructivePassword(password, actorId) {
  const hash = await bcrypt.hash(password, SALT_ROUNDS);
  await query(
    `INSERT INTO destructive_action_credentials (id, password_hash, updated_by)
     VALUES (1, ?, ?)
     ON DUPLICATE KEY UPDATE
       password_hash = VALUES(password_hash),
       updated_by = VALUES(updated_by),
       updated_at = CURRENT_TIMESTAMP`,
    [hash, actorId]
  );
  failures.delete(String(actorId));
}

export async function verifyDestructivePassword(password, actorId) {
  const { key, state } = failureState(actorId);
  if (state.count >= MAX_FAILURES) {
    const error = new Error('Too many incorrect attempts. Try again in 15 minutes.');
    error.status = 429;
    throw error;
  }

  const rows = await query(
    'SELECT password_hash AS passwordHash FROM destructive_action_credentials WHERE id = 1 LIMIT 1'
  );
  if (!rows[0]) {
    const error = new Error('Set the destructive-action password in Settings first');
    error.status = 409;
    throw error;
  }

  const valid = typeof password === 'string'
    && password.length > 0
    && await bcrypt.compare(password, rows[0].passwordHash);
  if (!valid) {
    state.count += 1;
    failures.set(key, state);
    const error = new Error('Destructive-action password is incorrect');
    error.status = 401;
    throw error;
  }

  failures.delete(key);
  return true;
}
