# IoT + human detection handover

Status as of 2026-11-14, branch `human-detection-e2e`. This takes the firmware v2.5.0 and `niah_camera` code you sent and connects them to the backend and the web dashboard. The chain was run on real hardware: ESP32 and webcam, through authenticated Mosquitto, the backend, MySQL, and the IoT Monitoring tab.

## What now exists

```
ESP32 (firmware/iot_node) --telemetry--> Mosquitto --> backend --> MySQL (telemetry_readings) --> GET /api/telemetry --\
Webcam + ai-camera/plant_guard.py --camera alerts--> Mosquitto --> backend --> MySQL (camera_alerts) --> GET /api/camera-alerts --> IoT Monitoring tab
plant_guard.py --"alarm" on niah/devices/node-001/cmd--> ESP32 buzzer + red LED
```

| Area | Where |
| --- | --- |
| Firmware and your MQTT notes | `firmware/` (secrets split out, see below) |
| Camera service | `ai-camera/` (your `plant_guard.py` and `detector.py`, edited) |
| Camera alert contract, API, broker permissions | `backend/docs/camera-alert-contract.md` |
| Backend ingestion | `backend/src/validators/cameraAlert.js`, `services/cameraAlertService.js`, `iot/telemetrySubscriber.js`, `iot/mqttClient.js` |
| Broker users and device registration | `backend/scripts/iotClients.js` (`npm run proof:iot-clients`) |
| Dashboard | `biodiversity-web/src/components/IoTDashboard.tsx` (tab "IoT Monitoring") |

## What changed in your code (please review)

1. **`config.h` no longer holds secrets.** It includes `secrets.h`, which is gitignored. Copy `firmware/iot_node/secrets.example.h` to `secrets.h`. Thresholds and pins are unchanged.
2. **`rain_raw` contract mismatch.** Firmware 2.5.0 with the analog rain input sends `rain_raw`, but `MQTT_INTEGRATION.md` says it no longer exists. The backend validator needs an exact field list, so it rejected every ESP32 message until `rain_raw` was made an optional integer 0 to 4095 (stored in a new nullable column). Please either update the doc or tell us if the firmware is meant to drop the field.
3. **`plant_guard.py` publishes a different payload.** It now sends the exact version-one contract: `schema_version`, a fresh `message_id` UUID per alert, `device_id`, `event`, `model`, `objects` {person, tool, animal}, `labels`, `confidence`, `node_event`. The old `persons` and `photo` fields are gone. The photo path was a local file path, useless to the backend.
4. **Settings come from the environment or `ai-camera/.env`** (broker host, port, credentials, `DEVICE_ID`, `CAM_INDEX`, `MODEL`, `HEADLESS`, `RUN_SECONDS`) instead of constants in the file. Detection thresholds, groups and timing windows are untouched.
5. **Evidence photos stay on the camera machine** in `ai-camera/captures/` (gitignored). They can show people, so they are never published or committed.
6. **Models are not in git.** Only `models/yolov8n.json` is tracked. Copy `yolov8n.onnx` (or another model) from your `niah_camera/models/` into `ai-camera/models/`.

## Run it on your machine

Needs Docker Desktop, Node 24, Python 3.11+, and Arduino CLI with the ESP32 core (3.x) for flashing.

1. `cd backend; npm ci`
2. First time: `npm run proof:setup`, then `npm run proof:up`, `npm run proof:migrate`. If `.local/iot-proof/` already exists from an older checkout, use `npm run proof:upgrade` instead of `proof:setup`.
3. `npm run proof:iot-clients` creates broker logins for `node-001` and the camera and registers the device. Passwords are written to `.local/iot-proof/iot-clients.env` (gitignored, never printed). Run `npm run admin:create-initial` (interactive) for a dashboard login.
4. Firmware: create `firmware/iot_node/secrets.h` from the example. Use your 2.4 GHz network, the laptop's IPv4 on it as `MQTT_HOST`, `MQTT_PORT 18884`, and the `NODE_MQTT_*` values. Set `PROOF_MQTT_LAN_BIND` in `.local/iot-proof/compose.env` to that IPv4, run `npm run proof:upgrade` to generate the IP-bound certificate and ignored `mqtt_ca_cert.h`, then rerun `npm run proof:up`. Windows Firewall must allow inbound TCP 18884. Flash with `arduino-cli compile` and `upload` using `--fqbn esp32:esp32:nodemcu-32s -p <port>`. If the hotspot IP changes, regenerate the TLS directory and CA header before reflashing.
5. Camera: `cd ai-camera; python -m venv .venv; .\.venv\Scripts\python -m pip install -r requirements.txt`, copy `.env.example` to `.env` with `MQTT_USERNAME=proof-camera` and the `CAMERA_MQTT_PASSWORD` value, then `.\.venv\Scripts\python plant_guard.py`.
6. Backend: `npm run proof:start` (API on 127.0.0.1:13000). Web: `docker compose up -d web`, open `http://localhost:5173`, sign in, open IoT Monitoring.

## Verified

- Camera detection, authenticated MQTT publish, backend validation, and persistence in `camera_alerts` (rows seen in MySQL).
- ESP32 telemetry over Wi-Fi to the broker, accepted and persisted including `rain_raw`.
- `test_alert` reaches the node and the buzzer and LED work.
- Unit tests for the validators, services, MQTT routing, API roles and migrations: 187 of 188 pass. The one failure is an `auth.test.js` rate-limit test that also fails on a clean `main`.
- Dashboard builds with lint, `tsc` and `vite build` clean, and shows the stored data.

## Not verified or known gaps

- The camera-triggered `alarm` path on real urgent events (person with a cutting tool, tool alone, person plus a node event), and the `tamper_confirmed` alert end to end. A plain person detection deliberately does not trigger the buzzer.
- Detection accuracy and the thresholds in `detector.py` in field conditions; only `yolov8n` on one webcam was exercised. The model comparison and charts scripts from your zip are not in the repo.
- The retained `niah/devices/<id>/status` topic (online/offline) is not consumed by the backend, so the dashboard cannot show a device as offline. It only shows the age of the last reading.
- Sensor values looked wrong on the bench: `raining: true`, soil moisture 100 %, `rain_raw` about 740, with the node on a desk. Check the wiring and recalibrate `SOIL_*` and `RAIN_*`.
- The dashboard has no evidence photos. Showing them needs an authenticated upload design (the backend already has an image upload service for field records).
- Plain MQTT without TLS, local proof broker only. Per-device passwords and topic permissions are used, but this is not production hardening.
- Frontend: after editing files on the host while the `web` container runs, restart it (`docker restart <project>-web-1`); Vite does not see changes on the Windows bind mount.

## Practical notes

- Opening the ESP32's serial port (monitor or upload) restarts the board. A command sent while it reconnects is lost; wait for `Connecting to MQTT broker... connected.`
- Sensible next work: the `alarm` and tamper test above, status-topic ingestion for online/offline, a decision on photos, and retuning thresholds with real data.
