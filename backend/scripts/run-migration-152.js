import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const sqlPath = path.resolve(process.cwd(), 'backend/migrations/152_lse_cap_32_instruments.sql');

async function main() {
  const sql = fs.readFileSync(sqlPath, 'utf8');
  const conn = await mysql.createConnection({
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT) || 3306,
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
    multipleStatements: true,
  });
  try {
    await conn.query(sql);
    const counts = await Promise.all([
    conn.query(
      'SELECT COUNT(*) AS n FROM forex_instruments WHERE is_active = 1'
    ),
    conn.query(
      'SELECT COUNT(*) AS n FROM comex_instruments WHERE is_active = 1'
    ),
    conn.query(
      'SELECT COUNT(*) AS n FROM indices_instruments WHERE is_active = 1'
    ),
    conn.query(
      'SELECT COUNT(*) AS n FROM us_stocks_instruments WHERE is_active = 1'
    ),
  ]);
  const [f, c, i, u] = counts.map(([rows]) => Number(rows[0]?.n) || 0);
  console.log('Migration 152 completed: LSE cap 32 instruments.');
  console.log(`Active: forex=${f}, comex=${c}, indices=${i}, us_stocks=${u}, total=${f + c + i + u}`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});