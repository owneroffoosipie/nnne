import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getConnection } from '../src/db/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sqlPath = path.join(__dirname, '../migrations/086_landing_faqs.sql');
const raw = fs.readFileSync(sqlPath, 'utf8');

const conn = await getConnection();
try {
  const chunks = raw
    .split(/;\s*\n/)
    .map((s) => s.replace(/^--[^\n]*\n/gm, '').trim())
    .filter(Boolean);
  for (const chunk of chunks) {
    await conn.query(chunk);
  }
  console.log('Migration 086 completed: landing_faqs');
} finally {
  conn.release();
}
