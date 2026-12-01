# Smart Ground-Truthing and Digital Biodiversity System

**Field-first biodiversity data capture for plant-species surveys: offline-capable mobile
collection, encrypted geospatial records, reviewable ground-truth data, and live IoT
sensor telemetry.**

A botanist walks a survey transect, photographs a tagged plant, and records morphology and
GPS position — sometimes with no network at all. The mobile client queues that record
locally, uploads it when connectivity returns, and the API stores the imagery in Cloudflare
R2 while the exact coordinates are encrypted with AES-256-GCM before they ever reach a
database row. Conservation officers review submissions through a web portal, ESP32 nodes
report microclimate telemetry, and an isolated TensorFlow/FastAPI service supports
image-based species recognition.

> Portfolio release. This repository is published as a work sample: the architecture,
> implementation patterns, tests and trade-offs are real, while every credential has been
> replaced with a placeholder. See [Security posture](#security-posture) and
> [Project status](#project-status) before running anything.

## Table of contents

- [System purpose](#system-purpose)
- [Architecture](#architecture)
- [Repository structure](#repository-structure)
- [Local setup](#local-setup)
- [API surface](#api-surface)
- [Data model](#data-model)
- [Security posture](#security-posture)
- [Project status](#project-status)
- [Verification](#verification)
- [Context and attribution](#context-and-attribution)

## System purpose

Species ground-truthing is data collection under hostile conditions: remote forest
reserves, intermittent connectivity, and a hard rule that the precise location of a
threatened species must not leak. The system therefore optimises for three things.

1. **Never lose a field record.** The mobile app writes every submission to a durable local
   queue first and treats the network as an optional accelerator.
2. **Never store a sensitive coordinate in the clear.** Latitude/longitude are encrypted at
   the model layer, so plain SQL exports and database backups contain ciphertext only.
3. **Never trust a client blindly.** Every API route is authenticated, role-checked,
   rate-limited, and validated server-side before it touches the database.

## Architecture

```text
┌──────────────────┐   HTTPS + JWT    ┌─────────────────────────────────────────────┐
│ React web portal │─────────────────►│                                             │
│ (biodiversity-web│                  │   Express 5 API  (backend/)                 │
│  + root PWA)     │                  │   routes → controllers → services → models  │
└──────────────────┘                  │                                             │
┌──────────────────┐   HTTPS + JWT    │   • JWT access + rotating refresh tokens    │
│ Expo mobile app  │─────────────────►│   • RBAC: administrator /                   │
│ (offline queue)  │                  │     conservation_officer / botanist         │
└──────────────────┘                  │   • AES-256-GCM field encryption            │
┌──────────────────┐   MQTT QoS 1     │   • image upload + object storage adapter   │
│ ESP32 field node │──► Mosquitto ───►│   • telemetry ingestion + deduplication     │
└──────────────────┘                  │   • FastAPI recognition proxy               │
                                      └──────────────┬──────────────┬───────────────┘
                                                     │              │
                                          Sequelize │              │ S3 API
                                                     ▼              ▼
                                            TiDB / MySQL 8   Cloudflare R2
                                            (relational)     (field imagery)
```

### Relational storage — TiDB / MySQL 8 (Sequelize)

`backend/src/models/` defines the domain with Sequelize 6 and explicit migrations
(`backend/src/migrations/`) rather than `sync({ alter: true })`, because the schema is
shared state that has to be reviewable and reversible.

The schema is TiDB-compatible and MySQL-8-compatible. Two provider-specific details are
handled in code: hosted TiDB/Cloud endpoints require TLS (`DB_SSL=true`), and TiDB rejects
adding a column and its foreign key in the same `ALTER TABLE`, which is why
`20261119000200-create-tagged-plants.js` splits the statement.

Tables: `users`, `roles`, `audit_logs`, `auth_tokens`, `species`, `plant_records`,
`reviews`, `tagged_plants`, `devices`, `telemetry_readings`, `camera_alerts`.

### Object storage — Cloudflare R2

`backend/src/services/objectStorage.js` is a small adapter with two implementations:
`createLocalStorage` (development, `.local/uploads`, files written with mode `0600`) and
`createS3Storage` (`@aws-sdk/client-s3` with `forcePathStyle`, `region: auto`, pointed at an
R2 endpoint). Objects are keyed as `uploads/<uuid>.<ext>`.

`backend/src/services/imageUploadService.js` sniffs the magic bytes of every buffer rather
than trusting `Content-Type`, rejects anything that is not JPEG/PNG/WebP, generates the
filename server-side with `randomUUID()`, and `load()` rejects filenames outside
`^[0-9a-f-]{36}\.(jpg|png|webp)$` to block path traversal. Uploads are capped at 5 MB and
served only to authenticated, field-authorised users.

### Field-level encryption — AES-256-GCM for GPS coordinates

Sensitive coordinates are encrypted in the application, not the database.
`backend/src/services/fieldEncryptionService.js` implements the primitive:

```js
// v1.<iv>.<authTag>.<ciphertext>  — each segment base64url encoded
function encryptField(value, encodedKey) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(encodedKey), iv);
  const ciphertext = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  return `v1.${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${ciphertext.toString('base64url')}`;
}
```

Why it is built this way:

- **Authenticated, not just confidential.** GCM's 16-byte tag means a tampered or truncated
  ciphertext fails to decrypt instead of silently returning a wrong coordinate.
- **Fresh IV per value.** A 12-byte random IV per write prevents nonce reuse across rows and
  makes ciphertext non-deterministic, so the raw column cannot be used for equality probing.
- **Self-describing envelope.** The `v1.` prefix allows a future algorithm/key rotation
  without guessing at what an old row contains.
- **Strict key validation.** `ENCRYPTION_KEY` must decode to exactly 32 bytes and re-encode
  to the identical string; a malformed key fails fast and loudly.
- **Transparent to business code.** `backend/src/models/plantRecord.js` attaches Sequelize
  getters/setters, so services read and write plain numbers while the stored
  `latitude`/`longitude` columns hold `VARCHAR(256)` ciphertext.
- **Backfill in a migration.** `20261106000001-encrypt-plant-record-coordinates.js` re-encrypts
  existing rows, which is why the key is documented as unrecoverable-if-lost and must be
  backed up separately from the database.

The key lives only in `backend/.env` (git-ignored). When `DB_ENABLED=true` the API refuses
to start without it, and `backend/.env.example` ships the placeholder
`YOUR_32_BYTE_BASE64URL_KEY`.

### Offline-first mobile sync — Expo + AsyncStorage

`biodiversity-mobile/mobile-app/src/lib/api.ts` is the whole offline story and it is
deliberately boring — no background magic, just a durable queue that the UI can drive:

1. **Queue on submit.** `queueRecord()` appends the record to the AsyncStorage key
   `@neuon/record-queue`. The record already carries a device-generated `clientUuid`, so a
   retry is always safe. Duplicate UUIDs are filtered out before writing.
2. **Persist photos before enqueueing.** Camera URIs live in the cache directory and can be
   evicted by the OS, so `persistQueuedPhotos()` copies every image into
   `documentDirectory/pending-uploads/` under a UUID name, and rolls back the copies if any
   one of them fails. Only a fully persisted payload enters the queue.
3. **Drain in order.** `syncQueuedRecords(token)` walks the queue sequentially: upload the
   photos, POST the record, delete the local copies on success, and keep anything that
   failed. It returns `{ synced, remaining }` so the UI can report progress honestly.
4. **Treat `409` as done.** `plant_records.client_uuid` is unique in the database. A replay
   that the server has already stored answers `409 Conflict`, and the client discards the
   queue entry instead of retrying forever — at-least-once delivery plus a unique key gives
   exactly-once persistence.
5. **Cache the reference data.** The species catalogue is cached under `@neuon/species`; if
   the live request fails the app renders the cached list, so a botanist can still match a
   specimen offline. Session tokens are kept in `expo-secure-store`, never in AsyncStorage.

### Telemetry — ESP32 → Mosquitto → API

`backend/src/iot/telemetrySubscriber.js` subscribes to `niah/devices/+/telemetry` and
validates every message before persistence: JSON object, size cap, schema version, topic
device ID equal to payload device ID, a registered-and-enabled `Device` row, and a unique
`message_id`. Exact replays are idempotent; a reused UUID with different content is
rejected. `backend/src/iot/mqttClient.js` reconnects with a bounded delay and re-issues the
subscription at QoS 1, reporting recovery only after the broker accepts it. Shutdown drains
in-flight handlers before the MySQL pool closes, so a stopping process cannot lose an
accepted message. Socket.IO is attached to the HTTP server but application connections stay
fail-closed until realtime authorisation is implemented — a deliberate choice over shipping
an unauthenticated event channel.

### Recognition — isolated Python service

`backend/src/services/recognitionService.js` is a thin HTTP client with a configurable
timeout; Node never loads a model. `SarawakPlantAI/ai/api.py` (FastAPI + TensorFlow/Keras)
loads a plant/not-plant filter and a species classifier at startup, rejects non-images, and
caps uploads at 10 MB.

### Client applications

- **Web portal** (`biodiversity-web/`): React 19 + TypeScript + Vite + Tailwind 4, with
  dashboards for species, tagged plants, review queues, telemetry and an analytics map.
- **PWA field shell** (root `src/`, served at `/field`): installable, camera/manual QR
  scanning via `html5-qrcode`, and a Workbox service worker that precaches the app shell and
  sample catalogue while explicitly excluding `/api` routes from the cache.
- **Mobile app** (`biodiversity-mobile/mobile-app/`): Expo Router, `expo-camera`,
  `expo-location`, `react-native-maps`, `expo-secure-store` for tokens, and the AsyncStorage
  queue described above.

### Quality gates

Jest + Supertest cover the API without needing MySQL, Mosquitto or the frontend (the suite is
infrastructure-independent by design); ESLint for the backend, Oxlint + `tsc -b` for the web
clients; `node --test` for the QR contract; and an opt-in IoT proof harness
(`backend/scripts/iotProof.js`) that runs against an isolated Mosquitto 2 + MySQL 8 pair for
real end-to-end ingestion evidence.

## Repository structure

```text
.
├── backend/                       Express 5 API — the supported server
│   ├── src/
│   │   ├── config/                env parsing, Sequelize config, CLI config
│   │   ├── controllers/           HTTP translation only
│   │   ├── services/              auth, RBAC audit, biodiversity, field encryption,
│   │   │                          object storage, image upload, MQTT ingestion, recognition
│   │   ├── models/                Sequelize models (encrypted coordinate getters/setters)
│   │   ├── migrations/            schema history + coordinate-encryption backfill
│   │   ├── middleware/            bearer auth, role guard, 404/error handlers
│   │   ├── iot/                   mqtt.js client + telemetry subscriber
│   │   ├── realtime/              Socket.IO attachment (fail-closed)
│   │   └── routes/                route table with per-route authorisation
│   ├── tests/                     Jest + Supertest, no external infrastructure
│   ├── scripts/                   db check, admin bootstrap, device provisioning, IoT proof
│   ├── docs/                      MQTT contract v2, HTTPS handover, shared contracts
│   └── .env.example               placeholders for TiDB, R2, JWT, AES key, MQTT, SMTP
├── biodiversity-web/              React/TypeScript admin and knowledge portal
├── src/                           root PWA field shell (/field) + shared admin dashboard
├── biodiversity-mobile/           Expo React Native app (offline queue, QR, GPS, camera)
├── SarawakPlantAI/ai/             FastAPI + Keras plant recognition service
├── ai-camera/                     OpenCV/YOLO camera guard publishing MQTT alerts
├── firmware/                      ESP32 Arduino field node (DHT11, LDR, soil, rain, IMU)
├── biodiversity-api/              Legacy prototype API, env-driven, retained for reference
├── docker/                        Nginx + integrated web build images
├── compose.yaml                   web / production / backend profiles
├── compose.https.yaml             local TLS reverse proxy profile
├── compose.iot-proof.yaml         isolated Mosquitto + MySQL for integration proof
├── docs/                          integration notes and project history
└── SECURITY-REVIEW.md             findings from a read-only security review
```

## Local setup

### Prerequisites

| Tool | Version | Needed for |
| --- | --- | --- |
| Node.js | 24.x | API, web portal, PWA, Expo |
| npm | bundled with Node 24 | all JS workspaces |
| Python | 3.11+ (3.12 in Docker) | recognition service, AI camera |
| TiDB Serverless/Cloud **or** MySQL 8 | — | relational storage |
| Mosquitto | 2.x | IoT telemetry (optional) |
| Docker Desktop | current | containerised web/API profiles (optional) |
| `arduino-cli` + ESP32 core 3.x | — | flashing the field node (optional) |

Every credential comes from a git-ignored `.env` file. Copy the example, then replace each
`YOUR_*` placeholder — no example file contains a working value.

### 1. API (`backend/`)

```powershell
cd backend
npm ci
Copy-Item .env.example .env      # POSIX: cp .env.example .env
```

Fill in `backend/.env`:

```ini
DB_ENABLED=true
DB_HOST=YOUR_TIDB_HOST          # TiDB Cloud host, or your MySQL host
DB_PORT=4000                    # 4000 for TiDB, 3306 for MySQL 8
DB_NAME=YOUR_TIDB_DATABASE
DB_USER=YOUR_TIDB_USER
DB_PASSWORD=YOUR_TIDB_PASSWORD
DB_SSL=true                     # required by hosted TiDB/MySQL providers
```

Generate the two cryptographic secrets locally (run twice) and paste each result in:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

```ini
JWT_SECRET=YOUR_LONG_RANDOM_JWT_SECRET
ENCRYPTION_KEY=YOUR_32_BYTE_BASE64URL_KEY   # 32 bytes, base64url; never rotate casually
```

Then create the schema and the first administrator, and start the API:

```powershell
npm run db:migrate
npm run admin:create-initial     # interactive; 12+ character password
npm run dev                      # http://localhost:3000/api/health
```

`DB_ENABLED=false` still starts the API in REST-only mode (health and error handling work,
database-backed routes are absent). `npm test`, `npm run lint` and
`npm run db:check` all run from `backend/`.

### 2. Web portal (`biodiversity-web/`)

```powershell
cd biodiversity-web
npm ci
Copy-Item .env.example .env      # VITE_API_URL + optional CARTO basemap key
npm run dev                      # http://localhost:5173
```

`npm run lint`, `npm run build` and `npm run preview` are also available. The root
`package.json` builds the PWA field shell (`/field`) from `src/` with `npm ci && npm run dev`
at the repository root; both Vite apps default to port 5173, so run one at a time.

### 3. Mobile app (`biodiversity-mobile/mobile-app/`)

```powershell
cd biodiversity-mobile/mobile-app
npm install
Copy-Item .env.example .env      # sets EXPO_PUBLIC_API_URL to your laptop's LAN IP
npx expo start
```

Point `EXPO_PUBLIC_API_URL` at `http://<laptop-LAN-IP>:3000/api`, and start the API with
`HOST=0.0.0.0` so a physical phone can reach it. `localhost` only works for the emulator.
The app caches submissions in AsyncStorage while offline and drains the queue on the next
successful sync.

### 4. Recognition service (`SarawakPlantAI/ai/`)

```powershell
cd SarawakPlantAI/ai
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m uvicorn api:app --host 127.0.0.1 --port 8000
```

Then set `AI_SERVICE_URL=http://127.0.0.1:8000` in `backend/.env` to enable
`POST /api/recognition/predict` proxying. The committed `.keras` models are roughly 9 MB
each; retraining requires the dataset described in `train.py`.

### 5. IoT (optional)

```powershell
cd ai-camera
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
Copy-Item .env.example .env      # broker host/port/credentials, camera index, model
.\.venv\Scripts\python plant_guard.py
```

The YOLO `.onnx` weights are intentionally not committed; drop them into
`ai-camera/models/`. For the ESP32 node, copy `firmware/iot_node/secrets.example.h` to
`secrets.h` (git-ignored) and flash with `arduino-cli` — see
[`firmware/README.md`](firmware/README.md). To exercise ingestion end-to-end without
hardware, use the isolated proof harness from `backend/`:
`npm run proof:setup`, `npm run proof:up`, `npm run proof:migrate`, `npm run proof:provision`,
`npm run test:integration`, `npm run proof:down`. Proof secrets are written only to the
ignored `.local/iot-proof/` directory.

### 6. Docker shortcut

```powershell
docker compose up --build -d web                                   # Vite dev at :5173
docker compose --profile production up --build -d production        # Nginx at :8081
docker compose --profile backend up --build -d backend              # API at :3000/api/health
```

`compose.yaml` reads `backend/.env` if it exists and passes `VITE_*` build args from the
repository-root `.env`. Local HTTPS for phone camera testing:
`docker compose -f compose.yaml -f compose.https.yaml --profile backend --profile https up --build`.

## API surface

All routes are prefixed with `/api` and speak JSON. Errors use a stable envelope:
`{"error":{"code":"NOT_FOUND","message":"Route not found"}}`.

| Method | Path | Access |
| --- | --- | --- |
| `GET` | `/health` | public — process liveness only, not dependency readiness |
| `POST` | `/login` | public, 5 attempts / 15 min |
| `POST` | `/token/refresh` | public, rotating refresh token |
| `POST` | `/password-reset/request` \| `/password-reset/confirm` | public, rate-limited, single-use 30-min link |
| `GET` | `/me` | any authenticated user |
| `POST` | `/uploads/images` · `GET` `/uploads/images/:filename` | administrator, conservation officer, botanist |
| `POST` | `/recognition/predict` | field roles (proxied to FastAPI) |
| `GET` | `/species`, `/species/:id` | any authenticated user |
| `POST` `PUT` `DELETE` | `/species`, `/species/:id` | administrator, conservation officer |
| `GET` `POST` | `/plant-records` | field roles |
| `GET` | `/plant-records/:id` | field roles (ownership rules for coordinates) |
| `POST` | `/plant-records/:id/review` | administrator, conservation officer |
| `PATCH` | `/plant-records/:id/approve` \| `/:id/reject` | administrator, conservation officer |
| `GET` | `/plant-records/export/csv`, `/reports/biodiversity.csv` | administrator, conservation officer |
| `GET` | `/tagged-plants`, `/tagged-plants/:uuid` | field roles |
| `GET` | `/telemetry` | administrator, conservation officer |
| `GET` | `/camera-alerts` | administrator, conservation officer |
| `GET` `POST` `PATCH` | `/admin/users`, `/admin/users/:userId` | administrator |

## Data model

| Table | Purpose |
| --- | --- |
| `users`, `roles` | one fixed role per account (administrator, conservation officer, botanist), bcrypt hash, active flag |
| `auth_tokens` | rotating refresh tokens stored as SHA-256 hashes only |
| `audit_logs` | login, authorisation-denial, account-change and token-rotation events, written in the same transaction as the change |
| `species` | plant code, common/scientific name, family, conservation status |
| `tagged_plants` | physical QR-tagged specimens (`tag_code`, `qr_code_payload`, active/retired) |
| `plant_records` | field observations: client UUID, species guess, height, morphology notes, photo URLs, status, **encrypted latitude/longitude** |
| `reviews` | officer decisions attached to a record |
| `devices` | registered field nodes; ingestion rejects unknown or disabled ones |
| `telemetry_readings` | validated version-two sensor envelopes, nullable device timestamp plus server receipt time |
| `camera_alerts` | AI camera detections published over MQTT |

## Security posture

Implemented:

- **Secrets never in git.** `.env`, `*.env`, `.local/`, uploads, keys and device-specific
  `secrets.h` are all git-ignored; every committed `.env.example` contains `YOUR_*`
  placeholders only.
- **Password storage.** bcrypt hashes; no plaintext comparison on the supported API.
- **Tokens.** HS256 access tokens with a fixed 15-minute expiry plus configured
  issuer/audience; opaque refresh tokens that rotate on every use and are persisted only as
  SHA-256 hashes; reuse detection revokes the chain.
- **RBAC server-side.** `requireRole` guards every domain route; denials are audit-logged.
- **Input handling.** Validators before business logic, parameterised Sequelize access, 100 KB
  JSON body limit, uploads verified by magic bytes and size, generated filenames, and a
  filename allow-list on read.
- **Transport.** Helmet defaults, exact-origin CORS (`CORS_ORIGIN` list, no wildcards in
  production), and production requests rejected unless a trusted proxy reports HTTPS
  (`TRUST_PROXY` hop count).
- **Rate limiting.** Tighter buckets for login and password reset, a general limiter for the
  rest of `/api`.

Documented but **not** solved here (see [`SECURITY-REVIEW.md`](SECURITY-REVIEW.md)):

- Tagged-plant responses include decrypted coordinates for any field role, which is broader
  than the per-owner restriction applied to `/plant-records` — a HIGH finding awaiting an
  explicit location-visibility policy.
- `biodiversity-api/` is the original prototype: it is now environment-driven, but it still
  has unauthenticated plant routes and a plaintext password column. Treat it as a reference
  implementation only, not a deployable service.
- Socket.IO application connections stay fail-closed until realtime room authorisation is
  implemented.

## Project status

| Area | State |
| --- | --- |
| Authentication, rotating refresh, password reset, RBAC, audit log | implemented |
| Species, tagged plants, plant records, review/approve/reject, CSV export | implemented |
| AES-256-GCM coordinate encryption + backfill migration | implemented |
| R2/S3 image upload with magic-byte validation | implemented |
| ESP32 → Mosquitto ingestion, deduplication, reconnect/resubscribe | implemented, covered by an isolated integration proof; physical hardware validation pending |
| Expo offline queue (AsyncStorage + UUID idempotency) | implemented |
| Web portal + PWA field shell with QR scanning | implemented |
| FastAPI/Keras recognition and YOLO camera alerting | implemented as separate services |
| Socket.IO dashboard events | attached, fail-closed, no domain contract yet |
| Production hardening (external audit-log sink, secret-rotation runbook, distributed rate limits) | not implemented |

## Verification

Run what you can and read the output — nothing here is asserted from memory:

```powershell
cd backend;  npm test;  npm run lint                  # Jest + Supertest, no infrastructure
cd ..;       npm ci; npm run lint; npm run build       # root PWA: Oxlint + tsc -b + Vite
cd biodiversity-web; npm run lint; npm run build       # portal: Oxlint + production build
cd ../biodiversity-mobile/mobile-app; npx tsc --noEmit; npm run lint
```

Integration evidence (opt-in, requires Docker): from `backend/`, run `npm run proof:setup`,
`proof:up`, `proof:migrate`, `proof:provision`, `test:integration`, `proof:down`.
Unit tests deliberately do not touch MySQL, Mosquitto, the ESP32 or the AI service, so a green
suite is not a substitute for that proof.

## Context and attribution

Built in the context of a Smart Ground-Truthing and Digital Biodiversity System engagement for
Sarawak Forestry Corporation with NeuonAI and Swinburne. The catalogue and scanner interaction
patterns were adapted from the earlier public prototype `Sasiru202/Neuon-Biodiversity-System`
(commit `4260c6d`) — see [`docs/sasiru-integration.md`](docs/sasiru-integration.md) for exactly
what was reused and what was deliberately not imported.
`docs/course-project-readme.md` keeps the original course-project notes.

No repository-wide licence is declared. Third-party components (Expo template assets,
libraries) keep their own licences; review them before commercial reuse.

---

**Author:** [@ByteLeaf916](https://github.com/ByteLeaf916) ·
**Focus areas:** offline-first mobile data capture, applied cryptography for sensitive
geospatial data, and API/security engineering.






