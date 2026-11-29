/**
 * Import option instruments / expires / strikes from oldapp.sql keeping IDs,
 * then re-open open FUT/option positions so they match those contracts.
 */
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const require = createRequire(path.join(ROOT, 'backend', 'package.json'));
const mysql = require('mysql2/promise');
const DUMP = path.join(ROOT, 'oldapp.sql');

function parseEnv() {
  const env = {};
  for (const line of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) env[m[1]] = m[2];
  }
  return env;
}

function parseValueTuples(body) {
  const rows = [];
  let i = 0;
  const s = body.trim();
  while (i < s.length) {
    while (i < s.length && /[\s,]/.test(s[i])) i++;
    if (i >= s.length) break;
    if (s[i] !== '(') throw new Error(`Expected '(' at ${i}: ${s.slice(i, i + 60)}`);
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
      let num = '';
      while (i < s.length && /[0-9.eE+-]/.test(s[i])) num += s[i++];
      row.push(num.includes('.') ? Number(num) : Number(num));
    }
    rows.push(row);
  }
  return rows;
}

function extractInsert(sqlText, table) {
  const marker = `INSERT INTO \`${table}\``;
  const start = sqlText.indexOf(marker);
  if (start < 0) return null;
  const colsMatch = sqlText.slice(start).match(/^INSERT INTO `[^`]+` \(([^)]+)\) VALUES\s*/);
  if (!colsMatch) throw new Error(`Bad INSERT for ${table}`);
  const cols = colsMatch[1].split(',').map((c) => c.trim().replace(/`/g, ''));
  const valuesStart = start + colsMatch[0].length;
  let depth = 0;
  let inStr = null;
  let end = valuesStart;
  for (let i = valuesStart; i < sqlText.length; i++) {
    const ch = sqlText[i];
    if (inStr) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === inStr) {
        if (sqlText[i + 1] === inStr) {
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
      if (depth === 0 && sqlText[i + 1] === ';') {
        end = i + 1;
        break;
      }
    }
  }
  return { cols, rows: parseValueTuples(sqlText.slice(valuesStart, end)) };
}

function rowObj(cols, row) {
  const o = {};
  cols.forEach((c, i) => {
    o[c] = row[i];
  });
  return o;
}

async function main() {
  const env = parseEnv();
  const sql = fs.readFileSync(DUMP, 'utf8');
  const instruments = extractInsert(sql, 'option_instruments');
  const expires = extractInsert(sql, 'option_instrument_expires');
  const strikes = extractInsert(sql, 'option_instrument_strikes');
  const positions = extractInsert(sql, 'option_positions');
  const oldUsers = extractInsert(sql, 'users');

  console.log('Parsed from dump:', {
    instruments: instruments.rows.length,
    expires: expires.rows.length,
    strikes: strikes.rows.length,
    openPositions: positions.rows.filter((r) => rowObj(positions.cols, r).status === 'open').length,
  });

  const pool = await mysql.createPool({
    host: env.MYSQL_HOST || '127.0.0.1',
    user: env.MYSQL_USER,
    password: env.MYSQL_PASSWORD,
    database: env.MYSQL_DATABASE,
  });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('SET FOREIGN_KEY_CHECKS=0');

    let instOk = 0;
    for (const raw of instruments.rows) {
      const r = rowObj(instruments.cols, raw);
      await conn.query(
        `INSERT INTO option_instruments
          (id, name, kite_search_name, logo_url, lot_size, is_mcx, instrument_token,
           step_range, sell_margin_atm, increase_per_step, is_active, created_at, updated_at,
           exchange, is_future)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
         ON DUPLICATE KEY UPDATE
           name=VALUES(name), kite_search_name=VALUES(kite_search_name), logo_url=VALUES(logo_url),
           lot_size=VALUES(lot_size), is_mcx=VALUES(is_mcx), instrument_token=VALUES(instrument_token),
           step_range=VALUES(step_range), sell_margin_atm=VALUES(sell_margin_atm),
           increase_per_step=VALUES(increase_per_step), is_active=VALUES(is_active),
           exchange=VALUES(exchange), is_future=VALUES(is_future), updated_at=VALUES(updated_at)`,
        [
          r.id,
          r.name,
          r.kite_search_name,
          r.logo_url,
          r.lot_size,
          r.is_mcx,
          r.instrument_token,
          r.step_range,
          r.sell_margin_atm,
          r.increase_per_step,
          r.is_active,
          r.created_at,
          r.updated_at,
          r.exchange || 'NFO',
          r.is_future || 0,
        ]
      );
      instOk++;
    }

    for (const raw of expires.rows) {
      const r = rowObj(expires.cols, raw);
      await conn.query(
        `DELETE FROM option_instrument_expires
         WHERE option_instrument_id = ? AND expiry_date = ? AND id <> ?`,
        [r.option_instrument_id, r.expiry_date, r.id]
      );
    }

    let expOk = 0;
    for (const raw of expires.rows) {
      const r = rowObj(expires.cols, raw);
      await conn.query(
        `INSERT INTO option_instrument_expires
          (id, option_instrument_id, expiry_date, created_at, future_token)
         VALUES (?,?,?,?,?)
         ON DUPLICATE KEY UPDATE
           option_instrument_id=VALUES(option_instrument_id),
           expiry_date=VALUES(expiry_date),
           future_token=VALUES(future_token)`,
        [r.id, r.option_instrument_id, r.expiry_date, r.created_at, r.future_token]
      );
      expOk++;
    }

    for (const raw of strikes.rows) {
      const r = rowObj(strikes.cols, raw);
      await conn.query(
        `DELETE FROM option_instrument_strikes
         WHERE option_instrument_expire_id = ? AND strike_price = ? AND id <> ?`,
        [r.option_instrument_expire_id, r.strike_price, r.id]
      );
    }

    let strikeOk = 0;
    const batchSize = 200;
    for (let i = 0; i < strikes.rows.length; i += batchSize) {
      const chunk = strikes.rows.slice(i, i + batchSize);
      const placeholders = chunk.map(() => '(?,?,?,?,?,?)').join(',');
      const vals = [];
      for (const raw of chunk) {
        const r = rowObj(strikes.cols, raw);
        vals.push(
          r.id,
          r.option_instrument_expire_id,
          r.strike_price,
          r.ce_token,
          r.pe_token,
          r.created_at
        );
      }
      await conn.query(
        `INSERT INTO option_instrument_strikes
          (id, option_instrument_expire_id, strike_price, ce_token, pe_token, created_at)
         VALUES ${placeholders}
         ON DUPLICATE KEY UPDATE
           option_instrument_expire_id=VALUES(option_instrument_expire_id),
           strike_price=VALUES(strike_price),
           ce_token=VALUES(ce_token),
           pe_token=VALUES(pe_token)`,
        vals
      );
      strikeOk += chunk.length;
    }

    const [users] = await conn.query('SELECT id, email, email_or_phone FROM users');
    const byEmail = new Map();
    for (const u of users) {
      if (u.email) byEmail.set(String(u.email).toLowerCase(), u.id);
      if (u.email_or_phone) byEmail.set(String(u.email_or_phone).toLowerCase(), u.id);
    }
    const oldIdToEmail = new Map();
    for (const raw of oldUsers.rows) {
      const r = rowObj(oldUsers.cols, raw);
      oldIdToEmail.set(Number(r.id), String(r.email || r.email_or_phone || '').toLowerCase());
    }

    let posReopened = 0;
    let posInserted = 0;
    for (const raw of positions.rows) {
      const p = rowObj(positions.cols, raw);
      if (p.status !== 'open') continue;
      const email = oldIdToEmail.get(Number(p.user_id));
      const newUid = email ? byEmail.get(email) : null;
      if (!newUid) {
        console.warn('No user map for open pos', p.id, p.user_id, email);
        continue;
      }

      const [existing] = await conn.query(
        `SELECT id FROM option_positions
         WHERE user_id = ? AND instrument_token = ?
         ORDER BY (status='open') DESC, id ASC LIMIT 1`,
        [newUid, String(p.instrument_token)]
      );

      if (existing.length) {
        await conn.query(
          `UPDATE option_positions SET
             display_name=?, option_instrument_id=?, strike_id=?, strike_price=?,
             option_type=?, side=?, lots=?, lot_size=?, avg_price=?, margin_used=?,
             product_type=?, brokerage=?, status='open', updated_at=?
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
            existing[0].id,
          ]
        );
        posReopened++;
      } else {
        await conn.query(
          `INSERT INTO option_positions
            (user_id, instrument_token, display_name, option_instrument_id, strike_id, strike_price,
             option_type, side, lots, lot_size, avg_price, margin_used, product_type, brokerage,
             status, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'open',?,?)`,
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
        posInserted++;
      }
    }

    await conn.query('SET FOREIGN_KEY_CHECKS=1');
    await conn.commit();

    const [[c1]] = await conn.query('SELECT COUNT(*) c FROM option_instruments');
    const [[c2]] = await conn.query('SELECT COUNT(*) c FROM option_instrument_expires');
    const [[c3]] = await conn.query('SELECT COUNT(*) c FROM option_instrument_strikes');
    const [openPos] = await conn.query(
      `SELECT op.id, u.name, u.email, op.display_name, op.lots, op.option_instrument_id,
              e.id AS expireId, e.expiry_date, e.future_token
       FROM option_positions op
       JOIN users u ON u.id = op.user_id
       LEFT JOIN option_instrument_expires e
         ON e.option_instrument_id = op.option_instrument_id
        AND e.future_token = op.instrument_token
       WHERE op.status = 'open'`
    );
    const [openStocks] = await conn.query(
      `SELECT u.name, u.email, i.name AS instrument, sp.quantity
       FROM stock_positions sp
       JOIN users u ON u.id = sp.user_id
       JOIN instruments i ON i.id = sp.instrument_id
       WHERE sp.status = 'open' AND sp.quantity > 0`
    );

    console.log(
      JSON.stringify(
        {
          imported: { instruments: instOk, expires: expOk, strikes: strikeOk, posReopened, posInserted },
          dbCounts: { instruments: c1.c, expires: c2.c, strikes: c3.c },
          openOptions: openPos,
          openStocks,
        },
        null,
        2
      )
    );
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
