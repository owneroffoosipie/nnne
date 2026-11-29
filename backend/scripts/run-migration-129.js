import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import fs from 'fs';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const TABLES = ['forex_instruments', 'comex_instruments', 'indices_instruments', 'us_stocks_instruments'];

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
    for (const table of TABLES) {
      if (!(await columnExists(conn, table, 'use_custom_hours'))) {
        await conn.query(`
          ALTER TABLE ${table}
            ADD COLUMN use_custom_hours TINYINT(1) NOT NULL DEFAULT 0 AFTER spread_deviation,
            ADD COLUMN market_start TIME NULL DEFAULT NULL AFTER use_custom_hours,
            ADD COLUMN market_end TIME NULL DEFAULT NULL AFTER market_start,
            ADD COLUMN new_trade_cutoff TIME NULL DEFAULT NULL AFTER market_end
        `);
        console.log(`Added custom hours columns to ${table}.`);
      } else {
        console.log(`${table} custom hours columns already exist — skipping ALTER.`);
      }
    }

    const sqlPath = path.resolve(__dirname, '../migrations/129_instrument_trading_hours.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');
    const updateStmt = sql.split(';').map((s) => s.trim()).filter((s) => /\bUPDATE\b/i.test(s));
    for (const stmt of updateStmt) {
      await conn.query(stmt);
    }
    console.log('Migration 129 completed: per-instrument trading hours.');
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('Migration 129 failed:', err.message);
  process.exit(1);
});
