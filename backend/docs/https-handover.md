# HTTPS on the local server: handover

Status as of 2026-11-14, branch `security_testing`. Scope: everything is hosted locally, so the goal is HTTPS on the current local stack, not a public deployment. For the step-by-step commands see [https-proxy-test.md](https-proxy-test.md); this page covers what exists, what was verified, and what is left.

## What exists

| Piece | File | Notes |
| --- | --- | --- |
| Certificate script | `scripts/setup-local-tls.ps1` | Uses mkcert; installs a local CA in the Windows trust store and writes `.local/tls/localhost.pem` and `localhost-key.pem` (gitignored). Refuses to overwrite existing certs. |
| TLS proxy | `compose.https.yaml` (`tls-proxy`, profile `https`) | nginx 1.29, TLS 1.2/1.3, published only on `127.0.0.1:8443`. |
| Proxy routing | `docker/https-nginx.conf` | `/api/` to `backend:3000`, everything else to the Vite dev server `web:5173`, with WebSocket upgrade headers. Sets `X-Forwarded-Proto`. |
| Backend overrides | `compose.https.yaml` | `CORS_ORIGIN=https://localhost:8443`, `TRUST_PROXY=1`, `MQTT_ENABLED=false`, `DB_ENABLED=${HTTPS_DB_ENABLED:-false}`, DB at `host.docker.internal:13306` (the proof MySQL). |
| Vite HMR | `biodiversity-web/vite.config.ts` | When `VITE_HTTPS_PROXY=true`, HMR connects through port 8443. |
| Backend HTTPS rule | `backend/src/app.js` | With `NODE_ENV=production` the API returns 426 `HTTPS_REQUIRED` for non-secure requests and requires `TRUST_PROXY`. |

## What was verified (2026-11-14, Windows 11, Docker 28)

- Containers `tls-proxy`, `backend`, `web` start; frontend loads at `https://localhost:8443/` with a trusted certificate.
- `GET /api/health` over HTTPS returns `{"status":"ok"}`.
- With `HTTPS_DB_ENABLED=true`, the backend logs `MySQL connection verified`, and `POST /api/login` with fake credentials returns 401 `INVALID_CREDENTIALS` (a real database lookup through the proxy).

## What was NOT verified

- A successful login or any authenticated request over HTTPS. The proof database has no known account; create one with `npm run admin:create-initial` (see the runbook, step 6, which is untested).
- Refresh-token flow, password reset, and the Access Control UI over HTTPS.
- The 426 `HTTPS_REQUIRED` path: the compose profile runs the backend in development mode, so the production HTTPS enforcement is not exercised by this stack.
- Socket.IO through the proxy (application connections are intentionally rejected by the backend for now).
- The mobile app (`biodiversity-mobile`) against `https://localhost:8443`. Phones and emulators will not trust the mkcert CA, and `localhost` means the device itself; this needs its own plan (install the CA on the device, use the LAN hostname/IP, and add it to the certificate names).
- Any security scan (ZAP), or confirmation that headers/ciphers meet policy.

## Problems already hit and their fixes

1. Backend exits at startup with only "check environment": `ENCRYPTION_KEY` missing from `.local/iot-proof/backend.env`. Run `npm run proof:upgrade` (or `proof:setup` on a fresh machine).
2. Login returns 500: migrations `20261106000000-create-auth-tokens` and `20261106000001-encrypt-plant-record-coordinates` not applied. Run `npm run proof:migrate`. The second migration encrypts coordinates, so back up first and never lose or rotate the key.
3. `setup-local-tls.ps1` fails on `keytool ... cacerts (Access is denied)` when `JAVA_HOME` is set. The Windows CA install still succeeds; rerun in an administrator terminal or with `Remove-Item Env:JAVA_HOME`. The script's `$LASTEXITCODE` check makes this a hard failure even though only the Java store failed.
4. `curl` on Windows exits 35 (`CRYPT_E_NO_REVOCATION_CHECK`); use `--ssl-no-revoke`. Browsers are fine.
5. `npm ci` in `backend/` fails with `EPERM` if a local `proof:start` backend is running (locked `bcrypt` binary) and leaves `node_modules` half deleted. Stop it first.

## Suggested next steps for "HTTPS on the local server"

1. Create an administrator and test login, refresh, and an authenticated page end to end over `https://localhost:8443`.
2. Decide the target: the dev stack only, or also the built frontend. The `production` service (`compose.yaml`, port 8081) still serves plain HTTP; either put the TLS proxy in front of it or document that it is not the HTTPS path.
3. Close plain-HTTP side doors you do not want: Vite on `127.0.0.1:5173`, the API on `127.0.0.1:3000`/`13000`, and port 8081. They are loopback-only by default, which is reasonable for local hosting; confirm `BACKEND_BIND_ADDRESS` is not set to `0.0.0.0`.
4. Consider running the backend with `NODE_ENV=production` behind the proxy to exercise the 426 enforcement and the production CORS/`TRUST_PROXY` rules (these require HTTPS origins and a hop count, both already set in `compose.https.yaml`). Add HSTS and an HTTP-to-HTTPS redirect in `docker/https-nginx.conf` only if clients will reach it over a hostname other than `localhost`, since HSTS on `localhost` can affect other local apps.
5. If other machines or phones must connect, add the host's LAN name/IP to the mkcert command in `setup-local-tls.ps1`, bind the proxy beyond `127.0.0.1`, and distribute the mkcert root CA to those devices.
6. Add a test or scripted check for the proxy (health over TLS, redirect/426 behaviour) and record real results, per the Definition of Done.

## Reference

- AGENTS.md lists HTTPS, encryption, audit logging and ZAP under security-lead ownership; coordinate before broad changes.
- Never commit `.local/`; it holds the TLS key, the JWT secret, the `ENCRYPTION_KEY`, DB passwords, and a database backup.
- Local CA root: `mkcert -CAROOT` shows where it lives. Treat its private key as sensitive; anyone with it can mint certificates your machine trusts. Remove with `mkcert -uninstall` when no longer needed.
