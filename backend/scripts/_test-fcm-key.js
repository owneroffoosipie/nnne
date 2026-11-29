import mysql from 'mysql2/promise';
import crypto from 'crypto';
import admin from 'firebase-admin';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function normalizePrivateKey(raw) {
  if (!raw) return '';
  let key = String(raw).trim();
  key = key.replace(/\\n/g, '\n');
  if (key.includes('BEGIN PRIVATE KEY')) return key;
  const body = key.replace(/\s/g, '');
  const lines = body.match(/.{1,64}/g) || [];
  return `-----BEGIN PRIVATE KEY-----\n${lines.join('\n')}\n-----END PRIVATE KEY-----`;
}

const conn = await mysql.createConnection({
  host: process.env.MYSQL_HOST,
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE,
});

const [rows] = await conn.query(
  "SELECT `key`, `value` FROM app_settings WHERE `key` IN ('firebase_project_id','firebase_client_email','firebase_private_key')"
);
const s = Object.fromEntries(rows.map((r) => [r.key, r.value]));
const privateKey = normalizePrivateKey(s.firebase_private_key);

try {
  crypto.createPrivateKey(privateKey);
  console.log('private key: valid');
} catch (e) {
  console.log('private key: INVALID -', e.message);
}

try {
  if (admin.apps.length) admin.app().delete();
  admin.initializeApp({
    credential: admin.credential.cert({
      projectId: s.firebase_project_id,
      clientEmail: s.firebase_client_email,
      privateKey,
    }),
  });
  const [tok] = await conn.query('SELECT token FROM user_fcm_tokens LIMIT 1');
  if (!tok.length) {
    console.log('no device tokens registered');
  } else {
    const id = await admin.messaging().send({
      token: tok[0].token,
      notification: { title: 'Push test', body: 'System notification test' },
      webpush: { notification: { title: 'Push test', body: 'System notification test' } },
    });
    console.log('FCM send OK:', id);
  }
} catch (e) {
  console.log('FCM error:', e.message);
}

await conn.end();
