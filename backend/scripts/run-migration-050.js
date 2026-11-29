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

const sqlPath = path.resolve(__dirname, '../migrations/050_crypto_binance.sql');
const sql = fs.readFileSync(sqlPath, 'utf8');

try {
  const statements = sql.split(';').map((s) => s.trim()).filter(Boolean);
  for (const stmt of statements) {
    await pool.query(stmt);
  }
  console.log('Migration 050 completed: crypto_instruments, binance app_settings, users.enable_crypto.');
} catch (err) {
  if (err.message?.includes('Duplicate column')) {
    console.log('Migration 050 skipped: enable_crypto column already exists.');
  } else {
    console.error('Migration 050 failed:', err.message);
    process.exit(1);
  }
} finally {
  await pool.end();
}
