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
});

const sqlPath = path.resolve(__dirname, '../migrations/077_enable_withdrawals.sql');
const sql = fs.readFileSync(sqlPath, 'utf8');

try {
  for (const stmt of sql.split(';').map((s) => s.trim()).filter(Boolean)) {
    await pool.query(stmt);
  }
  console.log('Migration 077 completed: users.enable_withdrawals.');
} catch (err) {
  if (err.code === 'ER_DUP_FIELDNAME' || err.message?.includes('Duplicate column')) {
    console.log('Migration 077: enable_withdrawals already exists.');
  } else {
    console.error('Migration 077 failed:', err.message);
    process.exit(1);
  }
} finally {
  await pool.end();
}
