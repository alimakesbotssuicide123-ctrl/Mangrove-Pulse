# Mangrove Pulse Deployment & Production Requirements

## 1. Environment Variables

Configure these variables in your runtime environment (never commit real secrets):

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Recommended | Server-side key for `/api/analyze-report` and `/api/explain-zone`. If absent or failing, the app serves labeled fallback guides (never marked AI-verified). |
| `ADMIN_USERNAME` | Required for login | Single bootstrap admin username created on startup. |
| `ADMIN_PASSWORD` | Required for login | Password for the bootstrap admin account (scrypt-hashed on disk). |
| `TOKEN_SECRET` | Required for login | Secret used to HMAC-sign session tokens and assessment tokens. Must be at least 32 random bytes in production. |
| `PORT` | Optional | HTTP port (default `3000`). |
| `STORAGE_BACKEND` | Optional | Defaults to `json` (`JsonFileStore`). Any external backend requires plugging a database adapter into `src/server/storage.ts`. |
| `DATA_DIR` | Optional | Overrides the directory used by `JsonFileStore` (default `./data`). |

## 2. Tracked Zone Data (`src/data/zones.json`)

An earlier `.gitignore` entry (`data/`) was unanchored and inadvertently ignored `src/data/zones.json` in Git. This has been corrected to `/data/` so:
- `src/data/zones.json` (6 simulated Al Dhafra zones with `"provenance": "simulated"`) is tracked and deployed with the repository.
- Runtime `/data/` files (`reports.json`, `users.json`, `demo-sessions.json`, `revoked-sessions.json`) remain ignored.

If `src/data/zones.json` is missing or fails strict schema validation at startup or request time, `GET /api/demo/zones` logs the validation error and returns HTTP `500` instead of silently serving an empty array.

## 3. Data Privacy: Public vs. Staff Report Fields

`GET /api/reports` returns redacted records to unauthenticated callers and full records only to authenticated staff/admin users.

| Field | Public (`GET /api/reports` signed out) | Staff / Admin (authenticated) |
| --- | --- | --- |
| `id`, `issueType`, `createdAt`, `zoneId`, `zoneName`, `zoneNameAr` | Included | Included |
| `status` (`open`, `responding`, `cleared`) | Included | Included |
| `responderCount` | Included (count only) | Included |
| `verificationStatus` (`unverified`, `verified`, `false_alarm`) | Included | Included |
| `assessment` (`issue`, `severity`, `summary`, `suggestedAction`) | Included (server-verified Gemini or canonical fallback; never client-injected) | Included |
| `assessmentSource` (`gemini` \| `fallback`), `usedFallback` | Included | Included |
| `location.lat`, `location.lng` | **Redacted** (`coordinatesRedacted: true`) | Included |
| `location.label` | Zone name or `"Coordinates withheld"` if raw GPS | Included |
| `photoDataUrl` | **Redacted** (`photoRedacted: true`) | Included (also via `GET /api/reports/:id/photo`) |
| `note` (visitor free text) | **Redacted** (`noteRedacted: boolean`) | Included |
| `responders`, `clearedBy`, `clearNote`, `verifiedBy`, `verifiedAt` | **Redacted** | Included |

## 4. Persistence Architecture & Production Limitations

The current repository includes `PulseStore` (`src/server/storage.ts`) with a single built-in implementation: `JsonFileStore`.

`JsonFileStore` hardens single-node local persistence via:
- Per-collection async mutex queues to serialize concurrent writes.
- Atomic write-to-temp + `fsync` + `rename` with unique UUID temp filenames and `0o600` permissions.
- Quarantine backups (`.corrupt-<timestamp>-<id>`) on malformed JSON instead of silently overwriting data.

**Important Limitation — Not Multi-Instance Production Ready:**
Because this runtime has no external database credentials or drivers installed, `JsonFileStore` writes to the local container filesystem. On ephemeral or auto-scaled platforms (such as Cloud Run, Render, Fly.io, or Kubernetes with multiple replicas):
- Local files can be lost on container restart or redeployment.
- Separate instances will **not** share reports, user accounts, Demo Mode toggles, or revoked sessions.
- For production deployment, implement a `PulseStore` adapter backed by a durable managed database (e.g., PostgreSQL or Firestore) with persistent object storage for report photos, and wire it into `createPulseStore()`.

## 5. Runtime / Build Commands

- Development: `npm run dev` (`tsx server.ts`)
- Type check: `npm run lint` (`tsc --noEmit`)
- Client build: `npm run build` (`vite build`)
- Production server: `npm start` (`node server.ts` — requires Node 22+ TypeScript type-stripping support or switching `start` to `tsx server.ts` / compiled JS if targeting older Node runtimes).
- Tests: `npx --yes tsx --test src/lib/aiSchema.test.ts src/lib/reportUtils.test.ts src/lib/zoneRisk.test.ts src/server/auth.test.ts src/server/store.test.ts`

## 6. Known Trade-Offs

- **Bearer token in `sessionStorage`**: The web client stores the signed Bearer token in `window.sessionStorage` (tab-scoped and cleared on logout). This avoids third-party cookie issues in embedded frames and lets Demo Mode survive page refreshes, but an XSS vulnerability could read the token. Production deployments behind a dedicated origin should consider migrating to `HttpOnly; Secure; SameSite=Lax` cookies with CSRF protection.
- **In-memory IP rate limiting**: Rate limiters (`createIpRateLimiter`) are per-process and bounded in memory. Multi-instance production deployments should enforce rate limiting at the API gateway/load balancer or in Redis.
