import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import fs from 'fs';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const sqlPath = path.resolve(__dirname, '../migrations/128_deposit_payment_methods.sql');

async function columnExists(conn, table, column) {
  const [rows] = await conn.query(
    `SELECT 1 FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
    [table, column]
  );
  return rows.length > 0;
}

async function main() {
  const conn = await mysql.createConnection({
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
    multipleStatements: true,
  });
  try {
    if (!(await columnExists(conn, 'deposit_requests', 'payment_method'))) {
      await conn.query(`
        ALTER TABLE deposit_requests
          ADD COLUMN payment_method VARCHAR(20) NOT NULL DEFAULT 'upi' AFTER screenshot_url,
          ADD COLUMN payment_account_id VARCHAR(64) DEFAULT NULL AFTER payment_method,
          ADD COLUMN payment_account_label VARCHAR(120) DEFAULT NULL AFTER payment_account_id,
          ADD COLUMN usdt_amount DECIMAL(18,8) DEFAULT NULL AFTER payment_account_label
      `);
      console.log('Added deposit_requests payment method columns.');
    } else {
      console.log('deposit_requests payment columns already exist — skipping ALTER.');
    }

    const sql = fs.readFileSync(sqlPath, 'utf8');
    const insertStmt = sql.split(';').map((s) => s.trim()).filter((s) => s.startsWith('INSERT'));
    for (const stmt of insertStmt) {
      await conn.query(stmt);
    }
    console.log('Migration 128 completed: deposit payment methods.');
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('Migration 128 failed:', err.message);
  process.exit(1);
});
