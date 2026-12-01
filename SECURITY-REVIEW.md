# Security Review Findings

**Scope:** Configuration, authentication and authorization, injection and input validation, cryptographic failures, and vulnerable components.

**Review method:** Read-only repository review plus `npm audit` against the root, backend, web, mobile, and legacy API lockfiles. The review does not replace dynamic OWASP ZAP testing, broker/hardware testing, or database integration testing.

## Findings

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 1 | 🟠 HIGH | backend/src/routes/index.js and backend/src/services/biodiversityService.js | routes/index.js:104-106; biodiversityService.js:411-466 | Botanists may receive exact approved plant observation coordinates through tagged-plant endpoints without the ownership restrictions applied to plant-record endpoints | 10/10 |
| 2 | 🟠 HIGH | biodiversity-api/server.js | 83-123 | Standalone legacy API allows unauthenticated plant read, create, and delete operations; CORS is unrestricted and the service listens on all interfaces | 10/10 |
| 3 | 🟡 MEDIUM | biodiversity-api/server.js | 47-58 | Legacy login compares submitted passwords directly with a plaintext password column | 9/10 |
| 4 | 🟡 MEDIUM | backend/src/config/env.js and backend/src/iot/mqttClient.js | env.js:128-130,157-159; mqttClient.js:7-12 | MQTT production configuration permits plaintext `mqtt://` transport and broker credentials | 9/10 |

## 1. Tagged-plant endpoints expose observation coordinates

**Severity:** HIGH

The tagged-plant routes authenticate users and apply the field-record role middleware, but the query and response path does not enforce the submitter restriction used by `/plant-records`. Approved observations are included in tagged-plant list and detail responses. Those observations include decrypted latitude and longitude fields.

An authenticated botanist could retrieve exact locations for observations submitted by other users, exposing sensitive threatened-species locations.

**Evidence:**

- `backend/src/routes/index.js:104-106`
- `backend/src/services/biodiversityService.js:411-466`
- `backend/src/controllers/plantRecordController.js:13-25`
- `backend/src/models/plantRecord.js:52-67`

**Recommended remediation:**

1. Apply the equivalent ownership or explicit location-view authorization check to tagged-plant endpoints.
2. Omit exact coordinates from general tagged-plant responses.
3. Return location-zone or reduced precision data only when the authorized role requires it.
4. Add positive and negative integration tests for cross-user coordinate access.

## 2. Legacy API lacks authentication and authorization

**Severity:** HIGH

The standalone legacy API exposes plant-listing, creation, and deletion handlers without authentication or authorization. It enables wildcard CORS and listens on `0.0.0.0:5000`.

If network-reachable, unauthenticated clients may read and modify or delete plant data.

**Evidence:**

- `biodiversity-api/server.js:9`
- `biodiversity-api/server.js:83-123`

**Recommended remediation:**

1. Remove or disable the legacy service if it is not required.
2. If retained, protect every plant route with authenticated JWT/session middleware and server-side RBAC.
3. Restrict CORS to approved origins.
4. Bind only to loopback or an approved private interface unless external access is deliberately required.

## 3. Legacy password handling uses plaintext

**Severity:** MEDIUM

The legacy login selects the `password` column and compares submitted credentials using direct string equality. This requires passwords to be stored in plaintext or reversible form.

A database or backup disclosure would expose users' actual passwords.

**Evidence:**

- `biodiversity-api/server.js:47-58`

**Recommended remediation:**

1. Migrate credentials to bcrypt or Argon2id password hashes.
2. Compare submitted passwords using a constant-time password-verification library.
3. Force password resets for existing accounts.
4. Remove the plaintext password column after migration.

## 4. MQTT may use plaintext transport

**Severity:** MEDIUM

The backend configuration defaults to `mqtt://localhost:1883`, and MQTT startup accepts `mqtt://` in addition to `mqtts://`. TLS/CA validation is only configured for an `mqtts://` URL. There is no production-only requirement for encrypted broker transport.

A plaintext broker connection can expose MQTT credentials and allow telemetry interception or tampering on the network path.

**Evidence:**

- `backend/src/config/env.js:128-130`
- `backend/src/config/env.js:157-159`
- `backend/src/iot/mqttClient.js:7-12`

**Recommended remediation:**

1. Require `mqtts://` when `NODE_ENV=production` and MQTT is enabled.
2. Reject production plaintext MQTT configuration during startup.
3. Require CA trust material and preserve hostname and certificate verification.
4. Provide unique broker credentials and topic ACLs for each device.

## Vulnerable components

`npm audit` was run read-only against the root, backend, web, mobile, and legacy API lockfiles. It reported dependency advisories, but this static review did not confirm an additional dependency issue as exploitable in a production execution path.

Run package-specific upgrades and reassess advisories with maintained details using:

```powershell
npm audit
cd backend
npm audit
```

Do not use `npm audit fix --force` without reviewing the proposed dependency and breaking-change impact.

## Validation limitations

- No live OWASP ZAP scan was run.
- No live authentication or authorization accounts were exercised.
- No real SQL injection, MQTT spoofing, TLS interception, or broker integration test was performed.
- The legacy API and newer `backend/` API must be considered separately.
