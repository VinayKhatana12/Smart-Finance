# Production deployment guide

This project deploys as **two services + one database**:

| Piece | Provider (recommended) | Notes |
| --- | --- | --- |
| React SPA + PWA | **Vercel** | `vercel.json` (root) and `client/vercel.json` included (SPA rewrites, PWA headers) |
| Express API | **Render** | `render.yaml` blueprint included (free-tier ready, build, startup migrate, auto-seeded categories, health check) |
| PostgreSQL | **Neon / Supabase / Render Postgres** | any managed Postgres reachable over TLS |

The same API serves the web app and the Android app. Everything below assumes the
frontend and API live on **different origins** (the normal Vercel + Render setup).

## 0. Prerequisites

- GitHub repo pushed (this one).
- Vercel + Render accounts (free tiers work).
- A managed PostgreSQL URL, e.g. `postgres://user:pass@host/db?sslmode=require`.

## 1. Database

1. Create a PostgreSQL instance and copy the connection string.
2. If the provider offers connection pooling (Neon, Supabase, Render pooler), append
   the pooled endpoint to `DATABASE_URL` and add `?pgbouncer=true&connection_limit=10`
   — Prisma works through PgBouncer in transaction mode.

## 2. API on Render

1. Render dashboard → **New → Blueprint** → select this repository. `render.yaml`
   pre-configures:
   - `rootDir: server`
   - `plan: free`
   - `buildCommand: npm ci --include=dev && npx prisma generate && npm run build`
   - `startCommand: npm run start:prod` (`npx prisma migrate deploy && node dist/server.js`)
   - Health check: `GET /api/v1/health` → 200 with `db: "connected"`
   - System categories (14 default income/expense categories) are seeded idempotently on startup automatically.
2. Set the prompted environment variables:
   - `DATABASE_URL` — the pooled Postgres URL
   - `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` — two **different** random 48+ char
     strings (Render auto-generates them)
   - `CLIENT_ORIGIN` — `https://<your-app>.vercel.app,https://*.vercel.app,https://localhost`
     (supports comma-separated origins and `*` subdomain wildcards; `https://localhost` is the Capacitor Android WebView origin)
   - `CLIENT_URL` — primary web URL for password-reset links, e.g. `https://<your-app>.vercel.app`
   - `COOKIE_SAMESITE=none` — required for cross-site cookies; HTTPS is enforced
   - `NODE_ENV=production`
3. Deploy. Startup runs `prisma migrate deploy`, creates all tables, and ensures the 14 system categories exist.
4. (Optional) create the local demo user once against production if desired:
   `DATABASE_URL=<prod-url> npm run db:seed --prefix server`.

## 3. Frontend on Vercel

1. Vercel → **Add New → Project** → import the repository.
   - Works out-of-the-box with the repository root (`vercel.json` builds `client/` into `client/dist`), **or** if you set **Root Directory** to `client` (`client/vercel.json`).
2. Add environment variable:
   - `VITE_API_URL=https://<your-api>.onrender.com` (no trailing slash needed, though trailing slashes are also stripped safely)
3. Deploy. The PWA manifest (`/manifest.webmanifest`), service worker (`/sw.js`), and icons are emitted and served with `no-cache` manifest/SW headers so the app is installable on Windows, macOS, Linux, Android, and iPhone/iPad.

> **Optional same-origin proxy for iOS Safari:** Safari on iOS/iPadOS blocks cross-site `SameSite=None` cookies under strict ITP when Vercel and Render have different domains. To make auth cookies first-party on iOS Safari too, either put both behind your own custom domain (`app.example.com` + `api.example.com` or `/api` proxy) or add a Vercel rewrite `{"source": "/api/:path*", "destination": "https://<your-api>.onrender.com/api/:path*"}` above the catch-all rewrite in `vercel.json` and leave `VITE_API_URL` unset.

## 4. Android app against production

1. `client/.env.capacitor` → `VITE_API_URL=https://<api>.onrender.com` (HTTPS mandatory).
2. `npm run build:android && npx cap sync android`
3. `cd android && gradlew assembleRelease` (signed via `keystore.properties`) —
   the APK installs and talks to the deployed API; cookies need `SameSite=None`,
   which the deployed backend already sets.

## 5. Post-deploy checks

- `GET https://<api>.onrender.com/api/v1/health` → `{"status":"ok","db":"connected"}`
- Register → login → dashboard from the Vercel origin (CORS + `SameSite=None` cookies) and verify categories appear immediately.
- Click **Install app** (or browser install icon) on desktop, Android, and iPhone/iPad Safari.
- Offline transaction → banner shows pending → online → Sync now → row appears on the server (verified once per `clientRequestId`).

## Production environment variables (API)

| Variable | Required | Notes |
| --- | --- | --- |
| `NODE_ENV` | ✔ | `production` — enables secure cookies, safe error messages |
| `DATABASE_URL` | ✔ | pooled Postgres URL |
| `JWT_ACCESS_SECRET` | ✔ | 32+ chars, random |
| `JWT_REFRESH_SECRET` | ✔ | 32+ chars, **different** from the access secret |
| `CLIENT_ORIGIN` | ✔ | comma-separated origins (supports `*` wildcards) incl. `https://localhost` |
| `CLIENT_URL` | — | primary frontend URL used for password-reset links (falls back to first non-wildcard `CLIENT_ORIGIN`) |
| `COOKIE_SAMESITE` | ✔ (Vercel/Android) | `none` |
| `COOKIE_SECURE` | — | `auto` (default: `true` in production) |
| `SERVE_CLIENT` | — | `false` on Render + Vercel split; `true` for single-server hosting |
| `PORT` | — | Render injects it; defaults to `4000` locally |
| `AI_API_KEY` | ✗ | enables LLM refinement in the assistant |

## Production hardening already in place

- Access tokens 15 min, refresh 7 days with rotation + reuse detection (family revocation).
- Refresh tokens stored HMAC-keyed with `JWT_REFRESH_SECRET`; reset tokens too.
- Cookies: HttpOnly, `Secure` in production, SameSite configurable.
- CSRF double-submit with timing-safe compare on every mutation.
- Rate limiting on credential endpoints (50 / 15 min per IP).
- Centralized error handler — safe messages, no stack traces in production, Prisma
  error codes mapped, ownership enforced on every query.
- Graceful shutdown on SIGINT/SIGTERM; `/api/v1/health` for Render health checks.
