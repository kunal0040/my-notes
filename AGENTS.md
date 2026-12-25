# AGENTS.md — Notepad PWA

## Architecture Overview
**Notepad** is an offline-first, cross-device personal notepad Progressive Web App with a clean, minimalist paper-sheet interface.

- **Frontend (`/public`)**: Zero-dependency Vanilla HTML5, CSS3, and ES Modules (`app.js`, `db.js`, `sync.js`, `editor.js`, `crypto.js`, `backup.js`, `service-worker.js`).
- **Backend (`/functions/api`)**: Cloudflare Pages Functions (`_middleware.js`, `sync.js`, `health.js`) backed by Cloudflare D1 (`notepad-db`).
- **Database Schema (`/migrations/0001_init.sql`)**: Single `entries` table with UTC ISO-8601 timestamps (`created_at`, `updated_at`, `deleted_at`) and an index on `updated_at` for efficient incremental sync.

## Offline-First & Sync Rules
1. **IndexedDB is the Source of Truth**:
   - All reads and writes in the UI operate directly against IndexedDB (`notepad-db`), using two primary object stores: `entries` and `sync_queue`, plus `meta` for `last_synced_at`.
   - Every create, edit (debounced 400ms), or soft-delete (`deleted_at` tombstone) writes to `entries` immediately and enqueues the mutation in `sync_queue`.
2. **Cache-First App Shell**:
   - `public/service-worker.js` caches all static shell assets (`/` , CSS, JS modules, `manifest.json`, icons) on install and serves them Cache-First so the app launches and functions 100% offline.
   - `/api/*` routes are strictly Network-Only and never cached by the Service Worker.
3. **Bidirectional Last-Write-Wins (LWW) Sync**:
   - `sync.js` triggers on app load, `window` `online` event, manual "Sync Now" / `Cmd/Ctrl+S`, and every 30 seconds while online.
   - Local mutations in `sync_queue` are pushed to `POST /api/sync`.
   - The server applies LWW (`excluded.updated_at > entries.updated_at`) and returns all remote rows modified since `last_synced_at`.
   - Deletions use soft-delete tombstones (`deleted_at`) so deletions propagate across devices.
4. **Security**:
   - **Local App Lock**: Optional 4–6 digit PIN hashed with SHA-256 (`crypto.subtle.digest`) in the browser; auto-locks on tab hide or inactivity.
   - **User Auth & E2EE**: Email + Password login backed by PBKDF2-SHA256 + HMAC-SHA256 session tokens, with client-side AES-256-GCM end-to-end encryption before syncing to D1.

## Wrangler & Cloudflare Deployment Commands
```bash
# 1. Authenticate Wrangler with the target Cloudflare account
npx wrangler logout
npx wrangler login

# 2. Create the D1 database (update database_id in wrangler.jsonc)
npx wrangler d1 create notepad-db

# 3. Apply SQL migration locally and remotely
npx wrangler d1 migrations apply notepad-db --local
npx wrangler d1 migrations apply notepad-db --remote

# 4. Run locally with Pages dev server
npx wrangler pages dev --port 8788

# 5. Create the Pages project (first time) and set the SYNC_TOKEN_HASH secret
npx wrangler pages project create my-notes --production-branch=main
npx wrangler pages secret put SYNC_TOKEN_HASH --project-name=my-notes

# 6. Deploy to Cloudflare Pages
npx wrangler pages deploy ./public --project-name=my-notes
```
