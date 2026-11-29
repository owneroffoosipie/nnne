import admin from 'firebase-admin';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { sendNotificationPush, isFcmConfigured } from '../src/lib/fcmService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const conn = await mysql.createConnection({
  host: process.env.MYSQL_HOST,
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE,
});

console.log('configured', await isFcmConfigured());
const [tokens] = await conn.query('SELECT user_id, token FROM user_fcm_tokens');
console.log('tokens', tokens.length);

if (tokens.length) {
  const result = await sendNotificationPush(
    { id: 999, title: 'Debug push', message: 'Testing system notification delivery', image_url: null },
    [tokens[0].user_id]
  );
  console.log('send result', JSON.stringify(result, null, 2));
}

await conn.end();
