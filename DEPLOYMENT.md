# VPS Deployment Guide

Step-by-step guide to deploy Apna Bazar on a VPS and link storage.

---

## Directory Structure (on VPS)

```
/var/www/apna-bazar/          # Or /home/youruser/apna-bazar – project root
├── .env                      # Environment variables (create this)
├── backend/
│   ├── src/
│   ├── scripts/
│   ├── migrations/
│   └── package.json
├── frontend/
│   ├── .next/                # Built output (after npm run build)
│   ├── public/
│   └── package.json
├── scripts/
│   └── sync-env.js
├── uploads/                  # File uploads (logos, KYC, deposits, etc.)
│   ├── logos/
│   ├── qr/
│   ├── fd_plans/
│   ├── deposits/
│   ├── kyc/
│   ├── instruments/
│   └── option_instruments/
└── package.json
```

---

## Step 1: Prepare VPS

**SSH into your VPS:**

```bash
ssh root@your-server-ip
# Or: ssh youruser@your-server-ip
```

**Install Node.js 18+ and MySQL:**

```bash
# Ubuntu/Debian
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt update && sudo apt install -y nodejs mysql-server

# Verify
node -v   # v20.x or higher
npm -v
mysql --version
```

---

## Step 2: Clone or Upload Project

**Option A – Git clone:**

```bash
cd /var/www
sudo git clone YOUR_REPO_URL apna-bazar
cd apna-bazar
```

**Option B – Upload zip / rsync:**

```bash
# From your local machine
scp -r /path/to/Newoption/* user@your-server:/var/www/apna-bazar/
```

**Set ownership (if using www-data for Nginx):**

```bash
sudo chown -R $USER:$USER /var/www/apna-bazar
```

---

## Step 3: Create `.env` File

**Directory:** Project root (`/var/www/apna-bazar/`)

```bash
cd /var/www/apna-bazar
cp .env.example .env
nano .env
```

**Edit `.env` with production values:**

```env
# MySQL (use your MySQL credentials)
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_USER=apna_bazar_user
MYSQL_PASSWORD=your_secure_password
MYSQL_DATABASE=apna_bazar

# Server
PORT=4003
NODE_ENV=production

# Auth – use a long random string
JWT_SECRET=your-very-long-random-secret-at-least-32-chars

# CRITICAL – your actual URLs (https in production)
FRONTEND_URL=https://yourdomain.com
NEXT_PUBLIC_API_URL=https://api.yourdomain.com

# Kite (optional – add later from admin panel)
KITE_API_KEY=
KITE_ACCESS_TOKEN=
```

---

## Step 4: Setup MySQL Database

**Directory:** Run from any directory (commands use mysql client)

```bash
sudo mysql -u root -p
```

**In MySQL shell:**

```sql
CREATE DATABASE apna_bazar CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'apna_bazar_user'@'localhost' IDENTIFIED BY 'your_secure_password';
GRANT ALL PRIVILEGES ON apna_bazar.* TO 'apna_bazar_user'@'localhost';
FLUSH PRIVILEGES;
EXIT;
```

**Run migrations** (from project root). Migrations use `.env` for DB credentials.

For migrations 003, 004, 005 (no Node script), import directly:

```bash
cd /var/www/apna-bazar
mysql -u apna_bazar_user -p apna_bazar < backend/migrations/003_wallet_columns.sql
mysql -u apna_bazar_user -p apna_bazar < backend/migrations/004_app_settings.sql
mysql -u apna_bazar_user -p apna_bazar < backend/migrations/005_payment_support_settings.sql
```

Then run the Node migration scripts:

```bash
node backend/scripts/run-migration.js
node backend/scripts/run-migration-002.js
node backend/scripts/run-migration-006.js
node backend/scripts/run-migration-007.js
node backend/scripts/run-migration-008.js
node backend/scripts/run-migration-009.js
node backend/scripts/run-migration-010.js
node backend/scripts/run-migration-011.js
node backend/scripts/run-migration-012.js
node backend/scripts/run-migration-013.js
node backend/scripts/run-migration-014.js
node backend/scripts/run-migration-015.js
node backend/scripts/run-migration-016.js
node backend/scripts/run-migration-019.js
node backend/scripts/run-migration-020.js
node backend/scripts/run-migration-021.js
node backend/scripts/run-migration-022.js
node backend/scripts/run-migration-023.js
node backend/scripts/run-migration-024.js
node backend/scripts/run-migration-025.js
node backend/scripts/run-migration-026.js
node backend/scripts/run-migration-027.js
node backend/scripts/run-migration-028.js
node backend/scripts/run-migration-029.js
node backend/scripts/run-migration-030.js
```

**Or import all SQL at once:**

```bash
cd /var/www/apna-bazar
for f in backend/migrations/*.sql; do
  mysql -u apna_bazar_user -p apna_bazar < "$f"
done
```

---

## Step 5: Link Storage (Uploads Directory)

**Directory:** Project root (`/var/www/apna-bazar/`)

Uploads are stored in `uploads/` at project root. To use **external storage** (different disk, larger volume):

### Option A: Symlink to external disk

```bash
cd /var/www/apna-bazar

# Create uploads on external mount (e.g. /mnt/storage)
sudo mkdir -p /mnt/storage/apna-bazar-uploads
sudo chown $USER:$USER /mnt/storage/apna-bazar-uploads

# Remove default uploads (if empty) and symlink
rm -rf uploads
ln -s /mnt/storage/apna-bazar-uploads uploads

# Create subdirs (backend creates them on first run, or do manually)
mkdir -p uploads/{logos,qr,fd_plans,deposits,kyc,instruments,option_instruments,kite_cache}
```

### Option B: Keep uploads in project (default)

```bash
cd /var/www/apna-bazar
mkdir -p uploads
# Backend auto-creates subdirs on startup
```

---

## Step 6: Install Dependencies & Build

**From project root:**

```bash
cd /var/www/apna-bazar
npm run install:all
```

*(Installs deps for root, backend, and frontend.)*

**Sync env and build frontend:**

```bash
cd /var/www/apna-bazar
npm run sync-env
npm run build:frontend
```

*`sync-env` copies `NEXT_PUBLIC_*` from root `.env` to `frontend/.env.local`. Run it **before** every frontend build.*

---

## Step 7: Run with PM2

**Directory:** Project root

**Install PM2 (global):**

```bash
npm install -g pm2
```

**Start processes:**

```bash
cd /var/www/apna-bazar

# Backend
pm2 start backend/src/index.js --name apna-backend

# Frontend (Next.js) – run from frontend dir
cd frontend
PORT=3003 pm2 start npm --name apna-frontend -- start
cd ..

# FD payout cron (standalone)
pm2 start backend/scripts/fd-payout-cron.js --name apna-fd-cron
```

**Save PM2 config for startup:**

```bash
pm2 save
pm2 startup
```

**Useful commands:**

```bash
pm2 list
pm2 logs apna-backend
pm2 restart apna-backend
```

---

## Step 8: Nginx Reverse Proxy

**Install Nginx:**

```bash
sudo apt install -y nginx
```

**Create config:**

```bash
sudo nano /etc/nginx/sites-available/apna-bazar
```

**Paste (adjust domain and paths):**

```nginx
# Frontend + Backend on same domain
server {
    listen 80;
    server_name yourdomain.com;
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl http2;
    server_name yourdomain.com;

    ssl_certificate /etc/letsencrypt/live/yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/yourdomain.com/privkey.pem;

    # Frontend (Next.js)
    location / {
        proxy_pass http://127.0.0.1:3003;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    # Backend API
    location /api/ {
        proxy_pass http://127.0.0.1:4003;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    # Socket.IO
    location /socket.io/ {
        proxy_pass http://127.0.0.1:4003;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
    }

    # Uploads
    location /uploads/ {
        proxy_pass http://127.0.0.1:4003;
    }
}
```

**Enable site and reload:**

```bash
sudo ln -s /etc/nginx/sites-available/apna-bazar /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

**SSL with Let's Encrypt:**

```bash
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d yourdomain.com
```

---

## Quick Reference: Where to Run Commands

| Task | Directory | Command |
|------|-----------|---------|
| Create/edit `.env` | `/var/www/apna-bazar/` | `nano .env` |
| Sync frontend env | `/var/www/apna-bazar/` | `node scripts/sync-env.js` |
| Install backend deps | `/var/www/apna-bazar/` or `/var/www/apna-bazar/backend/` | `npm install` |
| Install frontend deps | `/var/www/apna-bazar/frontend/` | `npm install` |
| Build frontend | `/var/www/apna-bazar/` | `node scripts/sync-env.js` then `cd frontend && npm run build` |
| Link uploads storage | `/var/www/apna-bazar/` | `ln -s /mnt/storage/apna-bazar-uploads uploads` |
| Run migrations | `/var/www/apna-bazar/` | `mysql ... < backend/migrations/*.sql` then `node backend/scripts/run-migration*.js` |
| Start PM2 backend | `/var/www/apna-bazar/` | `pm2 start backend/src/index.js --name apna-backend` |
| Start PM2 frontend | `/var/www/apna-bazar/frontend/` | `PORT=3003 pm2 start npm --name apna-frontend -- start` |

---

## Required Environment Variables

### Root `.env` (backend + shared)

```env
# MySQL
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_USER=your_user
MYSQL_PASSWORD=your_password
MYSQL_DATABASE=options_trading

# Server
PORT=4003
NODE_ENV=production

# Auth
JWT_SECRET=your-secure-random-secret

# CRITICAL for VPS – set to your actual frontend URL
FRONTEND_URL=https://yourdomain.com

# CRITICAL – backend URL (API + WebSocket). Use https in production.
NEXT_PUBLIC_API_URL=https://api.yourdomain.com
```

### Why these matter

| Variable | Used by | If wrong |
|----------|---------|----------|
| `FRONTEND_URL` | Backend CORS, Socket.IO | API/Socket requests blocked by CORS |
| `NEXT_PUBLIC_API_URL` | Frontend rewrites, WebSocket URL | Socket connects to localhost, API 404s |

---

## Before Build

1. **Set env vars** – Update `.env` with production URLs.
2. **Sync frontend env** – Run `node scripts/sync-env.js` so `NEXT_PUBLIC_*` goes to `frontend/.env.local`.
3. **Build frontend** – `cd frontend && npm run build` (reads env at build time).

---

## Frontend Behavior

- **API calls**: Use relative `/api/...` → Next.js rewrites proxy to `NEXT_PUBLIC_API_URL`.
- **WebSocket**: Connects to `NEXT_PUBLIC_API_URL` (or same origin if unset and not localhost).
- **Uploads**: `/uploads/...` proxied to backend.

---

## Backend Behavior

- **CORS**: Allows `FRONTEND_URL`.
- **Socket.IO**: Allows origin `FRONTEND_URL`.

---

## Common VPS Setups

### Setup A: Same domain, reverse proxy

- Frontend: `https://paperxtrade.xyz` (Next.js on port **3003** — port 3000 used by another app)
- Backend: `https://paperxtrade.xyz/api` and `/socket.io` proxied to backend :4003

```env
FRONTEND_URL=https://yourdomain.com
NEXT_PUBLIC_API_URL=https://yourdomain.com
```

Nginx routes `/api` and `/socket.io` to backend.

### Setup B: Separate subdomains

- Frontend: `https://app.yourdomain.com`
- Backend: `https://api.yourdomain.com`

```env
FRONTEND_URL=https://app.yourdomain.com
NEXT_PUBLIC_API_URL=https://api.yourdomain.com
```

### Setup C: Same machine, different ports

- Frontend: `https://yourdomain.com` (port 443 → Next.js)
- Backend: `https://paperxtrade.xyz` with `/api` and `/socket.io` proxied to `localhost:4003`

```env
FRONTEND_URL=https://yourdomain.com
NEXT_PUBLIC_API_URL=https://yourdomain.com
```

Nginx must proxy `/api` and `/socket.io` to the backend.

---

## Nginx Example (Same Machine)

```nginx
server {
    listen 443 ssl;
    server_name yourdomain.com;

    # Frontend
    location / {
        proxy_pass http://127.0.0.1:3003;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
    }

    # Backend API
    location /api/ {
        proxy_pass http://127.0.0.1:4003;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    # Socket.IO
    location /socket.io/ {
        proxy_pass http://127.0.0.1:4003;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
    }

    # Uploads
    location /uploads/ {
        proxy_pass http://127.0.0.1:4003;
    }
}
```

---

## FD Payout Cron (standalone)

The FD profit payout runs as a **separate process** so it is not affected by backend/Kite issues (e.g. token expiry). Run it independently:

```bash
# From backend directory
npm run fd-payout-cron
# Or
node scripts/fd-payout-cron.js
```

**PM2 example** (run backend + FD cron as two processes):

```bash
pm2 start src/index.js --name backend
pm2 start scripts/fd-payout-cron.js --name fd-payout-cron
```

The FD cron only needs MySQL (same `.env`). No Kite, Express, or Socket.IO.

---

## Kite / Tick Service (isolated)

The Kite tick service runs in a **separate process** from the main backend. When the Kite token expires at 6 AM IST (or the Kite library crashes), only the tick worker dies — the **main backend stays up**. Your site (login, wallet, FD, orders, etc.) keeps working; only live prices stop updating.

The tick worker is auto-started when admin clicks "Start Tick Service" in Settings. No separate deploy step.

---

## Checklist Before Going Live

- [ ] `FRONTEND_URL` = exact frontend URL (with https)
- [ ] `NEXT_PUBLIC_API_URL` = backend URL (with https)
- [ ] Ran `node scripts/sync-env.js` before frontend build
- [ ] Backend CORS accepts `FRONTEND_URL`
- [ ] Nginx (or proxy) routes `/api` and `/socket.io` to backend
- [ ] MySQL reachable from backend
- [ ] `JWT_SECRET` changed from default
- [ ] FD payout cron running as separate process (`npm run fd-payout-cron` or PM2)
