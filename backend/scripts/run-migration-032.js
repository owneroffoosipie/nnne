import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import fs from 'fs';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const pool = mysql.createPool({
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT) || 3306,
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD || '',
  database: process.env.MYSQL_DATABASE || 'options_trading',
});

const sqlPath = path.resolve(__dirname, '../migrations/032_user_watchlist_sort_order.sql');
const sql = fs.readFileSync(sqlPath, 'utf8');

try {
  await pool.execute(sql);
  const [rows] = await pool.query(
    `SELECT id, user_id, slot
     FROM user_watchlist
     ORDER BY user_id ASC, slot ASC, created_at DESC, id DESC`
  );
  const counters = new Map();
  for (const row of rows) {
    const key = `${row.user_id}:${row.slot}`;
    const next = counters.get(key) ?? 0;
    await pool.execute('UPDATE user_watchlist SET sort_order = ? WHERE id = ?', [next, row.id]);
    counters.set(key, next + 1);
  }
  console.log('Migration 032 completed: sort_order added to user_watchlist.');
} catch (err) {
  if (err.code === 'ER_DUP_FIELDNAME') {
    console.log('Migration 032 skipped: sort_order already exists.');
  } else {
    console.error('Migration 032 failed:', err.message);
    process.exit(1);
  }
} finally {
  await pool.end();
}
