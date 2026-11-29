# Localhost Setup Guide (VPS backup → Windows)

This project was backed up from a VPS (`https://auratrade.net`) and reconfigured to run on your local machine.

**Verified working:**

| Service   | URL                         |
|-----------|-----------------------------|
| Frontend  | http://localhost:3000       |
| Backend   | http://localhost:4000       |
| Health    | http://localhost:4000/health |
| MySQL     | `127.0.0.1:3306` / `auratrade1` (XAMPP MariaDB) |

---

## What was wrong (VPS → local)

On the VPS, nginx terminated SSL and served one public domain for both UI and API. After backup, root `.env` still pointed at production:

```env
NODE_ENV=production
FRONTEND_URL=https://auratrade.net
NEXT_PUBLIC_API_URL=https://auratrade.net
```

That broke local CORS, browser API calls, sockets, and branding absolute URLs. Some npm scripts also used Unix-only env syntax (`PORT=3000`) that fails in PowerShell.

---

## Changes made for localhost

### 1. Root `.env` (single source of truth)

Updated from production URLs to local:

| Variable | Was (VPS) | Now (local) |
|----------|-----------|-------------|
| `NODE_ENV` | `production` | `development` |
| `FRONTEND_URL` | `https://auratrade.net` | `http://localhost:3000` |
| `NEXT_PUBLIC_API_URL` | `https://auratrade.net` | `http://localhost:4000` |
| `NEXT_PUBLIC_SITE_URL` | *(missing)* | `http://localhost:3000` |
| `PUBLIC_SITE_URL` | *(missing)* | `http://localhost:3000` |
| `API_REWRITE_URL` | `http://127.0.0.1:4000` | unchanged (correct for Next rewrites) |
| MySQL | `127.0.0.1` / `auratrade1` / root / empty password | unchanged (matches XAMPP) |

Then ran:

```bash
npm run sync-env
```

This copies values into:

- `backend/.env` (full copy)
- `frontend/.env` + `frontend/.env.local` (`NEXT_PUBLIC_*` + `API_REWRITE_URL` only)

**Always edit root `.env` only**, then `npm run sync-env`.

### 2. `.env.example`

Aligned with the local defaults above so future setups don’t copy VPS URLs by mistake.

### 3. Windows-friendly npm scripts

**`package.json` (root)**

- `start:frontend`: removed Unix `PORT=3000`; now runs `sync-env` then frontend start.

**`frontend/package.json`**

- `start`: changed from `next start -H 0.0.0.0 -p ${PORT:-3000}` (bash) to `next start -H 0.0.0.0 -p 3000`.

### 4. Hardcoded production URL fallbacks

If env vars are missing, code no longer defaults to `https://auratrade.net`:

| File | Change |
|------|--------|
| `backend/src/routes/kite.js` | Fallback → `http://localhost:3000` |
| `backend/src/lib/fcmService.js` | Prefer `FRONTEND_URL`, then localhost |
| `frontend/src/lib/serverBranding.js` | Prefer `NEXT_PUBLIC_SITE_URL` / `FRONTEND_URL`, then localhost |

### 5. Database restore

Local `auratrade1` existed but was incomplete (missing `users`). Imported the backup dump:

- Source file: `tradebaazarsecure1 (4).sql`
- Target DB: `auratrade1` (XAMPP MariaDB 10.4, user `root`, empty password)
- Result: **74 tables**, **148 users** (including super_admin accounts)

Import command used:

```powershell
& 'C:\xampp\mysql\bin\mysql.exe' -u root -e "DROP DATABASE IF EXISTS auratrade1; CREATE DATABASE auratrade1 CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;"
Get-Content -LiteralPath '.\tradebaazarsecure1 (4).sql' -Raw | & 'C:\xampp\mysql\bin\mysql.exe' -u root auratrade1
```

### 6. Next.js upgrade (font crash on Windows)

`next@16.1.6` failed locally with Turbopack Google Fonts error  
(`next/font/google queries have exactly one entry`).

Upgraded in `frontend/`:

- `next` → `16.4.6`
- `eslint-config-next` → `16.4.6`

(This includes the fix for extensionless Google Font kit URLs.)

### 7. Dependencies installed

```bash
npm run install:all
```

Installed root + `backend/` + `frontend/` `node_modules`.

---

## How to run (every day)

1. Start **XAMPP MySQL** (port 3306).
2. From project root, two terminals:

```powershell
npm run dev:backend
npm run dev:frontend
```

3. Open http://localhost:3000

Optional checks:

```powershell
Invoke-RestMethod http://127.0.0.1:4000/health
```

---

## Ports & URL map

| Role | Port | Notes |
|------|------|--------|
| Next.js UI | **3000** | Browser entry point |
| Express + Socket.IO | **4000** | API / uploads / realtime |
| MySQL | **3306** | XAMPP |

Frontend uses `API_REWRITE_URL=http://127.0.0.1:4000` so `/api/*`, `/uploads/*`, and `/socket.io` are proxied through Next (see `frontend/next.config.mjs`). Browser can also talk to `:4000` directly when needed (`getSocketUrl()`).

With `NODE_ENV=development`, backend CORS also allows `localhost`, `127.0.0.1`, and LAN IPs.

---

## Switching back to VPS / production

In root `.env`:

```env
NODE_ENV=production
FRONTEND_URL=https://auratrade.net
NEXT_PUBLIC_API_URL=https://auratrade.net
NEXT_PUBLIC_SITE_URL=https://auratrade.net
PUBLIC_SITE_URL=https://auratrade.net
API_REWRITE_URL=http://127.0.0.1:4000
```

Then `npm run sync-env`, rebuild frontend, and use PM2/nginx as in `DEPLOYMENT.md`.

---

## Notes / known local limits

- **Kite live ticks**: without a valid `KITE_API_KEY` + today’s access token, NSE tick worker logs 403. Crypto ticks can still connect (Binance).
- **Admin login**: use an existing approved `admin` / `super_admin` from the imported dump (passwords are hashed; reset in MySQL or Admin if needed).
- **MySQL CLI**: not on PATH; use `C:\xampp\mysql\bin\mysql.exe` or phpMyAdmin.
- **Bash scripts** under `scripts/` (`check-db.sh`, etc.) need Git Bash/WSL on Windows; prefer PowerShell + XAMPP mysql for local DB work.

---

## Quick file checklist

| Path | Purpose |
|------|---------|
| `.env` | Edit this for local URLs / MySQL |
| `.env.example` | Template for local defaults |
| `backend/.env` | Auto-synced — do not edit by hand |
| `frontend/.env` / `.env.local` | Auto-synced public API URLs |
| `tradebaazarsecure1 (4).sql` | DB backup used for import |
| `LOCALHOST_SETUP.md` | This guide |
