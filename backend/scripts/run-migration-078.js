/**
 * Migration 078: move distributors into users with role='distributor'.
 * Remaps distributor_earnings + chat participant ids via id map.
 */
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import fs from 'fs';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const pool = mysql.createPool({
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD || '',
  database: process.env.MYSQL_DATABASE || 'noption',
  multipleStatements: true,
});

async function columnExists(conn, table, column) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS c FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return Number(rows?.[0]?.c) > 0;
}

async function tableExists(conn, table) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS c FROM INFORMATION_SCHEMA.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [table]
  );
  return Number(rows?.[0]?.c) > 0;
}

async function ensureSchema(conn) {
  const sqlPath = path.resolve(__dirname, '../migrations/078_unify_distributors_as_users.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  for (const stmt of sql.split(';').map((s) => s.trim()).filter(Boolean)) {
    try {
      await conn.query(stmt);
    } catch (err) {
      if (err.code === 'ER_DUP_FIELDNAME' || err.message?.includes('Duplicate column')) continue;
      if (err.code === 'ER_DUP_KEYNAME' || err.message?.includes('Duplicate key')) continue;
      // ENUM modify may fail if already applied — ignore "same definition"
      if (err.code === 'ER_DUP_FIELDNAME') continue;
      throw err;
    }
  }
}

async function pickOwnReferCode(conn, preferred, excludeUserId = null) {
  let code = String(preferred || '').trim().toUpperCase().slice(0, 16);
  if (code.length < 3) code = `D${Date.now().toString(36).toUpperCase()}`.slice(0, 16);
  for (let i = 0; i < 40; i++) {
    const tryCode = i === 0 ? code : `${code.slice(0, 12)}${i}`.toUpperCase().slice(0, 16);
    const [rows] = await conn.query(
      'SELECT id FROM users WHERE own_refer_code = ? LIMIT 1',
      [tryCode]
    );
    if (!rows?.length) return tryCode;
    if (excludeUserId && Number(rows[0].id) === Number(excludeUserId)) return tryCode;
  }
  return `D${Date.now()}${Math.floor(Math.random() * 99)}`.slice(0, 16);
}

async function migrateDistributors(conn) {
  if (!(await tableExists(conn, 'distributors'))) {
    console.log('Migration 078: distributors table absent — skip row migrate.');
    return new Map();
  }
  if (!(await columnExists(conn, 'users', 'distributor_wallet_balance'))) {
    throw new Error('users.distributor_wallet_balance missing after schema step');
  }

  const [dists] = await conn.query('SELECT * FROM distributors ORDER BY id ASC');
  const idMap = new Map(); // old distributor id -> new user id

  for (const d of dists || []) {
    const email = String(d.email || '').trim().toLowerCase();
    if (!email) continue;
    const status = d.status === 'active' ? 'approved' : 'rejected';
    const phone = d.phone ? String(d.phone).replace(/\D/g, '').slice(0, 20) : null;
    const preferredCode = String(d.code || '').trim().toUpperCase();

    const [existing] = await conn.query('SELECT id, own_refer_code AS ownReferCode, role FROM users WHERE email = ? LIMIT 1', [email]);
    if (existing?.length) {
      const u = existing[0];
      const ownCode = await pickOwnReferCode(conn, preferredCode || u.ownReferCode, u.id);
      await conn.query(
        `UPDATE users SET
           role = 'distributor',
           status = ?,
           name = COALESCE(NULLIF(?, ''), name),
           phone = COALESCE(?, phone),
           password_hash = ?,
           own_refer_code = ?,
           distributor_wallet_balance = ?,
           brokerage_mode = ?,
           brokerage_value = ?,
           deposit_commission_percent = ?,
           deposit_commission_cap = ?,
           updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [
          status,
          d.name || '',
          phone,
          d.password_hash,
          ownCode,
          Number(d.wallet_balance) || 0,
          d.brokerage_mode || 'none',
          Number(d.brokerage_value) || 0,
          Number(d.deposit_commission_percent) || 0,
          Number(d.deposit_commission_cap) || 0,
          u.id,
        ]
      );
      // Remap users that used the old distributor code string
      if (preferredCode) {
        await conn.query(
          `UPDATE users SET distributor_code = ?, distributor_user_id = ? WHERE distributor_code = ?`,
          [ownCode, u.id, preferredCode]
        );
      }
      idMap.set(Number(d.id), Number(u.id));
      console.log(`Migration 078: promoted user #${u.id} (${email}) → distributor code ${ownCode}`);
    } else {
      const ownCode = await pickOwnReferCode(conn, preferredCode);
      const [ins] = await conn.query(
        `INSERT INTO users
          (name, email, phone, email_or_phone, password_hash, role, status, own_refer_code,
           distributor_wallet_balance, brokerage_mode, brokerage_value,
           deposit_commission_percent, deposit_commission_cap)
         VALUES (?, ?, ?, ?, ?, 'distributor', ?, ?, ?, ?, ?, ?, ?)`,
        [
          d.name || email,
          email,
          phone,
          email,
          d.password_hash,
          status,
          ownCode,
          Number(d.wallet_balance) || 0,
          d.brokerage_mode || 'none',
          Number(d.brokerage_value) || 0,
          Number(d.deposit_commission_percent) || 0,
          Number(d.deposit_commission_cap) || 0,
        ]
      );
      const newId = ins.insertId;
      if (preferredCode && preferredCode !== ownCode) {
        await conn.query(
          `UPDATE users SET distributor_code = ?, distributor_user_id = ? WHERE distributor_code = ?`,
          [ownCode, newId, preferredCode]
        );
      } else if (preferredCode) {
        await conn.query(
          `UPDATE users SET distributor_user_id = ? WHERE distributor_code = ?`,
          [newId, ownCode]
        );
      }
      idMap.set(Number(d.id), Number(newId));
      console.log(`Migration 078: created user #${newId} (${email}) distributor code ${ownCode}`);
    }
  }

  // Remap earnings distributor_id
  if (await tableExists(conn, 'distributor_earnings') && idMap.size) {
    for (const [oldId, newId] of idMap) {
      if (oldId === newId) continue;
      await conn.query('UPDATE distributor_earnings SET distributor_id = ? WHERE distributor_id = ?', [newId, oldId]);
    }
    console.log('Migration 078: remapped distributor_earnings.distributor_id → user ids');
  }

  // Remap chat participant_id for distributors
  for (const table of ['chat_threads', 'chat_image_daily_usage', 'chat_image_limit_overrides']) {
    if (!(await tableExists(conn, table))) continue;
    for (const [oldId, newId] of idMap) {
      if (oldId === newId) continue;
      try {
        await conn.query(
          `UPDATE ${table} SET participant_id = ? WHERE participant_type = 'distributor' AND participant_id = ?`,
          [newId, oldId]
        );
      } catch (err) {
        console.warn(`Migration 078: chat remap ${table} ${oldId}→${newId}:`, err.message);
      }
    }
  }
  if (await tableExists(conn, 'chat_messages') && idMap.size) {
    for (const [oldId, newId] of idMap) {
      if (oldId === newId) continue;
      await conn.query(
        `UPDATE chat_messages SET sender_id = ? WHERE sender_role = 'distributor' AND sender_id = ?`,
        [newId, oldId]
      );
    }
  }

  // Fill distributor_user_id / referred_by_user_id from code columns
  await conn.query(`
    UPDATE users u
    JOIN users d ON d.own_refer_code = u.distributor_code AND d.role = 'distributor'
    SET u.distributor_user_id = d.id
    WHERE u.distributor_code IS NOT NULL AND u.distributor_code != ''
      AND (u.distributor_user_id IS NULL OR u.distributor_user_id = 0)
  `);
  await conn.query(`
    UPDATE users u
    JOIN users r ON r.own_refer_code = u.referred_by_code
    SET u.referred_by_user_id = r.id
    WHERE u.referred_by_code IS NOT NULL AND u.referred_by_code != ''
      AND (u.referred_by_user_id IS NULL OR u.referred_by_user_id = 0)
  `);

  // Archive legacy table (keep data, stop using)
  try {
    await conn.query('RENAME TABLE distributors TO distributors_legacy_078');
    console.log('Migration 078: renamed distributors → distributors_legacy_078');
  } catch (err) {
    if (err.code !== 'ER_TABLE_EXISTS_ERROR' && !err.message?.includes('already exists')) {
      console.warn('Migration 078: could not rename distributors table:', err.message);
    }
  }

  return idMap;
}

try {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await ensureSchema(conn);
    await migrateDistributors(conn);
    await conn.commit();
    console.log('Migration 078 completed: distributors unified into users.role=distributor.');
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
} catch (err) {
  console.error('Migration 078 failed:', err.message);
  process.exit(1);
} finally {
  await pool.end();
}
