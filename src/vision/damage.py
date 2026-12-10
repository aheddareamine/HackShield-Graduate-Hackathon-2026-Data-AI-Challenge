"""Damage analysis of real car photos with local YOLO models (no network, CPU is enough).

Models, downloaded by `python scripts/download_models.py` into models/:
  * damage/yolo11m-cardd-ft.pt   main detector: dent, scratch, crack, shattered_glass, broken_lamp, flat_tire
  * damage/yolo11m-cardd.pt      second opinion; a detection both models agree on is marked confirmed
  * carparts/yolo11n-carparts-seg.pt  car-part segmentation (bumper, hood, doors, lights, glass...)

Each damage is attributed to the car part whose mask covers most of it, which gives the zone
(front / rear / side / glass) in the vocabulary shared with the other documents. Severity is the
share of that part covered by the damage, with per-type thresholds. Detections that are physically
implausible (a dent on a window, a broken lamp away from any light) are dropped. The approach and
thresholds come from the team's v7 prototype, itself adapted from AutoScan AI.

The models have not been measured on this project's data: severity is a heuristic, not a repair
cost, and the claim handler sees every box drawn on the photo. When the libraries or the weights
are missing, `available()` is False and photos are only quality-checked.
"""
from __future__ import annotations

import os
import threading
from pathlib import Path

from configs.config import ROOT

MODELS_DIR = Path(os.environ.get("VERICLAIM_MODELS_DIR", ROOT / "models"))
DAMAGE_MAIN = MODELS_DIR / "damage" / "yolo11m-cardd-ft.pt"
DAMAGE_SECOND = MODELS_DIR / "damage" / "yolo11m-cardd.pt"
PARTS = MODELS_DIR / "carparts" / "yolo11n-carparts-seg.pt"
DAMAGE_CONF = 0.35
PARTS_CONF = 0.30
SECOND_OPINION_CONF = 0.45  # the original CarDD model raises many false alarms on its own

DAMAGE_FR = {"dent": "bosse", "scratch": "rayure", "crack": "fissure", "shattered_glass": "vitre brisée",
             "broken_lamp": "optique cassée", "flat_tire": "pneu crevé"}
PART_FR = {
    "back_bumper": "pare-chocs arrière", "back_door": "porte arrière", "back_glass": "lunette arrière",
    "back_left_door": "porte arrière gauche", "back_left_light": "feu arrière gauche", "back_light": "feu arrière",
    "back_right_door": "porte arrière droite", "back_right_light": "feu arrière droit",
    "front_bumper": "pare-chocs avant", "front_door": "porte avant", "front_glass": "pare-brise",
    "front_left_door": "porte avant gauche", "front_left_light": "phare avant gauche", "front_light": "phare avant",
    "front_right_door": "porte avant droite", "front_right_light": "phare avant droit", "hood": "capot",
    "left_mirror": "rétroviseur gauche", "right_mirror": "rétroviseur droit", "tailgate": "hayon",
    "trunk": "coffre", "wheel": "roue", "object": "objet",
}
REGION_OF_PART = {
    **dict.fromkeys(["front_bumper", "hood", "front_light", "front_left_light", "front_right_light"], "front"),
    **dict.fromkeys(["back_bumper", "trunk", "tailgate", "back_light", "back_left_light", "back_right_light"], "rear"),
    **dict.fromkeys(["back_door", "back_left_door", "back_right_door", "front_door", "front_left_door",
                     "front_right_door", "left_mirror", "right_mirror", "wheel"], "side"),
    **dict.fromkeys(["front_glass", "back_glass"], "glass"),
}
GLASS = {"front_glass", "back_glass"}
LAMPS = {"front_light", "front_left_light", "front_right_light", "back_light", "back_left_light", "back_right_light"}
# % of the part covered -> severity, per damage type
SEVERITY_RULES = {
    "scratch": [(1.5, "minor"), (4.0, "moderate"), (999, "severe")],
    "dent": [(2.0, "minor"), (5.0, "moderate"), (999, "severe")],
    "crack": [(1.0, "minor"), (3.0, "moderate"), (999, "severe")],
    "shattered_glass": [(5.0, "moderate"), (999, "severe")],
    "broken_lamp": [(5.0, "moderate"), (999, "severe")],
    "flat_tire": [(999, "moderate")],
}
SEV_ORDER = ["none", "minor", "moderate", "severe"]

_lock = threading.Lock()
_models: dict | None = None


def available() -> bool:
    if os.environ.get("VERICLAIM_VISION", "on") == "off":
        return False
    if not (DAMAGE_MAIN.exists() and PARTS.exists()):
        return False
    try:
        import ultralytics  # noqa: F401
    except ImportError:
        return False
    return True


def _load() -> dict:
    global _models
    with _lock:
        if _models is None:
            from ultralytics import YOLO
            _models = {"main": YOLO(str(DAMAGE_MAIN)), "parts": YOLO(str(PARTS)),
                       "second": YOLO(str(DAMAGE_SECOND)) if DAMAGE_SECOND.exists() else None}
    return _models


def _iou(a, b) -> float:
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / union if union > 0 else 0.0


def _severity(cls: str, coverage: float) -> str:
    pct = 100 * coverage
    for limit, level in SEVERITY_RULES.get(cls, [(999, "moderate")]):
        if pct <= limit:
            return level
    return "severe"


def _plausible(cls: str, parts_hit: set[str]) -> bool:
    if not parts_hit:
        return cls not in ("shattered_glass", "broken_lamp", "flat_tire")
    if cls == "dent":
        return bool(parts_hit - GLASS - LAMPS - {"wheel"})
    if cls == "scratch":
        return not parts_hit <= GLASS
    if cls == "shattered_glass":
        return bool(parts_hit & GLASS)
    if cls == "broken_lamp":
        return bool(parts_hit & LAMPS)
    if cls == "flat_tire":
        return "wheel" in parts_hit
    return True


def analyse(path: Path) -> dict:
    """Run the models on one photo. Returns zones, severity, confidence and every detection."""
    import cv2
    import numpy as np

    img = cv2.imread(str(path))
    if img is None:
        raise ValueError("image illisible par OpenCV")
    h, w = img.shape[:2]
    m = _load()

    parts = []  # (name, mask)
    rp = m["parts"].predict(img, conf=PARTS_CONF, verbose=False)[0]
    if rp.masks is not None:
        for poly, c in zip(rp.masks.xy, rp.boxes.cls.tolist()):
            if poly is not None and len(poly) >= 3:
                mask = np.zeros((h, w), np.uint8)
                cv2.fillPoly(mask, [np.asarray(poly, dtype=np.int32)], 1)
                parts.append((m["parts"].names[int(c)], mask.astype(bool)))
    car = np.zeros((h, w), bool)
    for _, pm in parts:
        car |= pm
    car_share = float(car.sum()) / (h * w)

    second = []
    if m["second"] is not None:
        r2 = m["second"].predict(img, conf=SECOND_OPINION_CONF, verbose=False)[0]
        second = [(m["second"].names[int(c)], b) for c, b in zip(r2.boxes.cls.tolist(), r2.boxes.xyxy.tolist())]

    detections, rejected = [], 0
    r1 = m["main"].predict(img, conf=DAMAGE_CONF, verbose=False)[0]
    for c, box, conf in zip(r1.boxes.cls.tolist(), r1.boxes.xyxy.tolist(), r1.boxes.conf.tolist()):
        cls = m["main"].names[int(c)]
        x1, y1, x2, y2 = (int(max(0, v)) for v in box)
        dmask = np.zeros((h, w), bool)
        dmask[y1:y2, x1:x2] = True
        if car.any() and (dmask & car).sum() > 0.2 * dmask.sum():
            dmask &= car  # keep the part of the box that lies on the car
        area = max(int(dmask.sum()), 1)
        overlaps = [(name, float((dmask & pm).sum()) / area, pm) for name, pm in parts if name != "object"]
        hit = {name for name, ov, _ in overlaps if ov >= 0.2}
        if not _plausible(cls, hit):
            rejected += 1
            continue
        # locate on the part that overlaps most among those this damage type can be on
        allowed = [o for o in overlaps if _plausible(cls, {o[0]})] or overlaps
        best = max(allowed, key=lambda t: t[1], default=None)
        if best and best[1] >= 0.2:
            part, coverage = best[0], area / max(int(best[2].sum()), 1)
        else:
            part, coverage = None, area / max(int(car.sum()) or h * w, 1)
        region = "glass" if cls == "shattered_glass" else REGION_OF_PART.get(part or "", None)
        confirmed = any(_iou(box, b) >= 0.3 for _, b in second)
        detections.append({
            "damage": cls, "label": DAMAGE_FR.get(cls, cls), "part": part, "part_label": PART_FR.get(part, None),
            "region": region, "severity": _severity(cls, min(coverage, 1.0)), "confidence": round(float(conf), 3),
            "confirmed": confirmed, "box": [round(x1 / w, 4), round(y1 / h, 4), round(x2 / w, 4), round(y2 / h, 4)],
        })

    detections.sort(key=lambda d: -d["confidence"])
    regions = sorted({d["region"] for d in detections if d["region"]})
    severity = max((d["severity"] for d in detections), key=SEV_ORDER.index, default="none")
    if detections:
        top = detections[0]["confidence"]
        confidence = min(0.95, top + (0.1 if any(d["confirmed"] for d in detections) else 0.0))
        visible = True
    elif car_share >= 0.15:  # the car fills the photo and nothing was found
        confidence, visible = 0.6, False
    else:  # no car recognised: nothing can be concluded from this photo
        confidence, visible = 0.3, None
    return {"method": "yolo11-damage+parts", "regions": regions, "severity": severity if visible is not None else "unknown",
            "damage_visible": visible, "confidence": round(confidence, 3), "assessed": visible is not None,
            "detections": detections[:12], "rejected_detections": rejected, "car_share": round(car_share, 3),
            "parts_seen": sorted({p for p, _ in parts if p != "object"})}
