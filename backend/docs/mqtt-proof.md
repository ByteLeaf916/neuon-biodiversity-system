# Isolated local MQTT/MySQL proof

This is a development publisher proof, not ESP32 verification or production hardening. Values are explicitly synthetic. No alerts, thresholds, public telemetry endpoints, or Socket.IO events are enabled. The [shared contracts](shared-contracts.md) distinguish implemented MQTT behavior from future team endpoints.

Use Node 24 and Docker Desktop's Linux engine. Run on the host from `backend/`:

```sh
npm run proof:setup
npm run proof:up
npm run proof:migrate
npm run proof:provision
npm run test:integration
npm run proof:down
```

If an existing ignored proof setup predates authentication, field encryption, or the Niah hardware contract, run `npm run proof:upgrade` once. It adds missing random local JWT/encryption keys and updates the subscription/ACL namespace without rotating database or broker credentials. New setups already include these values.

The separate `neuon-mqtt-proof` Compose project uses MySQL 8 and Mosquitto 2, a dedicated `biodiversity_mqtt_proof` database/user/volume, and loopback ports 13306 (MySQL) and 18884 (MQTT over TLS). Existing frontend/backend Compose services are unchanged. Free these ports before starting; do not redirect the proof to shared data. The broker certificate and development CA are generated into ignored `.local/iot-proof/tls`; plaintext MQTT is not exposed.

Setup generates random secrets, including the proof-only JWT and AES-256-GCM encryption keys, into ignored `.local/iot-proof/` files and hashes broker passwords with Mosquitto's utility. It refuses to replace existing setup files so persisted MySQL credentials cannot accidentally be rotated. Protect these files; POSIX permission modes do not replace Windows ACLs. Proof commands read their dedicated files rather than `backend/.env` or ambient database configuration. Anonymous MQTT is disabled; the backend has read-only telemetry-topic access; each publisher has permission only for its own topic. A second broker-only identity tests rejection of an unregistered device. Plain MQTT is restricted to this local proof; TLS remains future work.

Migrations are explicit, not run during server startup. Provisioning adds `proof-device-001` without re-enabling an existing disabled device. Integration starts/stops its own backend and requires that enabled device. Do not leave a second proof backend consuming messages while running integration.

Integration publishes the synthetic version-two hardware envelope on `niah/devices/<id>/telemetry` and requires an exact persisted fixture row within ten seconds, not merely a publish acknowledgement. It checks duplicate/conflicting UUIDs, malformed payloads, unregistered devices, a temporarily disabled proof device, and cross-topic publisher ACLs. It restores the proof device's enabled flag and leaves synthetic readings for inspection. Broker/message observation and handler draining precede row assertions. A failed infrastructure or persistence check exits nonzero without PASS. `proof:down` stops containers but preserves the proof volume; do not remove shared volumes or run shared-data rollbacks.

For a manual two-terminal path, use `npm run proof:start` (host API at `127.0.0.1:13000`) then `npm run proof:check` in another terminal. The latter publishes a QoS 1 non-retained fixture and verifies its stored values. No database password is printed. MySQL query/cleanup delays can outlast the confirmation deadline, but a late row never counts as successful confirmation.

For other development devices use `npm run device:provision -- device-id "Development name"` with development mode, `DB_ENABLED=true`, configured MySQL, and applied migrations. Existing disabled devices stay disabled. Separately provision broker credentials/ACLs; backend registration alone does not authenticate a publisher.

Unit tests use mocks without infrastructure. Real Mosquitto/MySQL checks are separate under `npm run test:integration`. Neither proves physical sensors, delivery during outages, or end-to-end lossless persistence. QoS 1 duplicates are handled; failed database writes are logged and not automatically retried.
