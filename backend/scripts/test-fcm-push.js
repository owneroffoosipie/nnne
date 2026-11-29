/**
 * Smoke-test FCM push for a user.
 * Usage: node backend/scripts/test-fcm-push.js <userId> "Title" "Body"
 */
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const userId = Number(process.argv[2]);
const title = process.argv[3] || 'FCM test';
const body = process.argv[4] || 'Push delivery smoke test from Aura Trade';

if (!Number.isFinite(userId) || userId <= 0) {
  console.error('Usage: node backend/scripts/test-fcm-push.js <userId> [title] [body]');
  process.exit(1);
}

const { isFcmConfigured, sendPushToUserIds } = await import('../src/lib/fcmService.js');

if (!(await isFcmConfigured())) {
  console.error('FCM is not configured (check firebase_* settings).');
  process.exit(1);
}

const result = await sendPushToUserIds([userId], { title, body });
console.log(JSON.stringify(result, null, 2));
