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
  multipleStatements: true,
});

const sqlPath = path.resolve(__dirname, '../migrations/023_rejection_note.sql');
const sql = fs.readFileSync(sqlPath, 'utf8');

try {
  await pool.query(sql);
  console.log('Migration 023 completed: rejection_note added to deposit_requests and withdrawal_requests.');
} catch (err) {
  console.error('Migration 023 failed:', err.message);
  process.exit(1);
} finally {
  await pool.end();
}
