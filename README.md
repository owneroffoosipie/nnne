# Real-Time Options Trading & Portfolio Monitoring Platform

Node.js tick engine + Express/Socket.IO API + MySQL + Next.js frontend. Single VPS, single folder, single `.env`.

**Running from a VPS backup on Windows localhost?** See [LOCALHOST_SETUP.md](./LOCALHOST_SETUP.md) for env/URL/port changes and day-to-day run steps.

## Prerequisites

- **Node.js 18+** — [nodejs.org](https://nodejs.org) or `nvm`
- **PM2** — `npm install -g pm2` (to run backend in production)
- **MySQL** — running on same VPS or remote; create DB and user

## Setup

1. **Install all dependencies** (from project root):

   ```bash
   npm run install:all
   ```

   This installs root, backend, and frontend dependencies.

2. **Environment** — one file only:

   - Copy `.env.example` to `.env` at the **project root**.
   - Fill in Kite, MySQL, and optional `NEXT_PUBLIC_API_URL` / `FRONTEND_URL`.
   - Frontend gets `NEXT_PUBLIC_*` from root `.env` when you run `npm run sync-env` (or automatically when using `npm run dev:frontend`).

3. **Database** — create the app database and run migrations:

   - Create the database (e.g. `options_trading`) and user in MySQL.
   - Run migrations: `node backend/scripts/run-migration.js` then `node backend/scripts/run-migration-002.js`
   - The `users` table has `name`, `email`, `phone`, `password_hash`, `role` (`user`/`admin`), `status` (`pending`/`approved`/`rejected`). New signups get `role=user` and `status=pending`; only when an admin sets `status=approved` can the user log in and access the dashboard.
   - To approve a user: `UPDATE users SET status = 'approved' WHERE email = 'user@example.com';`

5. **Success sound (signup)** — Place your `success.mp3` file in **`frontend/public/`**. It will play when a user completes signup. The file is served at `/success.mp3`.

6. **Run**

   - Backend: from root `npm run dev:backend` or `pm2 start ecosystem.config.js`
   - Frontend: from root `npm run dev:frontend` (syncs env then starts Next.js)

- Backend: http://localhost:4000  
- Frontend: http://localhost:3000  
- Health: http://localhost:4000/health  
- Signup API: `POST /api/auth/signup` (body: `name`, `email`, `phone`, `password`) — creates user with `status=pending`
- Login API: `POST /api/auth/login` (body: `emailOrPhone`, `password`) — returns `{ user, token }` if `status=approved`, else 403
