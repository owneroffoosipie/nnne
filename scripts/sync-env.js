/**
 * Reads root .env and syncs copies to backend/.env, frontend/.env, and frontend/.env.local.
 * Root .env is the single source of truth — edit it only, then run: npm run sync-env
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const envPath = path.join(root, '.env');
const backendEnvPath = path.join(root, 'backend', '.env');
const frontendEnvPath = path.join(root, 'frontend', '.env');
const frontendLocalPath = path.join(root, 'frontend', '.env.local');

if (!fs.existsSync(envPath)) {
  console.warn('No .env at root; skipping sync. Copy .env.example to .env first.');
  process.exit(0);
}

const content = fs.readFileSync(envPath, 'utf8');
const lines = content.split('\n');

const frontendVars = [];
for (const line of lines) {
  const trimmed = line.trim();
  if (
    !trimmed.startsWith('#') &&
    (trimmed.startsWith('NEXT_PUBLIC_') || trimmed.startsWith('API_REWRITE_URL='))
  ) {
    frontendVars.push(trimmed);
  }
}

const backendHeader =
  '# Auto-synced from root .env — edit root .env only, then run: npm run sync-env\n\n';
fs.writeFileSync(backendEnvPath, backendHeader + content.trimEnd() + '\n');

const frontendHeader =
  '# Auto-synced from root .env — edit root .env only, then run: npm run sync-env\n' +
  '# Frontend does not connect to MySQL directly; only public API URLs are used here.\n\n';
fs.writeFileSync(frontendEnvPath, frontendHeader + frontendVars.join('\n') + '\n');

const localOut =
  '# Auto-generated from root .env by scripts/sync-env.js\n' + frontendVars.join('\n') + '\n';
fs.writeFileSync(frontendLocalPath, localOut);

console.log('Synced root .env → backend/.env, frontend/.env, frontend/.env.local');
