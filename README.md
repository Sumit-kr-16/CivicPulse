# CivicPulse — Public Grievance & Geotagged Civic Issue Reporting System

> **Community / Societal Project (1BCP308)** — Full-stack Web, Mobile-Responsive & Offline-First PWA platform modeled after **Indian Government Portal Standards (GIGW / CPGRAMS)** for GPS-verified civic issue reporting, multi-tenant regional geo-sharding, Uber H3 nearest-office routing, AI vision triage, geofenced field-worker resolution, SLA escalation, WhatsApp bot intake, and DPDP Act 2023 compliance.

### Live Production Deployment
- **Live Website:** [https://civicpulse-production.up.railway.app](https://civicpulse-production.up.railway.app)
- **Health Endpoint:** [https://civicpulse-production.up.railway.app/api/health](https://civicpulse-production.up.railway.app/api/health)
- **GitHub Repository:** [https://github.com/Sumit-kr-16/CivicPulse](https://github.com/Sumit-kr-16/CivicPulse) (`main` branch auto-deploys to **Railway** via `railway.json`)
- **Production Stack:** Railway (Node 18+ / Port `5000`), Supabase PostgreSQL (`DATABASE_URL` + DB-backed `media_files` upload persistence), `DEMO_MODE=false` (open Email OTP registration), and Official Gmail REST API over HTTPS (`GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`).
- **How to Verify / Inspect Live Site (for AI Agents & Devs):** Terminal commands run in a no-network sandbox by default; to check the live deployment, run HTTP probes outside the sandbox (e.g. `Invoke-RestMethod https://civicpulse-production.up.railway.app/api/health` or `curl`) or use `/browser` to open and inspect the live UI visually.
- **Git & Deployment Workflow:** Always commit and push all code changes to `main` (`Sumit-kr-16/CivicPulse`) after completing each task so Railway automatically rebuilds and deploys the latest version (keep `server/.env` and credentials excluded via `.gitignore`).

---

## System Architecture

```mermaid
flowchart LR
  C["Citizen / Field Worker / Admin<br/>(React 18 + Leaflet + PWA Offline Queue)"] -->|HTTPS / JWT 15m + 7d Cookie| API["Express REST API<br/>(Helmet + CORS + Zod + LRU Cache + Rate Limit)"]
  WA["WhatsApp Business Cloud API<br/>(/api/webhooks/whatsapp)"] -->|HMAC Verified Intake| API
  API --> AI["AI Triage & sharp Processor<br/>(Gemini Vision / Local Heuristic + WebP EXIF Strip)"]
  AI --> S3["StorageService<br/>(Cloudflare R2 / AWS S3 / Local)"]
  API --> H3["Geo-Sharding & Uber H3 Router<br/>(5 Regional Shards + h3-js Res 7/9)"]
  API --> DB["Dual-Driver DB<br/>(Supabase PostgreSQL / SQLite Fallback)"]
  CRON["node-cron SLA Worker (5m)<br/>(L1/L2 Escalation + 48h Auto-Resolve)"] --> DB
  API --> NOTIF["NotificationService<br/>(In-App Bell + Web Push VAPID + Email)"]
```

---

## Complete Incremental Build History (`Step 0` – `Step 25`)

| Step | Milestone |
| :--- | :--- |
| **Step 0–3** | Baseline portals, 3-way Auth (Email OTP, Google, DigiLocker), SQLite & Supabase PostgreSQL dual-driver DB |
| **Step 4–6** | Admin directory, 5 Regional Geo-Shards, Post-Login Location Gate, LRU+TTL cache, Gzip, Sliding-Window Rate Limiter |
| **Step 7–9** | Municipal Offices directory, Uber H3 (`h3-js` Res 7/9) nearest-office routing, GIS Crisis Impact Zones heatmap |
| **Step 11–13** | UI/UX polish, strict Demo Allowlist, 390px Mobile Device Frame, GIGW/CPGRAMS Gov UI, Dark/Light OSM map fix |
| **Step 14–17** | Area-scoped Citizens, Area Office Alerts (`office_notifications`), Anti-spam cooldown/caps/duplicates, PPT README |
| **Step 18** | Repo hygiene (`.gitignore`/`.dockerignore`, untracked `client/dist/`), modular `server/src/` & `client/` split, Dockerfiles & `docker-compose.yml` |
| **Step 19** | Multi-tenant `organizations`, `DEMO_MODE` toggle, 15m/7d rotating JWT+RBAC, `helmet`, `zod`, DPDP Act 2023 export/anonymization & `audit_logs` |
| **Step 20** | Memory-first upload (`multer.memoryStorage`), `sharp` auto-rotate/WebP/EXIF-strip pipeline, pluggable S3/R2/local `StorageService` |
| **Step 21** | AI Vision Triage (`Gemini` + local `sharp` heuristic fallback), clamped Gaussian privacy redaction, Crowd-Upvote Deduplication (`POST /api/complaints/:id/support`) |
| **Step 22** | `FieldWorkerPortal.jsx`, `liveOnly` camera, `≤50m` geofenced proof-of-resolution, and Citizen 48-hour Confirm/Reopen verification loop |
| **Step 23** | 5-min `node-cron` SLA Escalation + 48h Auto-Resolve worker, Unified Notifications Bell + Web Push, WhatsApp Bot + PII-safe tracker, Offline PWA Sync |
| **Step 24** | Automated `vitest` + `supertest` E2E test suite (isolated SQLite), env audit, and updated `README.md`, `CHANGELOG.md`, `HOW_TO_RUN.txt` |
| **Step 25** | Hybrid Multi-Shard SHA-256 Blockchain Ledger (`blockchainService.js`, `BlockchainProofModal.jsx`, `AdminLedgerTab.jsx`, `/api/public/verify-chain`, `/api/public/ledger`, `/api/public/track/:id/proof`) |

---

## Quick Start (Local, Docker & Tests)

### 1. Local Development / Production Bundle
```bash
npm --prefix server install
npm --prefix client install
npm run build        # Builds client/dist/
npm start            # Serves API + frontend on http://localhost:5000
```

### 2. Run Automated Backend Test Suite
Tests run in strict isolation (`NODE_ENV=test`) against a temporary SQLite file (`server/data/test-civicpulse.db`) and never touch Supabase:
```bash
npm test             # or: npm --prefix server test
```

### 3. One-Command Docker Startup
```bash
docker compose up --build
```
- Backend API: `http://localhost:5000`
- Nginx Frontend: `http://localhost:3000`

### 4. Local WhatsApp Bot Simulation (Zero Meta Keys Needed)
```bash
node server/scripts/simulateWhatsApp.js
```

---

## Approved Demo Credentials (`DEMO_MODE=true`)

| Role | Identifier / Email | Password / PIN | Area / Shard |
| :--- | :--- | :--- | :--- |
| **Municipal Admin** | `admin@civicpulse.gov` | `Admin@123` | All Shards (Switchable) |
| **Citizen (Email)** | `citizen@example.com` | `Citizen@123` | Bengaluru (`shard_south`) |
| **Citizen (Google)** | `aarav.mehta@gmail.com` | `Google@123` | Surat, Gujarat (`shard_west`) |
| **Citizen (DigiLocker)** | `DL-9820012345` | `Digi@123` | Mumbai (`shard_west`) |
| **Field Engineer (West)** | `worker.west@civicpulse.gov` | `Worker@123` | Surat / West (`shard_west`) |
| **Field Engineer (South)** | `worker.south@civicpulse.gov` | `Worker@123` | Bengaluru (`shard_south`) |

*(Set `DEMO_MODE=false` in `server/.env` to enable open citizen registration with Email OTP + DPDP Act 2023 consent.)*
