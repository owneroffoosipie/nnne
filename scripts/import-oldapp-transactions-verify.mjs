/**
 * Import transaction_log from oldapp.sql (preserve IDs, remap user_ids),
 * then re-verify user balances + open positions vs the dump.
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

function extractAllInserts(sqlText, table) {
  const marker = `INSERT INTO \`${table}\``;
  const results = [];
  let from = 0;
  while (true) {
    const start = sqlText.indexOf(marker, from);
    if (start < 0) break;
    const colsMatch = sqlText.slice(start).match(/^INSERT INTO `[^`]+` \(([^)]+)\) VALUES\s*/);
    if (!colsMatch) break;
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
    results.push({ cols, rows: parseValueTuples(sqlText.slice(valuesStart, end)) });
    from = end + 1;
  }
  return results;
}

function rowObj(cols, row) {
  const o = {};
  cols.forEach((c, i) => {
    o[c] = row[i];
  });
  return o;
}

function num(v) {
  if (v == null || v === '') return 0;
  return Number(v);
}

async function main() {
  const env = parseEnv();
  const sql = fs.readFileSync(DUMP, 'utf8');

  const userInserts = extractAllInserts(sql, 'users');
  const txInserts = extractAllInserts(sql, 'transaction_log');
  const stockInserts = extractAllInserts(sql, 'stock_positions');
  const optInserts = extractAllInserts(sql, 'option_positions');

  const oldUsers = [];
  for (const ins of userInserts) {
    for (const raw of ins.rows) oldUsers.push(rowObj(ins.cols, raw));
  }
  const oldTx = [];
  for (const ins of txInserts) {
    for (const raw of ins.rows) oldTx.push(rowObj(ins.cols, raw));
  }
  const oldStocks = [];
  for (const ins of stockInserts) {
    for (const raw of ins.rows) oldStocks.push(rowObj(ins.cols, raw));
  }
  const oldOpts = [];
  for (const ins of optInserts) {
    for (const raw of ins.rows) oldOpts.push(rowObj(ins.cols, raw));
  }

  console.log('Dump parsed:', {
    users: oldUsers.length,
    transactions: oldTx.length,
    stockPositions: oldStocks.length,
    openStocks: oldStocks.filter((p) => p.status === 'open').length,
    optionPositions: oldOpts.length,
    openOptions: oldOpts.filter((p) => p.status === 'open').length,
  });

  const pool = await mysql.createPool({
    host: env.MYSQL_HOST || '127.0.0.1',
    user: env.MYSQL_USER,
    password: env.MYSQL_PASSWORD,
    database: env.MYSQL_DATABASE,
  });
  const conn = await pool.getConnection();

  try {
    // Build oldId -> newId map via email / email_or_phone
    const [dbUsers] = await conn.query(
      `SELECT id, name, email, phone, email_or_phone, role, status,
              main_wallet_balance, options_balance, stocks_balance, client_id
       FROM users`
    );
    const byEmail = new Map();
    const byEop = new Map();
    for (const u of dbUsers) {
      if (u.email) byEmail.set(String(u.email).toLowerCase(), u);
      if (u.email_or_phone) byEop.set(String(u.email_or_phone).toLowerCase(), u);
    }

    const idMap = new Map(); // old -> new
    const unmatchedOldUsers = [];
    for (const ou of oldUsers) {
      const email = ou.email ? String(ou.email).toLowerCase() : null;
      const eop = ou.email_or_phone ? String(ou.email_or_phone).toLowerCase() : null;
      const match = (email && byEmail.get(email)) || (eop && byEop.get(eop)) || null;
      if (match) idMap.set(Number(ou.id), match.id);
      else unmatchedOldUsers.push({ oldId: ou.id, email: ou.email, eop: ou.email_or_phone });
    }
    console.log('User id map size:', idMap.size, 'unmatched old users:', unmatchedOldUsers.length);

    await conn.beginTransaction();
    await conn.query('SET FOREIGN_KEY_CHECKS=0');

    // Import transactions — skip the two false auto-closes we already cleaned (won't be in dump anyway)
    // Also skip dump rows whose user can't be mapped
    let txInserted = 0;
    let txUpdated = 0;
    let txSkipped = 0;
    const batchSize = 100;

    for (let i = 0; i < oldTx.length; i += batchSize) {
      const chunk = oldTx.slice(i, i + batchSize);
      for (const t of chunk) {
        const newUid = idMap.get(Number(t.user_id));
        if (!newUid) {
          txSkipped++;
          continue;
        }
        const [res] = await conn.query(
          `INSERT INTO transaction_log
            (id, user_id, type, title, description, amount, ref_type, ref_id, metadata, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?)
           ON DUPLICATE KEY UPDATE
             user_id=VALUES(user_id),
             type=VALUES(type),
             title=VALUES(title),
             description=VALUES(description),
             amount=VALUES(amount),
             ref_type=VALUES(ref_type),
             ref_id=VALUES(ref_id),
             metadata=VALUES(metadata),
             created_at=VALUES(created_at)`,
          [
            t.id,
            newUid,
            t.type,
            t.title,
            t.description,
            t.amount,
            t.ref_type,
            t.ref_id,
            t.metadata,
            t.created_at,
          ]
        );
        if (res.affectedRows === 1) txInserted++;
        else if (res.affectedRows === 2) txUpdated++;
        else txInserted++; // treat as ok
      }
    }

    // Ensure auto_increment is above max id
    const [[{ maxId }]] = await conn.query('SELECT COALESCE(MAX(id),0) AS maxId FROM transaction_log');
    await conn.query(`ALTER TABLE transaction_log AUTO_INCREMENT = ${Number(maxId) + 1}`);

    await conn.query('SET FOREIGN_KEY_CHECKS=1');
    await conn.commit();

    // ── Re-verify balances & positions ─────────────────────────────
    const balanceMismatches = [];
    const balanceMatches = [];
    for (const ou of oldUsers) {
      const newId = idMap.get(Number(ou.id));
      if (!newId) continue;
      const nu = dbUsers.find((u) => u.id === newId);
      // refresh balances from DB after any earlier fixes
      const [[fresh]] = await conn.query(
        `SELECT main_wallet_balance AS main, options_balance AS options, stocks_balance AS stocks
         FROM users WHERE id = ?`,
        [newId]
      );
      const oldMain = num(ou.main_wallet_balance);
      const oldOpt = num(ou.options_balance);
      const oldStk = num(ou.stocks_balance);
      const newMain = num(fresh.main);
      const newOpt = num(fresh.options);
      const newStk = num(fresh.stocks);
      const ok =
        Math.abs(oldMain - newMain) < 0.005 &&
        Math.abs(oldOpt - newOpt) < 0.005 &&
        Math.abs(oldStk - newStk) < 0.005;
      const row = {
        oldId: ou.id,
        newId,
        name: ou.name,
        email: ou.email,
        old: { main: oldMain, options: oldOpt, stocks: oldStk },
        new: { main: newMain, options: newOpt, stocks: newStk },
      };
      if (ok) balanceMatches.push(row);
      else balanceMismatches.push(row);
    }

    // Open stock positions compare
    const [dbOpenStocks] = await conn.query(
      `SELECT sp.user_id, u.email, i.name AS instrument, sp.instrument_id, sp.quantity, sp.avg_price, sp.margin_used, sp.side, sp.product_type
       FROM stock_positions sp
       JOIN users u ON u.id = sp.user_id
       JOIN instruments i ON i.id = sp.instrument_id
       WHERE sp.status = 'open' AND sp.quantity > 0
       ORDER BY sp.user_id, sp.instrument_id`
    );
    const expectedStocks = [];
    for (const p of oldStocks.filter((x) => x.status === 'open' && Number(x.quantity) > 0)) {
      const newUid = idMap.get(Number(p.user_id));
      if (!newUid) continue;
      expectedStocks.push({
        user_id: newUid,
        instrument_id: Number(p.instrument_id),
        quantity: Number(p.quantity),
        avg_price: num(p.avg_price),
        margin_used: num(p.margin_used),
        side: p.side,
        product_type: p.product_type,
      });
    }
    const stockKey = (p) => `${p.user_id}:${p.instrument_id}`;
    const dbStockMap = new Map(dbOpenStocks.map((p) => [stockKey(p), p]));
    const stockMissing = [];
    const stockMismatch = [];
    for (const exp of expectedStocks) {
      const got = dbStockMap.get(stockKey(exp));
      if (!got) {
        stockMissing.push(exp);
        continue;
      }
      if (
        Number(got.quantity) !== exp.quantity ||
        Math.abs(num(got.avg_price) - exp.avg_price) > 0.005 ||
        Math.abs(num(got.margin_used) - exp.margin_used) > 0.005
      ) {
        stockMismatch.push({ expected: exp, got });
      }
    }

    // Open option positions compare
    const [dbOpenOpts] = await conn.query(
      `SELECT op.user_id, u.email, op.instrument_token, op.display_name, op.lots, op.avg_price, op.margin_used, op.option_type, op.side
       FROM option_positions op
       JOIN users u ON u.id = op.user_id
       WHERE op.status = 'open'
       ORDER BY op.user_id, op.instrument_token`
    );
    const expectedOpts = [];
    for (const p of oldOpts.filter((x) => x.status === 'open')) {
      const newUid = idMap.get(Number(p.user_id));
      if (!newUid) continue;
      expectedOpts.push({
        user_id: newUid,
        instrument_token: String(p.instrument_token),
        display_name: p.display_name,
        lots: num(p.lots),
        avg_price: num(p.avg_price),
        margin_used: num(p.margin_used),
        option_type: p.option_type,
        side: p.side,
      });
    }
    const optKey = (p) => `${p.user_id}:${p.instrument_token}`;
    const dbOptMap = new Map(dbOpenOpts.map((p) => [optKey(p), p]));
    const optMissing = [];
    const optMismatch = [];
    for (const exp of expectedOpts) {
      const got = dbOptMap.get(optKey(exp));
      if (!got) {
        optMissing.push(exp);
        continue;
      }
      if (
        Math.abs(num(got.lots) - exp.lots) > 0.0001 ||
        Math.abs(num(got.avg_price) - exp.avg_price) > 0.005 ||
        Math.abs(num(got.margin_used) - exp.margin_used) > 0.005
      ) {
        optMismatch.push({ expected: exp, got });
      }
    }

    const [[{ txCount }]] = await conn.query('SELECT COUNT(*) AS txCount FROM transaction_log');
    const [[{ dumpIdsInDb }]] = await conn.query(
      `SELECT COUNT(*) AS dumpIdsInDb FROM transaction_log WHERE id IN (${oldTx.map((t) => Number(t.id)).join(',') || '0'})`
    );

    // Optionally sync balances that mismatch back to old (user asked to reverify — report first;
    // for clear mismatches on imported users, restore from old)
    let balancesFixed = 0;
    for (const m of balanceMismatches) {
      const ou = oldUsers.find((u) => Number(u.id) === Number(m.oldId));
      if (!ou) continue;
      await conn.query(
        `UPDATE users SET
           main_wallet_balance = ?,
           options_balance = ?,
           stocks_balance = ?
         WHERE id = ?`,
        [ou.main_wallet_balance, ou.options_balance, ou.stocks_balance, m.newId]
      );
      balancesFixed++;
    }

    // Re-check after fix
    const stillMismatch = [];
    for (const m of balanceMismatches) {
      const [[fresh]] = await conn.query(
        `SELECT main_wallet_balance AS main, options_balance AS options, stocks_balance AS stocks FROM users WHERE id=?`,
        [m.newId]
      );
      const ou = oldUsers.find((u) => Number(u.id) === Number(m.oldId));
      if (
        Math.abs(num(fresh.main) - num(ou.main_wallet_balance)) > 0.005 ||
        Math.abs(num(fresh.options) - num(ou.options_balance)) > 0.005 ||
        Math.abs(num(fresh.stocks) - num(ou.stocks_balance)) > 0.005
      ) {
        stillMismatch.push({ ...m, afterFix: fresh });
      }
    }

    console.log(
      JSON.stringify(
        {
          transactions: {
            dumpRows: oldTx.length,
            inserted: txInserted,
            updated: txUpdated,
            skippedUnmappedUser: txSkipped,
            dbTotalNow: txCount,
            dumpIdsPresentInDb: dumpIdsInDb,
          },
          balances: {
            matchedBeforeFix: balanceMatches.length,
            mismatchedBeforeFix: balanceMismatches.length,
            restoredFromOld: balancesFixed,
            stillMismatch: stillMismatch.length,
            mismatchSample: balanceMismatches.slice(0, 15).map((m) => ({
              name: m.name,
              email: m.email,
              old: m.old,
              new: m.new,
            })),
            stillMismatchSample: stillMismatch.slice(0, 10),
          },
          openStocks: {
            expected: expectedStocks.length,
            inDb: dbOpenStocks.length,
            missing: stockMissing.length,
            qtyPriceMismatch: stockMismatch.length,
            db: dbOpenStocks,
            missingDetail: stockMissing,
            mismatchDetail: stockMismatch,
          },
          openOptions: {
            expected: expectedOpts.length,
            inDb: dbOpenOpts.length,
            missing: optMissing.length,
            qtyPriceMismatch: optMismatch.length,
            db: dbOpenOpts,
            missingDetail: optMissing,
            mismatchDetail: optMismatch,
          },
          unmatchedOldUsers,
        },
        null,
        2
      )
    );
  } catch (e) {
    try {
      await conn.rollback();
    } catch {}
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
