/**
 * Import users + open stock/option positions from oldapp.sql into auratrade1.
 * Matches existing users by email_or_phone / email / phone; inserts missing users.
 * Remaps position user_ids to the new DB ids.
 */
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DUMP = path.join(ROOT, 'oldapp.sql');
const require = createRequire(path.join(ROOT, 'backend', 'package.json'));
const mysql = require('mysql2/promise');

function parseEnv() {
  const env = fs.readFileSync(path.join(ROOT, '.env'), 'utf8');
  const out = {};
  for (const line of env.split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

/** Parse MySQL VALUES tuples into arrays of JS values */
function parseValueTuples(body) {
  const rows = [];
  let i = 0;
  const s = body.trim();
  while (i < s.length) {
    while (i < s.length && /[\s,]/.test(s[i])) i++;
    if (i >= s.length) break;
    if (s[i] !== '(') throw new Error(`Expected '(' at ${i}: ${s.slice(i, i + 40)}`);
    i++;
    const row = [];
    while (i < s.length) {
      while (i < s.length && /\s/.test(s[i])) i++;
      if (s[i] === ')') {
        i++;
        break;
      }
      if (s[i] === ',') {
        i++;
        continue;
      }
      if (s.startsWith('NULL', i) && (i + 4 >= s.length || /[\s,)]/.test(s[i + 4]))) {
        row.push(null);
        i += 4;
        continue;
      }
      if (s[i] === "'" || s[i] === '"') {
        const q = s[i++];
        let val = '';
        while (i < s.length) {
          if (s[i] === '\\') {
            val += s[i + 1];
            i += 2;
            continue;
          }
          if (s[i] === q) {
            // MySQL escaped quote as ''
            if (s[i + 1] === q) {
              val += q;
              i += 2;
              continue;
            }
            i++;
            break;
          }
          val += s[i++];
        }
        row.push(val);
        continue;
      }
      // number
      let num = '';
      while (i < s.length && /[0-9.eE+-]/.test(s[i])) num += s[i++];
      row.push(num.includes('.') ? Number(num) : Number(num));
    }
    rows.push(row);
  }
  return rows;
}

function extractInsert(sql, table) {
  const marker = `INSERT INTO \`${table}\``;
  const start = sql.indexOf(marker);
  if (start < 0) return null;
  const colsMatch = sql.slice(start).match(/^INSERT INTO `[^`]+` \(([^)]+)\) VALUES\s*/);
  if (!colsMatch) throw new Error(`Bad INSERT header for ${table}`);
  const cols = colsMatch[1].split(',').map((c) => c.trim().replace(/`/g, ''));
  const valuesStart = start + colsMatch[0].length;
  // find terminating ); at end of statement (next ;\n after last tuple)
  let end = valuesStart;
  let depth = 0;
  let inStr = null;
  for (let i = valuesStart; i < sql.length; i++) {
    const ch = sql[i];
    if (inStr) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === inStr) {
        if (sql[i + 1] === inStr) {
          i++;
          continue;
        }
        inStr = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      inStr = ch;
      continue;
    }
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0 && sql[i + 1] === ';') {
        end = i + 1;
        break;
      }
    }
  }
  const body = sql.slice(valuesStart, end);
  return { cols, rows: parseValueTuples(body) };
}

function rowObj(cols, row) {
  const o = {};
  cols.forEach((c, i) => {
    o[c] = row[i];
  });
  return o;
}

const USER_COPY_COLS = [
  'name',
  'email',
  'phone',
  'email_or_phone',
  'password_hash',
  'role',
  'status',
  'kyc_status',
  'main_wallet_balance',
  'options_balance',
  'options_loss_limit',
  'loss_limit_percent',
  'policy_profit_exit_hold_minutes',
  'policy_profit_sl_tp_hold_minutes',
  'options_loss_limit_percent',
  'stocks_balance',
  'stocks_loss_limit',
  'stocks_loss_limit_percent',
  'portfolio_pnl_mode',
  'preferred_currency_id',
  'created_at',
  'subscription_active',
  'subscription_started_at',
  'subscription_expires_at',
  'subscription_order_id',
  'enable_fds',
  'enable_stocks',
  'enable_options',
  'enable_mcx',
  'enable_futures',
];

async function main() {
  const env = parseEnv();
  const sql = fs.readFileSync(DUMP, 'utf8');
  const usersIns = extractInsert(sql, 'users');
  const stockIns = extractInsert(sql, 'stock_positions');
  const optionIns = extractInsert(sql, 'option_positions');
  if (!usersIns) throw new Error('users INSERT not found');
  console.log(`Parsed users=${usersIns.rows.length}, stock_positions=${stockIns?.rows.length || 0}, option_positions=${optionIns?.rows.length || 0}`);

  const pool = await mysql.createPool({
    host: env.MYSQL_HOST || '127.0.0.1',
    port: Number(env.MYSQL_PORT || 3306),
    user: env.MYSQL_USER,
    password: env.MYSQL_PASSWORD,
    database: env.MYSQL_DATABASE,
    multipleStatements: false,
  });

  const idMap = new Map(); // oldUserId -> newUserId
  let updated = 0;
  let inserted = 0;
  let skipped = 0;

  // Load existing users for matching
  const [existing] = await pool.query(
    'SELECT id, email, phone, email_or_phone, role FROM users'
  );
  const byEmailOrPhone = new Map();
  const byEmail = new Map();
  const byPhone = new Map();
  for (const u of existing) {
    if (u.email_or_phone) byEmailOrPhone.set(String(u.email_or_phone).toLowerCase(), u);
    if (u.email) byEmail.set(String(u.email).toLowerCase(), u);
    if (u.phone) byPhone.set(String(u.phone), u);
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    for (const raw of usersIns.rows) {
      const old = rowObj(usersIns.cols, raw);
      const oldId = Number(old.id);
      const eop = old.email_or_phone ? String(old.email_or_phone).toLowerCase() : null;
      const email = old.email ? String(old.email).toLowerCase() : null;
      const phone = old.phone ? String(old.phone) : null;

      let match =
        (eop && byEmailOrPhone.get(eop)) ||
        (email && byEmail.get(email)) ||
        (phone && byPhone.get(phone)) ||
        null;

      // Don't demote super_admin / sales / rm / distributor roles already in new DB
      const protectedRoles = new Set(['super_admin', 'sales', 'rm', 'distributor']);

      // Normalize old role — new schema allows more roles; keep user/admin only from dump
      let role = old.role === 'admin' ? 'admin' : 'user';
      if (match && protectedRoles.has(match.role)) {
        role = match.role;
      }

      const payload = {};
      for (const c of USER_COPY_COLS) {
        if (old[c] !== undefined) payload[c] = old[c];
      }
      payload.role = role;
      // Ensure unique fields don't collide with other accounts when updating
      if (!payload.email) payload.email = null;
      if (!payload.phone) payload.phone = null;

      if (match) {
        // Update existing with old details (wallet, password, name, etc.)
        const sets = [];
        const vals = [];
        for (const [k, v] of Object.entries(payload)) {
          if (k === 'email_or_phone') continue; // keep login key stable
          // Skip email/phone if they would collide with a different user
          if (k === 'email' || k === 'phone') {
            const conflictKey = k === 'email' ? byEmail : byPhone;
            const conflictVal = k === 'email' ? email : phone;
            if (conflictVal) {
              const other = conflictKey.get(conflictVal);
              if (other && other.id !== match.id) continue;
            }
          }
          sets.push(`\`${k}\` = ?`);
          vals.push(v);
        }
        vals.push(match.id);
        await conn.query(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, vals);
        idMap.set(oldId, match.id);
        updated++;
      } else {
        // Insert new — may need to free unique email/phone if occupied by different identity (shouldn't happen without match)
        // If email_or_phone collides somehow, skip
        if (eop && byEmailOrPhone.has(eop)) {
          console.warn(`Skip user old#${oldId} — email_or_phone collision without match`);
          skipped++;
          continue;
        }
        // Clear phone/email if unique conflict with someone else we didn't match
        if (email && byEmail.has(email)) payload.email = null;
        if (phone && byPhone.has(phone)) payload.phone = null;

        const cols = Object.keys(payload);
        const placeholders = cols.map(() => '?').join(',');
        const [res] = await conn.query(
          `INSERT INTO users (${cols.map((c) => `\`${c}\``).join(',')}) VALUES (${placeholders})`,
          cols.map((c) => payload[c])
        );
        const newId = res.insertId;
        idMap.set(oldId, newId);
        // refresh maps
        const nu = { id: newId, email: payload.email, phone: payload.phone, email_or_phone: payload.email_or_phone, role };
        if (payload.email_or_phone) byEmailOrPhone.set(String(payload.email_or_phone).toLowerCase(), nu);
        if (payload.email) byEmail.set(String(payload.email).toLowerCase(), nu);
        if (payload.phone) byPhone.set(String(payload.phone), nu);
        inserted++;
      }
    }

    // Instruments present?
    const [instRows] = await conn.query('SELECT id FROM instruments');
    const instIds = new Set(instRows.map((r) => r.id));

    let stockOk = 0;
    let stockSkip = 0;
    if (stockIns) {
      for (const raw of stockIns.rows) {
        const p = rowObj(stockIns.cols, raw);
        if (p.status !== 'open') continue;
        const newUid = idMap.get(Number(p.user_id));
        if (!newUid) {
          console.warn(`stock pos old#${p.id}: no user map for old user ${p.user_id}`);
          stockSkip++;
          continue;
        }
        if (!instIds.has(Number(p.instrument_id))) {
          console.warn(`stock pos old#${p.id}: missing instrument ${p.instrument_id}`);
          stockSkip++;
          continue;
        }
        await conn.query(
          `INSERT INTO stock_positions
            (user_id, instrument_id, quantity, avg_price, side, margin_used, product_type, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)
           ON DUPLICATE KEY UPDATE
             quantity = VALUES(quantity),
             avg_price = VALUES(avg_price),
             side = VALUES(side),
             margin_used = VALUES(margin_used),
             product_type = VALUES(product_type),
             status = 'open',
             updated_at = VALUES(updated_at)`,
          [
            newUid,
            p.instrument_id,
            p.quantity,
            p.avg_price,
            p.side,
            p.margin_used,
            p.product_type,
            p.created_at,
            p.updated_at,
          ]
        );
        stockOk++;
      }
    }

    let optOk = 0;
    let optSkip = 0;
    if (optionIns) {
      for (const raw of optionIns.rows) {
        const p = rowObj(optionIns.cols, raw);
        if (p.status !== 'open') continue;
        const newUid = idMap.get(Number(p.user_id));
        if (!newUid) {
          console.warn(`option pos old#${p.id}: no user map for old user ${p.user_id}`);
          optSkip++;
          continue;
        }
        // Avoid dupes: same user + token + open
        const [dup] = await conn.query(
          `SELECT id FROM option_positions
           WHERE user_id = ? AND instrument_token = ? AND status = 'open' LIMIT 1`,
          [newUid, String(p.instrument_token)]
        );
        if (dup.length) {
          await conn.query(
            `UPDATE option_positions SET
              display_name=?, option_instrument_id=?, strike_id=?, strike_price=?,
              option_type=?, side=?, lots=?, lot_size=?, avg_price=?, margin_used=?,
              product_type=?, brokerage=?, updated_at=?
             WHERE id=?`,
            [
              p.display_name,
              p.option_instrument_id,
              p.strike_id,
              p.strike_price,
              p.option_type,
              p.side,
              p.lots,
              p.lot_size,
              p.avg_price,
              p.margin_used,
              p.product_type,
              p.brokerage,
              p.updated_at,
              dup[0].id,
            ]
          );
        } else {
          await conn.query(
            `INSERT INTO option_positions
              (user_id, instrument_token, display_name, option_instrument_id, strike_id, strike_price,
               option_type, side, lots, lot_size, avg_price, margin_used, product_type, brokerage,
               status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`,
            [
              newUid,
              String(p.instrument_token),
              p.display_name,
              p.option_instrument_id,
              p.strike_id,
              p.strike_price,
              p.option_type,
              p.side,
              p.lots,
              p.lot_size,
              p.avg_price,
              p.margin_used,
              p.product_type,
              p.brokerage,
              p.created_at,
              p.updated_at,
            ]
          );
        }
        optOk++;
      }
    }

    await conn.commit();
    console.log(
      JSON.stringify(
        {
          users_updated: updated,
          users_inserted: inserted,
          users_skipped: skipped,
          id_map_size: idMap.size,
          open_stock_imported: stockOk,
          open_stock_skipped: stockSkip,
          open_option_imported: optOk,
          open_option_skipped: optSkip,
        },
        null,
        2
      )
    );
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
