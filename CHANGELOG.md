# CivicPulse Implementation Changelog

This repository is built and committed incrementally so every feature milestone is tracked step by step.

## Step 0 — Baseline Project
- React + Vite + Tailwind CSS frontend (`client/`) and Node.js + Express backend (`server/`).
- Email + Password + 6-digit Email OTP authentication for Citizens and Admin login.
- Citizen Grievance Dashboard, 111+ Civic Issues catalog, Live Geotagging Camera, Leaflet GIS Map, and Admin Command Center with Before/After resolution proof.

## Step 1 — 3-Way Citizen Authentication (Email, Google, DigiLocker) & Persistent Storage
- **3-Way Auth on Entry**: Citizens can sign in or sign up using **Email (OTP)**, **Google**, or **DigiLocker** (`LoginPage.jsx`, `AuthContext.jsx`, `api.js`).
- **Backend OAuth Endpoints** (`server/index.js`):
  - `GET /api/auth/providers` — reports `live` vs `sandbox` mode for Email, Google, and DigiLocker.
  - `POST /api/auth/oauth/google` & `GET /api/auth/google` (+ `/callback`) — Google Sign-In / auto-registration.
  - `POST /api/auth/oauth/digilocker` & `GET /api/auth/digilocker` (+ `/callback`) — DigiLocker / MeriPehchaan citizen verification.
- **Persistent JSON Storage** (`server/db.js`): `initData()` now seeds `users.json` and `complaints.json` only if missing, preserving registered users and complaints across server restarts.

## Step 2 — Relational SQLite Database (`civicpulse.db`)
- **Database Engine** (`server/db.js`): Replaced flat JSON file read/write operations with a relational SQLite database (`server/data/civicpulse.db`) powered by Node's built-in `node:sqlite` (`DatabaseSync`) with WAL mode and foreign keys enabled.
- **Normalized Schema**:
  - `users` — citizen & admin accounts, `auth_provider` (`local`, `google`, `digilocker`), `provider_id`, and `digilocker_verified`.
  - `otps` — 6-digit email verification & password-reset OTPs with expiry timestamps.
  - `complaints` — civic grievances with GPS coordinates, department, severity, status, and resolution proof fields.
  - `complaint_timeline` — ordered audit trail linked via foreign key to `complaints(id)`.
- **Auto-Migration**: Automatically imports existing `users.json` / `complaints.json` (or default seed data) on first startup if the database is empty.
- **Health Endpoint**: `GET /api/health` now reports the live SQLite engine and row counts.

## Step 3 — Supabase PostgreSQL Integration & Verification Audit Logs
- **Dual-Driver Persistence** (`server/db.js`):
  - Connects to **Supabase PostgreSQL** (`pg.Pool` with SSL) automatically whenever `DATABASE_URL` is configured in `server/.env`.
  - Falls back to local **SQLite** (`server/data/civicpulse.db`) when `DATABASE_URL` is not set.
- **Auto-Provisioned Schema**: Automatically creates `users`, `otps`, `complaints`, `complaint_timeline`, and `auth_verification_logs` in Supabase and seeds initial Admin/Citizen & sample complaints on first boot.
- **Auth Verification Audit Trail** (`auth_verification_logs`): Logs every login, registration, and password reset with provider (`password`, `email_otp`, `google_oauth`, `digilocker_kyc`) and mode (`live` vs `sandbox`).

## Step 4 — Admin User Directory, Verification Logs & Ward Selector
- **Admin Endpoints** (`server/index.js`, `server/db.js`):
  - `GET /api/admin/users` — returns all registered citizens/officers from Supabase (`authProvider`, `digilockerVerified`, `ward`, `phone`, `createdAt`).
  - `GET /api/admin/verification-logs` — returns recent `auth_verification_logs` audit entries.
- **Admin Portal Directory Tab** (`AdminPortal.jsx`, `api.js`): Added **Registered Users & Auth Logs** view alongside the Grievances Queue so admins can inspect live Supabase user accounts and verification proofs.
- **Complaint Ward Selection** (`ReportIssueModal.jsx`): Citizens now select their Municipal Ward from `CITY_WARDS` when reporting an issue so admin ward filtering works accurately.

## Step 5 — Regional Geo-Sharding, Post-Login Location Gate & Paginated Queries
- **Regional Sharding Router** (`server/sharding.js`): Partitions complaints across 5 geographic shards (`shard_west`, `shard_south`, `shard_north`, `shard_east`, `shard_central`) with consistent node selection (`X-CivicPulse-Shard`, `X-CivicPulse-Node`) so Gujarat and Bengaluru/Karnataka grievances are strictly isolated.
- **Database Partitioning & Indexes** (`server/db.js`): Added `shard_id`, `state`, `city`, and composite index `idx_complaints_shard_status` on `(shard_id, status, created_at DESC)` plus bounding-box/Haversine radius filtering and `limit`/`offset` pagination.
- **Post-Login Location Gate** (`LocationContext.jsx`, `LocationGateModal.jsx`, `Navbar.jsx`, `App.jsx`): Requests GPS permission right after login (with city/state preset fallback) and scopes all dashboard, map, and complaint queries to the active regional shard.

## Step 6 — Caching, Gzip Compression, Rate Limiting & Load-Balancing Telemetry
- **System Design Middleware** (`server/systemDesign.js`, `server/index.js`):
  - **LRU + TTL Response Cache**: Caches `GET /api/complaints`, `/api/stats`, and `/api/issues` (`X-Cache: HIT|MISS`) with automatic invalidation on writes.
  - **Sliding-Window Rate Limiter**: Protects `/api/*` from spikes (`180 req/min/IP`, `X-RateLimit-*` headers).
  - **Gzip Compression**: Compresses JSON responses > 1 KB using Node's `zlib.gzipSync`.
- **Admin Telemetry** (`GET /api/admin/system-metrics`, `AdminPortal.jsx`): Displays live cache hit rate, average API latency, database engine, and regional shard counts.

## Step 7 — Nearest Government Office Auto-Routing & Alerting
- **Regional Government Office Directory** (`server/data/governmentOffices.json`): Stores municipal offices across Gujarat, Maharashtra, Karnataka, Delhi, West Bengal, and MP with coordinates, departments, emails, and phones.
- **Proximity & Department Matcher** (`findNearestOffice` in `server/sharding.js`, `GET /api/offices`): Uses Haversine distance within the active shard to locate the nearest office handling the issue's department.
- **Automatic Alert & Persistence**: On `POST /api/complaints`, routes the grievance to the nearest office (`routed_office` in Supabase), logs the alert dispatch, and displays the routed office in `ComplaintDetailsModal.jsx` and toast notifications.

## Step 8 — Uber H3 Hexagonal Spatial Indexing & Meter-Level Office Alerts
- **Uber H3 Grid (`h3-js`)** (`server/sharding.js`): Uses `latLngToCell` (Res 7 & Res 9) and `gridDisk` k-ring expansion to locate the nearest municipal office within hexagonal neighborhoods.
- **Meter-Level Distance, Bearing & Office GPS** (`server/index.js`): Computes exact `distanceMeters`, compass direction (`bearingFromOffice`), `officeLatitude`/`officeLongitude`, H3 cell IDs, and Google Maps link, sending them in the office alert email/log and displaying them in `ComplaintDetailsModal.jsx`.

## Step 9 — Crisis Impact Zones & Priority Color Heatmap on GIS Map
- **Priority & Crowd-Impact Map Zones** (`InteractiveMap.jsx`, `App.jsx`, `AdminPortal.jsx`):
  - **Red (`450m`, pulsing)**: Critical Crisis / Multi-complaint Cluster Hotspot (2+ nearby active reports) — solve fast.
  - **Orange (`300m`)**: High Priority urgent issues.
  - **Yellow (`200m`)**: Medium Priority issues.
  - **Blue (`120m`)**: Low Priority routine issues.
  - **Green (`80m`)**: Resolved & Verified complaints.
  - **Slate (`60m`)**: Closed / Rejected complaints.

## Step 11 — UI & UX Spacing, Alignment & Tab Separation Polish
- **Navbar** (`Navbar.jsx`): Fixed crowded header alignment, refined responsive subtitle visibility, and cleaned up the region switcher pill.
- **LoginPage** (`LoginPage.jsx`): Widened auth card (`max-w-lg`) and increased internal padding/spacing so 3-way auth buttons and forms breathe cleanly.
- **AdminPortal** (`AdminPortal.jsx`): Separated **Grievances Queue**, **Registered Citizens**, and **System & Auth Logs** into 3 dedicated tabs instead of mixing telemetry with user tables.
- **CitizenDashboard** (`CitizenDashboard.jsx`): Improved card grid gap and spacing.

## Step 12 — Strict Approved Demo Allowlist (Email, Google & DigiLocker)
- **Removed Fake/Arbitrary Sign-Ups** (`server/index.js`, `server/db.js`, `LoginPage.jsx`):
  - Seeded fixed verified demo accounts for **Email** (`citizen@example.com` / `Citizen@123`, `admin@civicpulse.gov` / `Admin@123`), **Google** (`aarav.mehta@gmail.com` / `Google@123`), and **DigiLocker** (`DL-9820012345` / `Digi@123`).
  - Disabled open registration (`403`) and enforced password/PIN verification on Google and DigiLocker logins (`401` on any fake/unrecognized ID, email, or wrong password/PIN, logged in `auth_verification_logs`).

## Step 13 — Official Indian Government Portal (GIGW / CPGRAMS) UI & Wording
- **Clean Sovereign Navy & Light Surface Theme** (`LoginPage.jsx`, `Navbar.jsx`, `CitizenDashboard.jsx`, `AdminPortal.jsx`): Replaced dark glowing AI-style gradients with clean off-white/slate surfaces (`#F1F5F9`), high-contrast white cards, Sovereign Navy (`#0F2D52`) headers, and official Tricolor (`#FF9933`, `#FFFFFF`, `#138808`) accent ribbons aligned with NIC GIGW / CPGRAMS guidelines.
- **Official Citizen-Friendly Wording** (`LocationGateModal.jsx`): Replaced developer jargon ("Regional Shard", `shard_west`) with official municipal wording ("Select Your City / Municipal Jurisdiction", "Detect My Current Location (GPS)", "West Municipal Zone").

## Step 14–17 — Area Isolation, Area Office Alerts, Anti-Spam & Documentation
- Scoped Admin Registered Citizens (`GET /api/admin/users?shardId=...`) by regional shard.
- Added persistent `office_notifications` table + Admin **Area Office Alerts** tab (`Step 15`).
- Added 5-min submission cooldown (`429`), 5/day & 10-open caps, 100m/50m duplicate checks (`409`), and GPS/payload validation (`Step 16`).

## Step 18 — Repo Hygiene, Modular Architecture & Dockerization
- Untracked `client/dist/` and added `.dockerignore` files across root, `server/`, and `client/`.
- Refactored backend into `server/src/` (`config/`, `db/`, `middleware/`, `services/`, `routes/`, `jobs/`) with full Postgres + SQLite parity, and split `AdminPortal.jsx` and `LoginPage.jsx`.
- Added `server/Dockerfile`, `client/Dockerfile`, `client/nginx.conf`, and `docker-compose.yml`.

## Step 19 — Multi-Tenancy, Rotating JWT + RBAC & DPDP Compliance
- Added `organizations`, `refresh_tokens`, and `audit_logs` tables, `DEMO_MODE` toggle, `helmet`, `cookie-parser`, `zod`, 15m/7d rotating refresh tokens, and DPDP `GET /api/me/data-export` + `DELETE /api/me/account`.

## Step 20 — Pluggable Object Storage & Privacy-Safe Image Processing
- Added `multer.memoryStorage()`, `sharp` `.rotate()` + `.resize()` + WebP EXIF stripping (`imageProcessor.js`), and S3/R2/local `StorageService`.

## Step 21 — AI Vision Triage, Privacy Redaction & Crowd-Upvote Deduplication
- Added `aiTriageService.js` (Gemini Vision + local `sharp` heuristic fallback), clamped Gaussian blur redactions, and `POST /api/complaints/:id/support` priority boosting.

## Step 22 — Field Worker Portal & ≤50m Geofenced Proof-of-Resolution
- Seeded demo field workers (`worker.west@civicpulse.gov`, `worker.south@civicpulse.gov`), built `FieldWorkerPortal.jsx` with `liveOnly` camera, enforced `RESOLUTION_GEOFENCE_METERS=50`, and added Citizen 48h Confirm/Reopen verification loop.

## Step 23 — SLA Escalation Worker, Unified Notifications, WhatsApp Bot & Offline PWA Sync
- Added 5-min `node-cron` SLA escalation & 48h auto-resolve worker (`slaWorker.js`), `user_notifications` + Navbar bell + Web Push, WhatsApp webhook + `simulateWhatsApp.js` + PII-safe `GET /api/public/track/:id`, and IndexedDB `offlineQueue.js` + Service Worker (`sw.js`).

## Step 24 — Automated E2E Test Suite & Complete Documentation
- Added `vitest` + `supertest` E2E test suite (`server/tests/civicpulse.e2e.test.js`) running against an isolated temporary SQLite database, plus updated `README.md`, `CHANGELOG.md`, and `HOW_TO_RUN.txt`.

## Step 25 — Hybrid Multi-Shard SHA-256 Blockchain Ledger & Public Verification
- Added per-shard SHA-256 hash-linked `blockchain_ledger` (`blockchainService.js`) across both PostgreSQL and SQLite drivers, sealing complaint submission, assignment, field resolution, citizen verification/reopen, SLA escalation, and resolution media hashes.
- Added public verification & explorer endpoints: `GET /api/public/verify-chain`, `GET /api/public/ledger`, and `GET /api/public/track/:id/proof`.
- Added `BlockchainProofModal.jsx` (ticket-level cryptographic proof trail + downloadable JSON receipt) and `AdminLedgerTab.jsx` (multi-shard chain integrity monitor and block explorer in `AdminPortal.jsx`).
