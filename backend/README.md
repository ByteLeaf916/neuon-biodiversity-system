# Backend Foundation

Express application foundation for the Smart Ground-Truthing and Digital Biodiversity System for Plant Species. The frontend stays at the repository root. Clients communicate with Express, never directly with MySQL.

## Prerequisites and local setup

Use Node.js **24.x** and npm. MySQL 8 and Mosquitto are optional for basic REST development. Run from the repository root:

```sh
cd backend
npm ci
```

Copy `.env.example` to `.env` (PowerShell: `Copy-Item .env.example .env`; POSIX: `cp .env.example .env`). Defaults also work without a file. Never commit `.env`. Environment variables override file values. `HOST` defaults to loopback; `PORT` defaults to 3000. `CORS_ORIGIN` accepts comma-separated exact HTTP(S) origins, with no trailing slash or wildcard.

```sh
npm run dev
```

This uses Node's file watcher. `npm start` runs without watching. GET `http://localhost:3000/api/health` returns HTTP 200 and `{"status":"ok"}` without authentication. This is **process liveness**, not database/MQTT readiness or confirmation of ingestion.

## Commands and checks

Run inside `backend/`:

| Command | Purpose |
| --- | --- |
| `npm test` | Jest + Supertest; no external infrastructure; exits normally |
| `npm run lint` | Backend ESLint; root frontend retains Oxlint |
| `npm audit` | Inspect dependency advisories; do not blindly apply forced downgrades |
| `npm run db:check` | Explicitly authenticate with configured MySQL and close |
| `npm run admin:create-initial` | Interactively create the first administrator once |
| `npm run migration:create -- --name describe-change` | Generate a migration for review |
| `npm run db:status` | Inspect migration state in the configured database |
| `npm run db:migrate` | Apply pending migrations |
| `npm run db:undo` | Revert the last migration; coordinate before using on shared data |

There is no compilation/build step for the CommonJS JavaScript backend. Tests use `tests/*.test.js`. No coverage threshold is set. Database migration/check commands require a reachable MySQL instance and configured credentials, regardless of `DB_ENABLED`.

## Database and migrations

Provision an empty MySQL 8 database and a dedicated user outside this scaffold. Fill `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD`. Do not use shared production credentials or expose MySQL to browsers. Migration users need schema privileges; production runtime privileges should be narrower.

`DB_ENABLED=false` skips the startup connection. Set it to `true` to require successful authentication before HTTP startup; failure aborts startup. `createDatabase()`, `startDatabase()`, and `stopDatabase()` provide explicit lifecycle operations. Imports do not connect. The User/Role migration defines one fixed role per account and seeds the four agreed roles. The schema stores normalized email, display name, bcrypt hash, active status, and role assignment. The audit-log migration adds an indexed `audit_logs` table with nullable references to actor and target accounts. Device/TelemetryReading models, associations, and explicit migrations provide the MQTT persistence path. Apply migrations before enabling database-backed features; startup never migrates or synchronizes tables. Sequelize CLI tracks applied migrations using `SequelizeMeta`; do not use `sync({ alter: true })` for schema evolution.

When starting the backend with MySQL enabled, configure `JWT_SECRET` and `ENCRYPTION_KEY` in the ignored local `.env` file. Generate both locally from `backend/` using `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` (run it twice). Keep each value private, back them up separately from MySQL, and do not rotate the encryption key without a data re-encryption procedure. Access tokens use HS256, configured issuer/audience, and a fixed 15-minute expiry. Rotating opaque refresh tokens expire after 30 days and only their SHA-256 hashes are stored.

The `20261106000001-encrypt-plant-record-coordinates` migration encrypts existing latitude/longitude values using AES-256-GCM and the configured `ENCRYPTION_KEY`. Back up the database and verify the key before applying migrations. The model decrypts coordinates only when read by the application; raw database exports contain ciphertext. Encryption-key loss makes these coordinates unrecoverable.

For production, terminate TLS at a trusted reverse proxy, set `TRUST_PROXY` to the exact proxy hop count (commonly `1`), restrict direct network access to the Node API, and set every `CORS_ORIGIN` to an HTTPS origin. The application rejects requests not identified as HTTPS by that trusted proxy. Configure SMTP host, port, user, password, sender, and an HTTPS `PASSWORD_RESET_URL` to enable password reset email delivery; otherwise the endpoint returns `503` without creating or exposing a reset token.

For local HTTPS testing on Windows, install mkcert (`winget install --id FiloSottile.mkcert`), then run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup-local-tls.ps1` from the repository root. Start the web app, API, and TLS proxy with `docker compose -f compose.yaml -f compose.https.yaml --profile backend --profile https up --build`. Open `https://localhost:8443`; the proxy routes `/api/` to Express and the rest to the Vite development server. The HTTPS profile defaults to REST-only mode (`DB_ENABLED=false`). To connect the API to the isolated MQTT proof MySQL database, set `$env:HTTPS_DB_ENABLED='true'` in PowerShell before starting Compose. The profile uses the proof's ignored local credentials and encryption key, connects to the host's loopback-published MySQL port, and leaves MQTT disabled so the integration test can own the broker connection. The generated certificate and private key are stored under the ignored `.local/tls/` directory. This local certificate is not for deployment. For the full ordered setup, known Windows pitfalls (mkcert/Java keystore, `curl` revocation check, missing migrations or `ENCRYPTION_KEY`), and verification steps, see [docs/https-proxy-test.md](docs/https-proxy-test.md) and the handover notes in [docs/https-handover.md](docs/https-handover.md).

With migrations applied, the initial administrator created, and `DB_ENABLED=true` plus `JWT_SECRET` configured, start the API with `npm run dev` from `backend/`. Start the frontend with `npm run dev` from the repository root and sign in using the administrator email and password created by `npm run admin:create-initial`. Set `VITE_API_URL` only if the API is not at `http://localhost:3000/api`.

Authenticated administrators can use `GET /api/admin/users` to list accounts, `POST /api/admin/users` to create an account (`email`, `displayName`, `password`, and fixed `roleKey`), and `PATCH /api/admin/users/:userId` to update `roleKey` and/or `isActive`. The API returns no password hashes. Account creation requires a 12-character minimum password; deliver temporary passwords to users securely. Administrators cannot disable or demote themselves or the last active administrator. All routes require a valid bearer token and the current database role to be `administrator`.

Audit events are written to MySQL for successful/failed login attempts, initial administrator provisioning, account creation/role/status changes, authenticated authorization denials, refresh rotation/reuse, and password reset requests/completions. Account changes and token rotations share the transaction with their audit row. Audit metadata never includes passwords, password hashes, raw tokens, or login email values. No audit-log viewing API, retention schedule, or tamper-resistant external sink is implemented; establish those before production.

Authentication endpoints include `POST /api/token/refresh`, `POST /api/password-reset/request`, and `POST /api/password-reset/confirm`. Refresh tokens rotate on every use; detected token reuse revokes outstanding refresh tokens. Reset links are single-use, expire after 30 minutes, and invalidate refresh tokens after the password changes. The frontend keeps access/refresh tokens in memory and refreshes the session before access-token expiry.

After applying migrations, run `npm run admin:create-initial` from `backend/` in an interactive terminal. It creates the first administrator only, prompts for email and display name, reads the password without echoing it, and requires confirmation. The password must be at least 12 characters and at most 72 UTF-8 bytes. The command refuses to create another administrator once one exists. Keep the database `.env` file private.

## Application layers and lifecycle

- `src/app.js`: testable `createApp()`; Helmet, CORS, 100 KB JSON limit, API rate limiter, routes, JSON errors.
- `src/server.js`: explicit `startServer()`; optional database/MQTT, HTTP + Socket.IO behind a TLS-terminating production proxy, idempotent shutdown. CLI handles SIGINT/SIGTERM.
- `src/config/`: environment parsing and Sequelize configuration. Only CLI/startup explicitly loads `.env`.
- `routes/` -> `controllers/` -> `services/` -> `models/`: separate HTTP, business operations, and persistence. The telemetry service and Device/TelemetryReading models provide the first ingestion path.
- `services/passwordService.js`: bcrypt password hashing and verification used by administrator provisioning, login, and password reset.
- `services/authService.js` and `controllers/authController.js`: database-backed login with generic invalid-credential responses.
- `services/authTokenService.js`: hashed one-time refresh/reset tokens with expiry, rotation, revocation, and audit events.
- `services/fieldEncryptionService.js`: AES-256-GCM encryption for sensitive plant-record coordinates.
- `services/tokenService.js` and `middleware/authenticateBearer.js`: constrained JWT issuance and bearer verification, with current account and role loaded from MySQL for `/api/me`.
- `models/`: User, Role, AuditLog, AuthToken, Device, and TelemetryReading definitions; each account has one required fixed role.
- `migrations/`: creates the implemented identity, audit, device, and telemetry tables and can be rolled back.
- `middleware/`: centralized 404/error responses; unexpected errors never echo stack traces, payloads, or arbitrary exception text.
- `validators/`, `migrations/`, `seeders/`, `utils/`: contain version-one telemetry validation/migrations; seeders and utils remain extension points.

Errors use `{"error":{"code":"NOT_FOUND","message":"Route not found"}}`. The initial in-memory limiter permits 100 API requests per IP per 15 minutes and excludes GET `/api/health`; login, refresh, and password-reset endpoints have a five-attempt per-IP limit per 15 minutes. Distributed limits and production observability still need deployment-specific implementation.

`npm test` includes automated production-configuration, HTTPS-proxy enforcement, Helmet-header, authentication, account authorization, audit, token lifecycle, and encryption tests. These are local automated checks, not a penetration test against a deployed production environment. Run any external security scan only against an authorized staging deployment, and separately verify proxy TLS/certificate renewal, firewall isolation, SMTP delivery, backups, and key recovery.

## MQTT and realtime

`MQTT_ENABLED=false` is the default. MySQL is required for ingestion. Apply migrations and set DB_ENABLED=true, then configure `MQTT_URL`, broker credentials, and `MQTT_ENABLED=true`. The optional isolated proof provisions a broker and database; normal Compose services do not. Initial connection/subscription has a bounded timeout; failure logs a generic warning while REST stays available and requires a process restart to retry. After a successful startup, transport loss triggers reconnect attempts using `MQTT_RECONNECT_PERIOD_MS` (default 1000 ms). Every new connection explicitly requests and verifies the QoS 1 subscription before logging recovery; a rejected resubscription is reported as unavailable. Shutdown disables reconnect and drains in-flight handlers before closing MySQL.

The isolated proof broker now accepts TLS only on host port `18884`. `proof:setup` generates a private development CA and broker certificate under ignored `.local/iot-proof/tls`; `proof:upgrade` converts an existing proof without rotating broker or database credentials. The backend uses `mqtts://` plus `MQTT_CA_FILE`, the camera uses the same CA through `MQTT_CA_FILE`, and the setup writes the ignored ESP32 header `firmware/iot_node/mqtt_ca_cert.h`. If `PROOF_MQTT_LAN_BIND` changes, `proof:upgrade` issues a replacement broker certificate for the new IP while preserving the CA already trusted by the ESP32.

Plant recognition remains a separate Python/FastAPI service. Set `AI_SERVICE_URL` to its HTTP origin to enable authenticated `POST /api/recognition/predict`; the endpoint accepts a raw JPEG, PNG, or WebP body and returns the validated classifier result. For the local container path, combine `compose.yaml` with `compose.ai.yaml` and enable the `ai` profile. Model output is an advisory suggestion and never approves or identifies a field record by itself.

The confirmed hardware topic is `niah/devices/+/telemetry`; `MQTT_TOPIC` can narrow that subscription. During transition, the parser also recognizes the legacy `devices/<deviceId>/telemetry` namespace, but the default and proof use `niah`. Malformed JSON, non-object payloads, invalid topics, and messages over 100 KB are rejected. The ingestion service enforces the exact version-two hardware schema, requires the payload `device_id` to match the topic, and checks enabled device registration. Topic identity must also be authorized by broker credentials/ACLs. See [the hardware MQTT contract](docs/hardware-mqtt-contract-v2.md).

Server startup supplies the persistence service to `attachTelemetrySubscriber`/`startMqtt`. Enabled registered devices are validated and readings persisted using Sequelize; identical UUID replays are no-ops and conflicting replays rejected. Success is logged only after the insert completes. Shutdown drains in-flight MQTT handlers before closing MySQL. Future work: additional sensors, agreed alert rules, alerts, and authorized dashboard events. There are no invented sensor values or thresholds.

Socket.IO attaches to the same HTTP server. All application socket connections currently fail closed with an authentication-not-implemented error. No domain events or telemetry are emitted. Steve must add authentication/room authorization before Hazim enables dashboard events. REST remains the regular request/response interface.

## Optional Docker development

From the repository root, with Docker Desktop using Linux containers:

```sh
docker compose --profile backend up --build -d backend
docker compose exec backend npm test
docker compose exec backend npm run lint
docker compose logs backend
docker compose --profile backend down
```

Health is at `http://localhost:3000/api/health`. Source/tests are mounted; rebuild after package/tooling changes. The optional `backend/.env` supplies configuration, with container `HOST=0.0.0.0` and `PORT=3000` fixed. Set shell variable `BACKEND_PORT` to change the published host port. For host-installed MySQL/Mosquitto on Docker Desktop, use `host.docker.internal` rather than `localhost` inside the container. The image is for development, not a hardened production backend deployment.

If port 3000 is occupied, use `$env:BACKEND_PORT = '3100'` in PowerShell before the Compose startup command, then open `http://localhost:3100/api/health`. Set that override again in new shells before recreating the service.

Existing frontend commands and the Nginx production frontend are unchanged. Nginx does not proxy the API; configure `VITE_API_URL` to point the frontend at the separately secured API origin.

## Current limitations and security follow-up

A bcrypt password hashing utility, initial User/Role models, one-time first-administrator provisioning, database-backed login, short-lived JWT issuance, rotating refresh tokens, password-reset request/confirm endpoints, a protected `/api/me` endpoint, administrator-only account management, and transactional database audit events are implemented. Run `npm run db:migrate` after setting `ENCRYPTION_KEY` and backing up the database. The Access Control UI uses the live account API; the login UI refreshes tokens in memory, and password reset uses the SMTP-configured API flow. Production HTTPS is enforced behind a configured trusted proxy; AES-256-GCM protects plant-record coordinates. Audit-log retention/immutability, distributed rate limiting, live infrastructure checks, and an external production security scan remain deployment tasks. Automated tests do not connect to MySQL, an SMTP server, or a production proxy. AI stays in a separate Python/FastAPI/PyTorch service.

The remaining production dependency audit reports a moderate advisory in Sequelize's transitive `uuid` dependency. `npm audit fix` applied compatible fixes; do not use `npm audit fix --force`, which proposes an incompatible Sequelize downgrade. Track the Sequelize/uuid advisory for a compatible upstream fix. Run real broker/MySQL checks separately from mocked tests. Hardware and browser workflows require their own verification. See [recorded proof verification](docs/mqtt-proof-verification.md) for the checks actually performed.

Reference lifecycle behavior: [Express error handling](https://expressjs.com/en/5x/guide/error-handling/), [Sequelize migrations](https://sequelize.org/docs/v6/other-topics/migrations/), and [MQTT.js](https://github.com/mqttjs/MQTT.js).

## Shared contracts and MQTT proof

See [team contracts](docs/shared-contracts.md) for the planned User/Role/auth, Species, PlantRecord, and create-only offline UUID format. Those endpoints are not implemented in this slice. See [isolated proof instructions](docs/mqtt-proof.md) for provisioning, real broker/MySQL checks, and infrastructure/security limits. Device and TelemetryReading use case-sensitive IDs, an explicit restrictive foreign key, and a unique device/message UUID constraint; observation and receipt times are separate UTC timestamps. MQTT_ENABLED=true now requires DB_ENABLED=true. No telemetry REST routes or authenticated Socket.IO connections are exposed.
