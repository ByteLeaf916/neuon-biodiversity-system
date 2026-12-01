# plant_guard.py - webcam detection for the IoT node (demo version)
# Watches the plant with the webcam and finds people, cutting tools and animals,
# then combines this with the node's MQTT events (jolt, tilt, light_covered, light_at_night).
# Runs any model from the models folder (ONNX), so PyTorch is not needed.
#   py -3.12 plant_guard.py              -> uses MODEL below
#   py -3.12 plant_guard.py yolo26n      -> uses models\yolo26n.onnx
# Keys in the video window: q = quit, s = save a photo

import json
import os
import queue
import re
import sys
import time
import uuid
from datetime import datetime

import cv2
import paho.mqtt.client as mqtt

from detector import GROUPS, Detector, count_groups, draw

HERE = os.path.dirname(os.path.abspath(__file__))


def load_env_file(path):
    """Load KEY=VALUE lines from an ignored .env file without overriding real environment variables."""
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip())


load_env_file(os.path.join(HERE, ".env"))

# Settings (environment variables or ai-camera/.env; see .env.example)
MODEL = os.environ.get("MODEL", "yolov8n")             # model file name in the models folder
CAM_INDEX = int(os.environ.get("CAM_INDEX", "0"))      # 0 = laptop camera, 1 = USB webcam (C270)
BROKER = os.environ.get("MQTT_HOST", "127.0.0.1")      # machine running Mosquitto
BROKER_PORT = int(os.environ.get("MQTT_PORT", "18884"))
MQTT_USERNAME = os.environ.get("MQTT_USERNAME", "")
MQTT_PASSWORD = os.environ.get("MQTT_PASSWORD", "")
MQTT_CA_FILE = os.environ.get("MQTT_CA_FILE", "")
DEVICE_ID = os.environ.get("DEVICE_ID", "node-001")    # the node this camera watches
SCHEMA_VERSION = 1                                     # camera alert contract version (backend/docs)
HEADLESS = os.environ.get("HEADLESS", "0") == "1"      # 1 = no video window (background service)
RUN_SECONDS = float(os.environ.get("RUN_SECONDS", "0"))  # 0 = run until stopped; otherwise stop after N seconds
MODEL_NAME_RE = re.compile(r"[^A-Za-z0-9._-]")
HOLD_S = {"person": 1.0, "tool": 0.5, "animal": 1.0}   # must be seen this long to count
GAP_S = 0.5                # a missed frame shorter than this does not reset the timer
MATCH_WINDOW_S = 10.0      # node event + person within this time = tampering
POACHER_WINDOW_S = 3.0     # person + cutting tool within this time = possible poacher
COOLDOWN_S = 10.0          # min gap between two alerts of the same "seen" type
TAMPER_EVENTS = {"jolt", "tilt", "light_covered", "light_at_night"}
PHOTO_DIR = os.path.join(HERE, "captures")   # evidence photos stay on this machine (never published)

TOPIC_EVENTS = "niah/devices/+/telemetry"
TOPIC_CAMERA = f"niah/devices/{DEVICE_ID}/camera"
TOPIC_CMD = f"niah/devices/{DEVICE_ID}/cmd"      # commands to the node

LABELS = {
    "possible_poacher": "POSSIBLE POACHER: PERSON + CUTTING TOOL",
    "tool_detected": "CUTTING TOOL NEAR THE PLANT",
    "tamper_confirmed": "TAMPERING: PERSON + NODE EVENT",
    "person_detected": "PERSON NEAR THE PLANT",
    "animal_detected": "ANIMAL NEAR THE PLANT",
    "node_event_animal": "NODE EVENT, ANIMAL SEEN (NO PERSON)",
    "node_event_no_person": "NODE EVENT, NOTHING SEEN",
}
URGENT = {"possible_poacher", "tool_detected", "tamper_confirmed"}   # red banner + node buzzer; others orange


class Guard:
    """Decides when to raise an alert (no camera or MQTT code in here)."""

    def __init__(self):
        self.first = {g: None for g in GROUPS}      # when the group was first seen in this run
        self.seen = {g: -1e9 for g in GROUPS}       # last frame the group was in view
        self.confirmed = {g: -1e9 for g in GROUPS}  # last time the group counted (held long enough)
        self.node_event = None                      # last tamper event from the node
        self.node_event_time = 0.0
        self.waiting = False                        # node event not matched yet
        self.last_alert = {}                        # alert type -> time sent

    def update(self, counts, now):
        # returns the groups that count right now
        now_groups = set()
        for g in GROUPS:
            if counts[g] > 0:
                if self.first[g] is None or now - self.seen[g] > GAP_S:
                    self.first[g] = now
                self.seen[g] = now
                if now - self.first[g] >= HOLD_S[g]:
                    self.confirmed[g] = now
                    now_groups.add(g)
            elif self.first[g] is not None and now - self.seen[g] > GAP_S:
                self.first[g] = None
        return now_groups

    def recent(self, g, now, window):
        return now - self.confirmed[g] <= window

    def node_event_in(self, name, now):
        self.node_event = name
        self.node_event_time = now
        self.waiting = True

    def _ready(self, kind, now):
        if now - self.last_alert.get(kind, -1e9) < COOLDOWN_S:
            return False
        self.last_alert[kind] = now
        return True

    def check(self, groups, now):
        # returns the alert types to send now
        alerts = []
        if self.waiting:
            if self.recent("person", now, MATCH_WINDOW_S):
                alerts.append("tamper_confirmed")          # person seen around the event
                self.waiting = False
            elif now - self.node_event_time > MATCH_WINDOW_S:
                if self.recent("animal", now, MATCH_WINDOW_S):
                    alerts.append("node_event_animal")     # probably an animal
                else:
                    alerts.append("node_event_no_person")  # maybe wind or a falling branch
                self.waiting = False

        poacher = ("tool" in groups and self.recent("person", now, POACHER_WINDOW_S)) or \
                  ("person" in groups and self.recent("tool", now, POACHER_WINDOW_S))
        if poacher:
            if self._ready("possible_poacher", now):
                alerts.append("possible_poacher")
        else:
            if "tool" in groups and self._ready("tool_detected", now):
                alerts.append("tool_detected")
            if "person" in groups and self._ready("person_detected", now):
                alerts.append("person_detected")
        if "animal" in groups and self._ready("animal_detected", now):
            alerts.append("animal_detected")
        return alerts


def save_photo(frame, kind):
    os.makedirs(PHOTO_DIR, exist_ok=True)
    name = datetime.now().strftime("%Y%m%d_%H%M%S") + f"_{kind}.jpg"
    path = os.path.join(PHOTO_DIR, name)
    cv2.imwrite(path, frame)
    return path


def draw_status(view, counts, model, mqtt_ok, guard, banner, urgent):
    h, w = view.shape[:2]
    cv2.rectangle(view, (0, 0), (w, 30), (0, 0, 0), -1)
    node = "broker" if mqtt_ok else "no broker"
    text = (f"{model} | person {counts['person']} tool {counts['tool']} animal {counts['animal']} "
            f"| {node} | node: {guard.node_event or '-'}")
    cv2.putText(view, text, (8, 21), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 255, 255), 1)
    if banner:
        cv2.rectangle(view, (0, h - 40), (w, h), (0, 0, 255) if urgent else (0, 140, 255), -1)
        cv2.putText(view, banner, (10, h - 12), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2)


def find_model(name):
    for folder in (os.path.join(HERE, "models"), HERE):
        path = os.path.join(folder, name + ".onnx")
        if os.path.exists(path):
            return path
    return None


def main():
    model_name = sys.argv[1] if len(sys.argv) > 1 else MODEL
    model_path = find_model(model_name)
    if model_path is None:
        print(f"{model_name}.onnx not found - put it in the models folder")
        return
    detector = Detector(model_path)
    print(f"model {detector.name} ({detector.engine}, {len(detector.names)} classes)")

    events = queue.Queue()   # node events from the MQTT thread

    # MQTT (the camera still runs if the broker is off)
    def on_connect(client, userdata, flags, reason_code, properties):
        if reason_code.is_failure:
            print("broker refused the connection:", reason_code)
        else:
            client.subscribe(TOPIC_EVENTS, qos=1)
            print("connected to broker, listening for node events")

    def on_message(client, userdata, msg):
        try:
            data = json.loads(msg.payload)
        except ValueError:
            return
        if data.get("device_id") == DEVICE_ID and data.get("event") in TAMPER_EVENTS:
            events.put(data["event"])

    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=f"camera-{DEVICE_ID}")
    if MQTT_USERNAME:
        client.username_pw_set(MQTT_USERNAME, MQTT_PASSWORD)
    if not MQTT_CA_FILE:
        raise RuntimeError("MQTT_CA_FILE is required; plaintext MQTT is not supported")
    client.tls_set(ca_certs=MQTT_CA_FILE)
    client.on_connect = on_connect
    client.on_message = on_message
    try:
        client.connect(BROKER, BROKER_PORT, keepalive=30)
        client.loop_start()
        mqtt_ok = True
    except OSError:
        mqtt_ok = False
        print("broker not reachable - camera only (no node events, alerts not sent)")

    def send_alert(kind, frame, dets, node_event):
        counts = count_groups(dets)
        # Exact contract validated by the backend (schema_version 1). No image data or file paths.
        msg = {
            "schema_version": SCHEMA_VERSION,
            "message_id": str(uuid.uuid4()),
            "device_id": DEVICE_ID,
            "event": kind,
            "model": MODEL_NAME_RE.sub("-", detector.name)[:64],
            "objects": {group: counts[group] for group in ("person", "tool", "animal")},
            "labels": [f"{d['name']} {d['conf']:.2f}"[:64] for d in dets][:20],
            "confidence": round(min(1.0, max((d["conf"] for d in dets), default=0.0)), 2),
            "node_event": node_event,
        }
        photo = save_photo(frame, kind)   # kept locally as evidence; the path is not sent
        print("ALERT:", json.dumps(msg), "| photo saved locally:", os.path.basename(photo))
        if mqtt_ok:
            client.publish(TOPIC_CAMERA, json.dumps(msg), qos=1)
            if kind in URGENT:
                client.publish(TOPIC_CMD, "alarm", qos=1)   # node sounds its buzzer and red LED

    backend = cv2.CAP_DSHOW if os.name == "nt" else cv2.CAP_ANY
    cap = cv2.VideoCapture(CAM_INDEX, backend)
    if not cap.isOpened():
        print("camera", CAM_INDEX, "not found - change CAM_INDEX")
        return
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)

    guard = Guard()
    event_frame, event_dets = None, []   # photo taken the moment a node event arrives
    last_frame = {}                      # group -> (photo, detections) from when it was last seen
    banner, banner_until, urgent = "", 0.0, False
    started = time.time()
    print("running headless" if HEADLESS else "running - press q in the video window to quit")

    while True:
        ok, frame = cap.read()
        if not ok:
            print("no image from camera")
            break
        now = time.time()

        dets, ms = detector.detect(frame)
        counts = count_groups(dets)
        view = frame.copy()
        draw(view, dets)

        while not events.empty():
            ev = events.get()
            print("node event:", ev)
            guard.node_event_in(ev, now)
            event_frame, event_dets = view.copy(), dets

        groups = guard.update(counts, now)
        for g in groups:
            last_frame[g] = (view.copy(), dets)
        for kind in guard.check(groups, now):
            if kind == "node_event_animal" and "animal" in last_frame:
                send_alert(kind, *last_frame["animal"], guard.node_event)      # photo of the animal
            elif kind == "node_event_no_person" and event_frame is not None:
                send_alert(kind, event_frame, event_dets, guard.node_event)    # photo from the event moment
            else:
                send_alert(kind, view, dets, guard.node_event if kind == "tamper_confirmed" else None)
            banner, banner_until, urgent = LABELS[kind], now + 3, kind in URGENT

        if HEADLESS:
            if RUN_SECONDS and now - started >= RUN_SECONDS:
                break
            continue
        draw_status(view, counts, detector.name, mqtt_ok, guard, banner if now < banner_until else "", urgent)
        cv2.imshow("plant guard - q to quit, s to save", view)
        key = cv2.waitKey(1) & 0xFF
        if key == ord("q"):
            break
        if key == ord("s"):
            print("saved", save_photo(view, "manual"))
        if RUN_SECONDS and now - started >= RUN_SECONDS:
            break

    cap.release()
    cv2.destroyAllWindows()
    if mqtt_ok:
        client.loop_stop()
        client.disconnect()


if __name__ == "__main__":
    main()
