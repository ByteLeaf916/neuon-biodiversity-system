# Camera detection alert contract (version 1)

Published by the AI camera service (`ai-camera/`, Python/ONNX, outside Node) to `niah/devices/<device-id>/camera`, QoS 1, not retained. The backend subscribes to `niah/devices/+/camera` (`MQTT_CAMERA_TOPIC`), validates the payload, requires an enabled registered device, and stores it in `camera_alerts` with a server receive time. The topic device must equal `device_id`.

```json
{
  "schema_version": 1,
  "message_id": "9f4b8f66-4f1d-4c4e-8f0c-0a6f2f6d9a11",
  "device_id": "node-001",
  "event": "person_detected",
  "model": "yolov8n",
  "objects": { "person": 1, "tool": 0, "animal": 0 },
  "labels": ["person 0.91"],
  "confidence": 0.91,
  "node_event": null
}
```

All fields are required and no others are accepted. `message_id` is a UUID used for idempotent redelivery (an identical replay is a duplicate; a changed payload with the same ID is rejected). `event` is one of `person_detected`, `tool_detected`, `animal_detected`, `possible_poacher`, `tamper_confirmed`, `node_event_animal`, `node_event_no_person`. `node_event` is `null` or one of `jolt`, `tilt`, `light_covered`, `light_at_night`. `confidence` is 0 to 1, counts are integers, `labels` holds at most 20 strings of at most 64 characters. Payloads over 16 KiB are rejected.

**No image data or file paths are part of the contract.** Evidence photos stay on the camera machine; showing them on the website needs a separate, authenticated upload design.

## API

`GET /api/camera-alerts?limit=1..100&deviceId=...` returns `{ "data": [...] }`, newest first, for administrators and conservation officers only.

## Broker permissions

`npm run proof:iot-clients` (from `backend/`, after `proof:setup`/`proof:upgrade`, `proof:up` and `proof:migrate`) adds broker users and registers `node-001`:

- `node-001` (ESP32): write its own `telemetry` and `status`, read its own `cmd`.
- `proof-camera`: write `node-001/camera` and `node-001/cmd`, read `node-001/telemetry`.
- `proof-backend` additionally reads `niah/devices/+/camera`.

Passwords are generated into the ignored `.local/iot-proof/iot-clients.env` and never printed; existing users are never rotated. Set `PROOF_MQTT_LAN_BIND` in `.local/iot-proof/compose.env` to the laptop's IPv4 on the ESP32's network before running `npm run proof:setup` or `proof:upgrade`. The generated server certificate includes that exact IP. The TLS-only broker is available on loopback and that LAN address at port 18884; the default second address is harmless loopback. Windows Firewall must allow inbound TCP 18884 on that network.

## Verified and not verified

Verified: unit tests (validator, ingestion, routing, API, migration, ACL helpers); a live run on 2026-11-14 where the real camera script published authenticated alerts through Mosquitto and three rows were persisted in MySQL. Not verified: delivery from the physical ESP32, camera-to-node `alarm` command effect on hardware, authenticated browser display, delivery during outages, or detection accuracy in field conditions.
