import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const sqlPath = path.resolve(process.cwd(), 'migrations/151_futures_maintain_defaults.sql');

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
    const [result] = await conn.query(sql);
    const affected = result?.affectedRows ?? result?.[0]?.affectedRows;
    console.log('Migration 151 completed: futures max_expiries=1, futures_auto_renew=1.');
    if (affected != null) console.log(`Rows updated: ${affected}`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});