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

const sqlPath = path.resolve(__dirname, '../migrations/074_stock_positions_open_unique.sql');
const sql = fs.readFileSync(sqlPath, 'utf8');

try {
  for (const stmt of sql.split(';').map((s) => s.trim()).filter(Boolean)) {
    await pool.query(stmt);
  }
  console.log('Migration 074 completed: stock_positions open-only unique key.');
} catch (err) {
  if (err.code === 'ER_DUP_FIELDNAME' || err.message?.includes('Duplicate column')) {
    console.log('Migration 074: column already exists, skipped.');
  } else if (err.code === 'ER_CANT_DROP_FIELD_OR_KEY' || err.message?.includes("check that it exists")) {
    console.log('Migration 074: index already updated.', err.message);
  } else {
    console.error('Migration 074 failed:', err.message);
    process.exit(1);
  }
} finally {
  await pool.end();
}
