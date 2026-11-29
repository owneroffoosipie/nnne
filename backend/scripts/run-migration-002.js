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

const sqlPath = path.resolve(__dirname, '../migrations/002_users_status_email_phone.sql');
const sql = fs.readFileSync(sqlPath, 'utf8');
const statements = sql.split(';').map((s) => s.trim()).filter(Boolean);

try {
  for (const st of statements) {
    try {
      await pool.execute(st);
      console.log('OK');
    } catch (e) {
      if (e.code === 'ER_DUP_FIELDNAME' || e.code === 'ER_DUP_KEYNAME') {
        console.log('Skip (already applied):', e.message);
      } else throw e;
    }
  }
  console.log('Migration 002 completed.');
} catch (err) {
  console.error('Migration 002 failed:', err.message);
  process.exit(1);
} finally {
  await pool.end();
}
