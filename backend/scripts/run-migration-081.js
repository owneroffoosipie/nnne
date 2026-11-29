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

const sqlPath = path.resolve(__dirname, '../migrations/081_gtt_position_link.sql');
const sql = fs.readFileSync(sqlPath, 'utf8');

try {
  for (const stmt of sql.split(';').map((s) => s.trim()).filter(Boolean)) {
    try {
      await pool.query(stmt);
    } catch (err) {
      if (err.code === 'ER_DUP_FIELDNAME' || err.message?.includes('Duplicate column')) {
        console.log('Migration 081: column already exists, skip.');
        continue;
      }
      throw err;
    }
  }
  console.log('Migration 081 completed: gtt position_id / position_side.');
} catch (err) {
  console.error('Migration 081 failed:', err.message);
  process.exit(1);
} finally {
  await pool.end();
}
