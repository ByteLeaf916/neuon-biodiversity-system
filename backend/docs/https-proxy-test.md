# Local HTTPS proxy test runbook (Windows)

Reproduces the TLS proxy at `https://localhost:8443` with the API connected to the isolated proof MySQL database. Everything generated here lives in ignored directories (`.local/`, `node_modules/`); nothing secret is committed. The local certificate authority and certificate are for development only.

## Prerequisites

- Docker Desktop running.
- Node.js 24 and Git.
- mkcert: `winget install --id FiloSottile.mkcert`. `winget` exiting with code 43 only means it is already installed. Open a new terminal afterwards so `mkcert` is on `PATH`.

## Steps (from the repository root unless noted)

1. Install backend dependencies: `cd backend; npm ci; cd ..`. Stop any local `npm run proof:start` first; a running backend locks native modules such as `bcrypt` and makes `npm ci` fail with `EPERM`, leaving `node_modules` half deleted.
2. Create the proof credentials and database: from `backend/`, `npm run proof:setup`, then `npm run proof:up`.
   - If `.local/iot-proof/` already exists from an older checkout, run `npm run proof:upgrade` instead of `proof:setup`. It adds the `JWT_SECRET` and `ENCRYPTION_KEY` that current code requires. Without `ENCRYPTION_KEY` the backend exits at startup when `DB_ENABLED=true` with only a generic "check environment" message.
3. Apply all migrations: from `backend/`, `npm run proof:migrate`. Skipping this makes login return an internal server error because the auth-tokens table is missing. Back up first if the database holds data you care about; the `encrypt-plant-record-coordinates` migration rewrites coordinates and the `ENCRYPTION_KEY` must never be lost or rotated.
4. Generate the localhost certificate: `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup-local-tls.ps1`.
   - If it stops with `keytool ... cacerts (Access is denied)`, mkcert is trying to add its CA to the Java keystore (`JAVA_HOME` is set) and that needs administrator rights. Either run the script from an administrator terminal, or clear it for that terminal only: `Remove-Item Env:JAVA_HOME`, then rerun. If `.local/tls/` already contains a certificate the script refuses to overwrite it.
5. Start the stack with the database enabled:
   `$env:HTTPS_DB_ENABLED='true'; docker compose -f compose.yaml -f compose.https.yaml --profile backend --profile https up --build -d`
   Omit `HTTPS_DB_ENABLED` for REST-only mode (no database).
6. Create the first administrator once, interactively, from `backend/`: `npm run admin:create-initial` (see README). It must target the proof database, so load the proof settings into that terminal first:
   `Get-Content ..\.local\iot-proof\backend.env | ForEach-Object { if ($_ -match '^([^#=]+)=(.*)$') { Set-Item "Env:$($Matches[1])" $Matches[2] } }`
   Note this exact snippet has not been exercised end to end.

## Verify

- `docker compose -f compose.yaml -f compose.https.yaml --profile backend --profile https ps` shows `web`, `backend`, and `tls-proxy` running.
- Backend logs (`docker logs <project>-backend-1`) contain `MySQL connection verified`.
- Open `https://localhost:8443`; the certificate should be trusted.
- `curl.exe --ssl-no-revoke https://localhost:8443/api/health` returns `{"status":"ok"}`. Windows `curl` needs `--ssl-no-revoke` because mkcert certificates carry no revocation endpoint; without it curl fails with exit code 35 (`CRYPT_E_NO_REVOCATION_CHECK`). Browsers and `Invoke-WebRequest` are unaffected.
- `POST /api/login` with unknown credentials returns 401 `INVALID_CREDENTIALS`; a 500 means migrations or `ENCRYPTION_KEY` are missing.

## Stop

`docker compose -f compose.yaml -f compose.https.yaml --profile backend --profile https down`, and `npm run proof:down` from `backend/` for the proof database and broker.

## Limitations

Mocked or REST-only checks do not exercise MQTT; the HTTPS profile leaves MQTT disabled. A successful authenticated login depends on the administrator created in step 6.
