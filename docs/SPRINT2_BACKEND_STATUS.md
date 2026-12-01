# Sprint 2 backend status

Updated: 29 October 2026

## Verified baseline

- Express can run in REST-only mode, and MySQL/MQTT remain opt-in.
- User/Role authentication, administrator account management, and audit events are implemented. Domain RBAC remains incomplete.
- Enabled registered devices can persist validated legacy version-one or hardware version-two telemetry through Sequelize.
- Exact `(device_id, message_id)` replays are idempotent; conflicting UUID reuse is rejected.
- Before Sprint 2 changes, backend ESLint passed and 105 Jest/Supertest tests passed across 15 suites without external infrastructure.

## Sprint 2 improvement

MQTT now recovers from transport loss after a successful startup. The client retries using the positive, bounded `MQTT_RECONNECT_PERIOD_MS` setting (default 1000 ms), disables implicit mqtt.js resubscription, and explicitly requests the configured topic at QoS 1 after each connection. Recovery is logged only when the broker accepts that subscription. Rejected resubscriptions are logged as unavailable. Shutdown removes the reconnect listener before closing the client and still drains in-flight telemetry handlers before MySQL closes.

Initial MQTT connection or subscription failure continues to leave REST available and requires a process restart. This preserves the existing bounded startup behavior rather than introducing an unlimited startup retry loop.

## Confirmed hardware integration

Hadeil supplied `iot_node` firmware 2.4.1. It confirms QoS 1, non-retained telemetry on `niah/devices/<deviceId>/telemetry`, retained status on `/status`, commands on `/cmd`, a 15-minute periodic interval, and immediate event messages. The node has no real-time clock.

The backend default subscription and isolated proof now use `niah/devices/+/telemetry`. Version two validates and stores the complete light, soil, rain, temperature, humidity, IMU, RSSI, event, and local-alert payload. Topic and payload device IDs must match. Failed DHT/IMU readings may be null under the documented consistency rules.

Hadeil must add `schema_version: 2` and a unique RFC-variant `message_id` to each firmware telemetry message. The backend stores `observed_at` as null and assigns `received_at`; this does not claim device observation time. See `backend/docs/hardware-mqtt-contract-v2.md` for the exact envelope.

## Remaining blockers and next actions

- Hadeil must add `schema_version` and `message_id`, then provide a new firmware build for physical verification.
- Add an infrastructure scenario that deliberately restarts Mosquitto and verifies the backend restores its subscription; the current real proof validates ingestion but does not interrupt the broker.
- Test with the physical ESP32 after the updated firmware arrives. Do not treat synthetic publishing as hardware verification.
- Define an explicit policy for telemetry writes that fail while the broker connection remains healthy. They are currently logged and are not retried.
- Keep backend remote commands, alerts, and Socket.IO event contracts blocked until authorization and behavior are agreed.

## Verification for this change

- `npx jest --runInBand tests/mqtt.test.js tests/config.test.js tests/server.test.js`: 23 tests passed across 3 suites.
- `npm test -- --runInBand`: 117 tests passed across 16 suites after the hardware-contract update.
- `npm run lint`: passed.
- `git diff --check`: passed.
- `npm run test:integration`: passed against isolated Mosquitto 2 and MySQL 8 using the version-two Niah envelope. It confirmed persistence plus replay/conflict, malformed, unknown/disabled-device, and topic-ACL paths. This proof does not deliberately restart the broker.
- The host currently provides Node.js 22.19.0, while the repository requires Node.js 24. Repeat the verification under Node 24 before treating it as release evidence.
