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
| `TRUST_PROXY` | Optional | Reverse-proxy trust for `req.ip` and IP rate limiters. Defaults to `false` (ignores `X-Forwarded-For`). Accepts `false`, `true`, a non-negative integer hop count (e.g. `1`), or comma-separated IPs, CIDR subnets, or `loopback`/`linklocal`/`uniquelocal`. Invalid values fail startup immediately. |
| `PRIVACY_CONTACT_EMAIL` | Recommended before launch | Contact email displayed on the bilingual Privacy Policy page. If unset or invalid, the UI hides any email link and explicitly notes that a contact channel must be configured (never fabricates an address). |

> **Reverse-proxy guidance:** Leave `TRUST_PROXY=false` for direct local runs so callers cannot spoof `X-Forwarded-For` to bypass rate limits. Behind a single reverse proxy/load balancer, set `TRUST_PROXY=1`. Behind known internal proxies, prefer explicit IP/CIDR allowlists (e.g., `TRUST_PROXY=10.0.0.0/8,172.16.0.0/12` or `TRUST_PROXY=loopback`). Avoid `TRUST_PROXY=true` unless direct untrusted traffic to the Node process is blocked at the network layer.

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

- **Development**: `npm run dev` (`tsx server.ts`)
- **Tests**: `npm test` (runs all unit and integration tests via `tsx --test`)
- **Type check**: `npm run lint` (`tsc --noEmit`)
- **Client build**: `npm run build` (`vite build`)
- **Production server**: `npm start` (`node server.ts` — requires Node 22+ TypeScript type-stripping support or switching `start` to `tsx server.ts` / compiled JS if targeting older Node runtimes).
- **CI**: `.github/workflows/ci.yml` runs reproducible install (`bun install --frozen-lockfile`), `npm test`, `npm run lint`, and `npm run build` on `push` and `pull_request` using Node 22.

## 6. Image Decoding, Privacy Screening & Known Trade-Offs

- **Server-side image normalization (`sharp`)**: Both `/api/analyze-report` and `/api/reports` decode submitted JPEG/PNG/WebP images with `sharp` (`limitInputPixels: 25_000_000`, max `8192×8192`, `failOn: 'error'`), reject malformed/truncated/animated/mismatched files, apply EXIF orientation (`.rotate()`), strip EXIF/GPS/XMP/IPTC/ICC metadata, re-encode deterministically within the `1.5 MB` decoded limit, and bind the SHA-256 `photoHash` in `assessmentToken` to the normalized bytes.
- **Unicode & Arabic privacy screening**: Public location labels and AI assessments normalize Arabic-Indic (`٠–٩`), Eastern Arabic-Indic (`۰–۹`), fullwidth digits, Arabic punctuation, primes, dashes, and invisible bidi/zero-width marks before screening for coordinates, phones, URLs, emails, addresses, and UAE-style vehicle plates (English & Arabic). Safe Arabic environmental descriptions remain allowed.
- **Bearer token in `sessionStorage`**: The web client stores the signed Bearer token in `window.sessionStorage` (tab-scoped and cleared on logout). This avoids third-party cookie issues in embedded frames and lets Demo Mode survive page refreshes, but an XSS vulnerability could read the token. Production deployments behind a dedicated origin should consider migrating to `HttpOnly; Secure; SameSite=Lax` cookies with CSRF protection.
- **In-memory IP rate limiting**: Rate limiters (`createIpRateLimiter`) are per-process and bounded in memory. Multi-instance production deployments should enforce rate limiting at the API gateway/load balancer or in Redis.

## 7. Privacy, Data Protection & Responsible AI Deployment Requirements

- **Not certified**: Mangrove Pulse is a conservation-support prototype designed with privacy and responsible-data-handling principles in mind, referencing UAE Federal Decree-Law No. 45 of 2021 (PDPL) and Federal Decree by Law No. 26 of 2025 Regarding Child Digital Safety. It has **not** been independently certified for legal compliance.
- **Data sent to Gemini**: `/api/analyze-report` sends only the EXIF-stripped normalized image, `issueType`, and `language` (with `store: false`). Private notes, manual location labels, GPS coordinates, names, emails, and phone numbers are never sent to Gemini.
- **Cross-border processing**: The development preview runs on `europe-west2.run.app` (outside the UAE), and neither UAE data residency nor Gemini's exact processing region/provider retention guarantees can be verified from this codebase.
- **Retention & encryption gaps**: Reports have **no automatic expiry/deletion schedule** and **no application-level encryption at rest**. Configure a formal retention schedule, durable encrypted storage, and `PRIVACY_CONTACT_EMAIL` before public deployment.
- **Child safety / age assurance**: Submissions containing personal data of children under 13 are prohibited until a verifiable caregiver-consent and withdrawal workflow is implemented. A self-declaration checkbox is **not** verifiable age assurance.
- **Manual admin data rights**: Users receive a Report Reference ID on confirmation. Authorised administrators can search by ID/zone/location/note in the Admin dashboard to edit/redact `note` and `location.label`, clear exact GPS coordinates (`PATCH /api/reports/:id`), or permanently delete a report and its photo (`DELETE /api/reports/:id`). Requests are not automated self-service.


