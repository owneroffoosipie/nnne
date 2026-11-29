# Logo & Branding

Default app name: **Trade baazar** — change once in `frontend/src/lib/branding.js` and `backend/src/lib/branding.js`.

## App logo (navbar, login, etc.)

**Where to change:** Admin panel → **Settings** (`/admin/settings`)

- Upload your logo via the "App logo" field
- Files are stored in `backend/uploads/logos/`
- Supported: PNG, JPG, SVG (max 4 MB)
- The logo appears in the header, login, signup, and all dashboard pages

## PWA icons (home screen, install prompt)

**Where to place:**
- `frontend/public/logo.png` — used by `manifest.json` (192×192 and 512×512)
- Or add `icon-192.png` / `icon-512.png` and update `manifest.json`

Replace these files to change the app icon when users install the PWA.

## App name

**Where to change:**
- **Admin panel → Settings** → "App name" field (runtime UI)
- **Code defaults:** `frontend/src/lib/branding.js`, `backend/src/lib/branding.js`
- **PWA:** `frontend/public/manifest.json` (rebuild after edit)

After code changes: `npm run sync-env && cd frontend && npm run build`

On an existing database:
```sql
UPDATE app_settings SET value = 'Trade baazar' WHERE `key` = 'app_name';
```
