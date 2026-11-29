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

const sqlPath = path.resolve(__dirname, '../migrations/058_lse_settings.sql');
const sql = fs.readFileSync(sqlPath, 'utf8');

try {
  const statements = sql.split(';').map((s) => s.trim()).filter(Boolean);
  for (const stmt of statements) {
    try {
      await pool.query(stmt);
    } catch (err) {
      if (err.code === 'ER_DUP_FIELDNAME' && stmt.includes('enable_indices')) {
        console.warn('Skipping enable_indices column (already exists).');
        continue;
      }
      throw err;
    }
  }
  console.log('Migration 058 completed: LSE settings, indices + US stocks instruments.');
} catch (err) {
  console.error('Migration 058 failed:', err.message);
  process.exit(1);
} finally {
  await pool.end();
}
