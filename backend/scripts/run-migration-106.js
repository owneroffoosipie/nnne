#!/usr/bin/env node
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

const sqlPath = path.resolve(__dirname, '../migrations/106_monthly_pnl_loss_share.sql');
const sql = fs.readFileSync(sqlPath, 'utf8');

function stripComments(s) {
  return s
    .replace(/--.*$/gm, '')
    .replace(/\/\*[\s\S]*?\*\//g, '');
}

try {
  const statements = stripComments(sql)
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);

  for (const stmt of statements) {
    // MySQL < 8.0.29 may not support ADD COLUMN IF NOT EXISTS — fallback
    try {
      await pool.query(stmt);
    } catch (err) {
      if (err?.code === 'ER_DUP_FIELDNAME' || /Duplicate column/i.test(err.message)) {
        console.log('Skip (already exists):', stmt.slice(0, 60).replace(/\s+/g, ' '), '…');
        continue;
      }
      // IF NOT EXISTS unsupported — retry without it
      if (/IF NOT EXISTS/i.test(stmt) && /syntax/i.test(err.message)) {
        const alt = stmt.replace(/IF NOT EXISTS\s+/gi, '');
        try {
          await pool.query(alt);
        } catch (err2) {
          if (err2?.code === 'ER_DUP_FIELDNAME' || /Duplicate column/i.test(err2.message)) {
            console.log('Skip (already exists):', alt.slice(0, 60).replace(/\s+/g, ' '), '…');
            continue;
          }
          throw err2;
        }
        continue;
      }
      throw err;
    }
  }
  console.log('Migration 106 completed: monthly_pnl + last_loss_share_at.');
} catch (err) {
  console.error('Migration 106 failed:', err.message);
  process.exit(1);
} finally {
  await pool.end();
}
