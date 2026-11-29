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
  database: process.env.MYSQL_DATABASE || 'noption',
});

const sqlPath = path.resolve(__dirname, '../migrations/052_international_markets.sql');
const sql = fs.readFileSync(sqlPath, 'utf8');

try {
  const statements = sql.split(';').map((s) => s.trim()).filter(Boolean);
  for (const stmt of statements) {
    await pool.query(stmt);
  }
  console.log('Migration 052 completed: forex, COMEX, US stocks settings + user access columns.');
} catch (err) {
  if (err.message?.includes('Duplicate column')) {
    console.log('Migration 052 skipped: columns already exist.');
  } else {
    console.error('Migration 052 failed:', err.message);
    process.exit(1);
  }
} finally {
  await pool.end();
}
