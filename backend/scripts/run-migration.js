/**
 * Run users table migration. Loads .env from project root, then creates the users table.
 * Usage: node backend/scripts/run-migration.js (from project root)
 */
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const pool = (await import('mysql2/promise')).default.createPool({
  host: process.env.MYSQL_HOST || 'localhost',
  port: Number(process.env.MYSQL_PORT) || 3306,
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD || '',
  database: process.env.MYSQL_DATABASE,
  waitForConnections: true,
  connectionLimit: 5,
});

const sqlPath = path.resolve(__dirname, '../migrations/001_users.sql');
const sql = fs.readFileSync(sqlPath, 'utf8').replace(/--.*$/gm, '').trim();

try {
  await pool.execute(sql);
  console.log('Migration completed: users table created or already exists.');
} catch (err) {
  console.error('Migration failed:', err.message);
  if (err.code === 'ER_BAD_DB_ERROR') {
    console.error('Create the database first: mysql -u root -e "CREATE DATABASE options_trading;"');
  }
  process.exit(1);
} finally {
  await pool.end();
}
