# AI camera service

Webcam person/tool/animal detection using YOLO ONNX models (onnxruntime; no PyTorch). Based on Hadeil's `plant_guard.py`. It publishes alerts to MQTT (contract: `backend/docs/camera-alert-contract.md`) and sends the node an `alarm` command for urgent events. Evidence photos are saved to `captures/` on this machine only and are never published or committed.

## Setup (Windows, Python 3.11+)

```powershell
cd ai-camera
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
Copy-Item .env.example .env   # then fill in the broker credentials
```

Models are large and not committed. `models/yolov8n.onnx` and its `.json` are needed; copy them from Hadeil's `niah_camera/models/` (other models there can be used by passing their name).

Credentials: after `npm run proof:iot-clients` in `backend/`, copy `CAMERA_MQTT_USER` and `CAMERA_MQTT_PASSWORD` from `.local/iot-proof/iot-clients.env` into `.env` as `MQTT_USERNAME` and `MQTT_PASSWORD`. Never commit `.env`.

## Run

```powershell
.\.venv\Scripts\python plant_guard.py            # video window; q quits, s saves a photo
$env:HEADLESS='1'; .\.venv\Scripts\python plant_guard.py   # no window (background)
```

Settings come from `.env` or environment variables: `MQTT_HOST`, `MQTT_PORT` (TLS proof broker: 18884), `MQTT_USERNAME`, `MQTT_PASSWORD`, `MQTT_CA_FILE` (the generated `.local/iot-proof/tls/ca.crt`), `DEVICE_ID` (default `node-001`), `CAM_INDEX` (0 = first camera; try 1 for a second one), `MODEL`, `HEADLESS`, `RUN_SECONDS`. Plaintext MQTT is rejected. Detection thresholds and groups live in `detector.py` and `plant_guard.py` and have not been validated in field conditions.
