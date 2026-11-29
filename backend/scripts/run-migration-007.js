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

const sqlPath = path.resolve(__dirname, '../migrations/007_option_instruments_kite_search_name.sql');
const sql = fs.readFileSync(sqlPath, 'utf8');

try {
  await pool.execute(sql);
  console.log('Migration 007 completed: kite_search_name column added.');
} catch (err) {
  if (err.code === 'ER_DUP_FIELDNAME') {
    console.log('Migration 007 skipped: kite_search_name already exists.');
  } else {
    console.error('Migration 007 failed:', err.message);
    process.exit(1);
  }
} finally {
  await pool.end();
}
