# detector.py - runs any of the candidate ONNX models and sorts what it finds into groups
# Used by plant_guard.py and compare_models.py.
# Each model in the models folder can have a .json file next to it (made by export_models.py)
# with its class names, input size and output type. Without one, COCO / YOLOv8 is assumed.

import json
import os
import time

import cv2
import numpy as np

try:
    import onnxruntime as ort          # preferred: runs every model type
except Exception:
    ort = None                         # fall back to OpenCV (YOLOv8 / YOLO11 style models only)

# which object names count as which group (names in lower case)
GROUPS = {
    "person": {"person"},
    "tool": {"knife", "scissors", "machete", "parang", "axe", "saw", "chainsaw", "sickle"},
    "animal": {"animal", "bird", "cat", "dog", "horse", "sheep", "cow", "elephant", "bear", "zebra",
               "giraffe", "monkey", "macaque", "orangutan", "wild boar", "pig", "deer", "snake",
               "lizard", "squirrel"},
}

# minimum confidence per group (tools are small and harder to see, so their bar is lower)
GROUP_CONF = {"person": 0.50, "tool": 0.35, "animal": 0.40}

COLORS = {"person": (0, 200, 0), "tool": (0, 0, 255), "animal": (255, 160, 0)}

COCO_NAMES = [
    "person", "bicycle", "car", "motorcycle", "airplane", "bus", "train", "truck", "boat", "traffic light",
    "fire hydrant", "stop sign", "parking meter", "bench", "bird", "cat", "dog", "horse", "sheep", "cow",
    "elephant", "bear", "zebra", "giraffe", "backpack", "umbrella", "handbag", "tie", "suitcase", "frisbee",
    "skis", "snowboard", "sports ball", "kite", "baseball bat", "baseball glove", "skateboard", "surfboard",
    "tennis racket", "bottle", "wine glass", "cup", "fork", "knife", "spoon", "bowl", "banana", "apple",
    "sandwich", "orange", "broccoli", "carrot", "hot dog", "pizza", "donut", "cake", "chair", "couch",
    "potted plant", "bed", "dining table", "toilet", "tv", "laptop", "mouse", "remote", "keyboard",
    "cell phone", "microwave", "oven", "toaster", "sink", "refrigerator", "book", "clock", "vase",
    "scissors", "teddy bear", "hair drier", "toothbrush"]


def group_of(name):
    name = name.lower()
    for g, names in GROUPS.items():
        if name in names:
            return g
    return None


class Detector:
    def __init__(self, path):
        self.path = path
        self.name = os.path.splitext(os.path.basename(path))[0]
        self.size_mb = os.path.getsize(path) / 1e6

        # model info from the .json made by export_models.py (defaults = YOLOv8 on COCO)
        info = {"names": COCO_NAMES, "imgsz": 640, "kind": "yolo"}
        side = os.path.splitext(path)[0] + ".json"
        if os.path.exists(side):
            with open(side) as f:
                info.update(json.load(f))
        self.names = info["names"]
        self.imgsz = int(info["imgsz"])
        self.kind = info["kind"]      # "yolo" (needs NMS), "end2end" (YOLO26 / YOLOv10) or "rtdetr"

        self.lowest = min(GROUP_CONF.values())
        if ort is not None:
            self.engine = "onnxruntime"
            self.sess = ort.InferenceSession(path, providers=["CPUExecutionProvider"])
            self.inp = self.sess.get_inputs()[0].name
        else:
            self.engine = "opencv"
            self.net = cv2.dnn.readNetFromONNX(path)

    def _run(self, blob):
        if self.engine == "onnxruntime":
            return self.sess.run(None, {self.inp: blob})[0]
        self.net.setInput(blob)
        return self.net.forward()

    def detect(self, frame, floor=None):
        """Returns (detections, ms). Each detection: dict(name, group, conf, box=(x1, y1, x2, y2)).
        floor: keep detections down to this confidence instead of GROUP_CONF (used by compare_models)."""
        t0 = time.perf_counter()
        lowest = self.lowest if floor is None else floor
        h, w = frame.shape[:2]
        s = self.imgsz

        if self.kind == "rtdetr":                    # RT-DETR: stretch to a square
            img = cv2.resize(frame, (s, s))
            scale, padx, pady = None, 0, 0
        else:                                        # YOLO: keep the shape, pad to a square
            scale = s / max(h, w)
            nw, nh = int(round(w * scale)), int(round(h * scale))
            padx, pady = (s - nw) // 2, (s - nh) // 2
            img = np.full((s, s, 3), 114, np.uint8)
            img[pady:pady + nh, padx:padx + nw] = cv2.resize(frame, (nw, nh))
        blob = cv2.dnn.blobFromImage(img, 1 / 255.0, (s, s), swapRB=True)
        out = np.squeeze(self._run(blob), 0)

        boxes, scores, classes = [], [], []
        if self.kind == "yolo":                      # (4 + classes) x candidates
            out = out.T
            cls = out[:, 4:].argmax(1)
            conf = out[np.arange(len(out)), 4 + cls]
            keep = conf >= lowest
            for (cx, cy, bw, bh), c, k in zip(out[keep, :4], conf[keep], cls[keep]):
                boxes.append([cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2])
                scores.append(float(c))
                classes.append(int(k))
        elif self.kind == "end2end":                 # candidates x (x1, y1, x2, y2, score, class)
            for x1, y1, x2, y2, c, k in out:
                if c >= lowest:
                    boxes.append([x1, y1, x2, y2])
                    scores.append(float(c))
                    classes.append(int(k))
        else:                                        # rtdetr: boxes as cx, cy, w, h from 0 to 1
            if out.shape[1] == 6:                    # newer export: cx, cy, w, h, score, class
                conf, cls = out[:, 4], out[:, 5].astype(int)
            else:                                    # older export: cx, cy, w, h, one score per class
                cls = out[:, 4:].argmax(1)
                conf = out[np.arange(len(out)), 4 + cls]
            for (cx, cy, bw, bh), c, k in zip(out[:, :4], conf, cls):
                if c >= lowest:
                    boxes.append([(cx - bw / 2) * w, (cy - bh / 2) * h, (cx + bw / 2) * w, (cy + bh / 2) * h])
                    scores.append(float(c))
                    classes.append(int(k))

        # back to the original frame's pixels
        if scale is not None:
            boxes = [[(x1 - padx) / scale, (y1 - pady) / scale, (x2 - padx) / scale, (y2 - pady) / scale]
                     for x1, y1, x2, y2 in boxes]

        # remove duplicate boxes (one class at a time); end2end and RT-DETR models don't need it
        if self.kind == "yolo" and boxes:
            keep = []
            for k in set(classes):
                idx = [i for i, c in enumerate(classes) if c == k]
                xywh = [[boxes[i][0], boxes[i][1], boxes[i][2] - boxes[i][0], boxes[i][3] - boxes[i][1]] for i in idx]
                for j in np.array(cv2.dnn.NMSBoxes(xywh, [scores[i] for i in idx], lowest, 0.45)).flatten():
                    keep.append(idx[int(j)])
        else:
            keep = range(len(boxes))

        dets = []
        for i in keep:
            name = self.names[classes[i]] if classes[i] < len(self.names) else str(classes[i])
            g = group_of(name)
            if g and scores[i] >= (GROUP_CONF[g] if floor is None else floor):
                x1, y1, x2, y2 = boxes[i]
                dets.append({"name": name, "group": g, "conf": scores[i],
                             "box": (int(max(0, x1)), int(max(0, y1)), int(min(w, x2)), int(min(h, y2)))})
        return dets, (time.perf_counter() - t0) * 1000


def count_groups(dets):
    counts = {g: 0 for g in GROUPS}
    for d in dets:
        counts[d["group"]] += 1
    return counts


def draw(view, dets):
    for d in dets:
        x1, y1, x2, y2 = d["box"]
        col = COLORS[d["group"]]
        cv2.rectangle(view, (x1, y1), (x2, y2), col, 2)
        cv2.putText(view, f"{d['name']} {d['conf']:.2f}", (x1, max(y1 - 6, 14)),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.55, col, 2)