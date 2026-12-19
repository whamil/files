# CampDalisan

CampDalisan is a Node.js PWA for accommodation bookings, customer accounts, shopping orders, administration, email notifications, and optional Google Sheets booking sync.

## Production requirements

- Node.js 20 or newer
- HTTPS reverse proxy or a hosting platform that terminates TLS
- A persistent writable disk for `DB_PATH`
- SMTP credentials if registration, verification, password reset, or notifications are enabled
- A Google service account only if Google Sheets sync is enabled

## Configure

Copy `.env.example` to `.env` for local development. In production, configure the same values through the host's secret manager; never upload `.env`.

Required in production:

- `NODE_ENV=production`
- `SESSION_SECRET`: at least 32 random characters
- `APP_BASE_URL`: public HTTPS origin, without a trailing slash
- `DB_PATH`: path on a persistent disk, such as `/data/campdalisan.db`

Optional integrations are documented in `.env.example`.

## Run

```sh
npm ci
npm test
npm start
```

Health check: `GET /api/health`

## Docker

```sh
docker build -t campdalisan .
docker run --env-file .env -p 3000:3000 -v campdalisan-data:/data campdalisan
```

Set `DB_PATH=/data/campdalisan.db` when using that volume.

## First administrator

Set a long, temporary `ADMIN_SETUP_TOKEN`, start the application, and complete `/admin-setup`. Remove the token after the administrator has been created.

## Deployment checklist

1. Run `npm ci` and `npm test` from a clean checkout.
2. Use a persistent disk and back up the database file regularly.
3. Set the production URL and a strong session secret.
4. Configure SMTP and test verification and password-reset delivery.
5. If enabled, share `campdalisan_bookings` with the Google service account and test a manual sync.
6. Confirm `/api/health` returns `{ "status": "ok" }`.
7. Remove `ADMIN_SETUP_TOKEN` after initial setup.

The built-in persistent session store is designed for a single application instance. Use one instance unless session storage is migrated to a shared database.
