# MQTT proof verification — 12 October 2026

Verified on Node.js 24.21.0 against the isolated local proof environment.

| Check | Result |
| --- | --- |
| Backend ESLint | Passed |
| Jest/Supertest, without external services | 64 tests passed across eight suites; normal process exit |
| Explicit Device and TelemetryReading migrations | Applied successfully to dedicated MySQL 8 database |
| Development device provisioning | Passed |
| Real Mosquitto → backend → MySQL path | Matching synthetic row confirmed within ten seconds |
| Database device/message uniqueness index | Confirmed by real schema inspection |
| Identical UUID replay | One stored row |
| Conflicting UUID replay | Rejected; stored content preserved |
| Malformed payload | Delivered, rejected, no stored row |
| Broker-authorized but unregistered device | Delivered, rejected, no stored row |
| Disabled registered device | Delivered, rejected, no stored row; proof device restored |
| Publisher cross-device topic ACL | Forbidden publication not delivered to subscriber |
| In-flight handler draining and database failure | Covered by infrastructure-independent tests |

Docker Desktop was initially stopped and was started for this verification. Containers bind only to loopback; generated secrets remain in ignored local files. The integration runner closes publisher clients and its HTTP/MQTT/database resources. Proof containers are stopped after verification; their dedicated database volume is preserved.

This evidence covers a development publisher and real broker/database, not ESP32 firmware or sensors. There is no claim of production security, TLS, alerts, realtime authorization, or lossless delivery during database/broker outages. Steve/Muzamil/Max endpoints remain documented contracts only.
