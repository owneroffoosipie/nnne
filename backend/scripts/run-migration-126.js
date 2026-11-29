import mysql from 'mysql2/promise';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const sqlPath = path.resolve(__dirname, '../migrations/126_fix_watchlist_nfo_index.sql');

async function main() {
  const conn = await mysql.createConnection({
    host: process.env.MYSQL_HOST || '127.0.0.1',
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
    multipleStatements: true,
  });
  try {
    const sql = fs.readFileSync(sqlPath, 'utf8');
    const [result] = await conn.query(sql);
    const affected = result?.affectedRows ?? result?.changedRows ?? 0;
    console.log(`Migration 126 completed: ${affected} watchlist row(s) normalized to NFO index.`);
  } finally {
    await conn.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
