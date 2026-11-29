import { query } from '../db/index.js';
import { isPaperMode } from './paperTrading.js';

/**
 * Resolve new user status:
 * - signup_requires_admin_approval = '1' → pending
 * - signup_requires_admin_approval = '0' → approved (instant login after signup)
 * - empty → paper mode approved, live pending (legacy)
 */
export async function resolveSignupUserStatus() {
  const rows = await query(
    "SELECT `value` FROM app_settings WHERE `key` = 'signup_requires_admin_approval' LIMIT 1"
  );
  const raw = rows?.[0]?.value;
  if (raw === '1') return 'pending';
  if (raw === '0') return 'approved';
  return (await isPaperMode()) ? 'approved' : 'pending';
}