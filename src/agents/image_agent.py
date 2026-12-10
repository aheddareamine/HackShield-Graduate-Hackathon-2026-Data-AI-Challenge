"""Image agent: damage photos -> structured damage evidence.

Backends, chosen deterministically by file type and configuration:
  * vector (SVG) analyser: parses the drawing (damage overlays in red hues,
    titles/labels) - used for the synthetic starter images;
  * raster (PNG/JPG): Pillow quality gate (decodable, size, not blank), then the local
    YOLO damage and car-parts models (src/vision/damage.py) when they are installed.
    Without them, or when no car is recognised, a readable photo is "not assessed"
    (low confidence): the arbiter treats it as insufficient evidence (human review),
    never as damage.
"""
from __future__ import annotations

import re
import xml.etree.ElementTree as ET

from PIL import Image, ImageStat, UnidentifiedImageError

from src.evidence_store.store import EvidenceStoreManager, slug
from src.utils import fr
from src.models.claim import Attachment
from src.utils.vocab import regions_in, severity_in
from src.vision import damage as damage_models

COMPONENT = "image_agent"
_NUM = re.compile(r"-?\d+(?:\.\d+)?")


class ImageUnreadable(Exception):
    pass


# ----------------------------------------------------------------------------- SVG
def _is_damage_colour(fill: str | None) -> bool:
    if not fill:
        return False
    m = re.fullmatch(r"#([0-9a-fA-F]{6})", fill.strip())
    if not m:
        return fill.strip().lower() in {"red", "darkred", "crimson"}
    r, g, b = (int(m.group(1)[i:i + 2], 16) for i in (0, 2, 4))
    return r >= 170 and g <= 120 and b <= 120


def _bbox(el: ET.Element) -> tuple[float, float, float, float] | None:
    tag = el.tag.split("}")[-1]
    try:
        if tag == "rect":
            x, y = float(el.get("x", 0)), float(el.get("y", 0))
            return x, y, x + float(el.get("width", 0)), y + float(el.get("height", 0))
        if tag == "circle":
            cx, cy, r = float(el.get("cx", 0)), float(el.get("cy", 0)), float(el.get("r", 0))
            return cx - r, cy - r, cx + r, cy + r
        if tag in ("path", "polygon"):
            raw = el.get("d") or el.get("points") or ""
            if tag == "path" and re.search(r"[a-z]", re.sub(r"[eE]", "", raw)):
                return None  # relative commands: absolute bbox not computable cheaply
            nums = [float(n) for n in _NUM.findall(raw)]
            xs, ys = nums[0::2], nums[1::2]
            if xs and ys:
                return min(xs), min(ys), max(xs), max(ys)
    except ValueError:
        return None
    return None


def _area(b) -> float:
    return max(0.0, b[2] - b[0]) * max(0.0, b[3] - b[1])


def analyse_svg(path) -> dict:
    data = path.read_bytes()
    if b"<!DOCTYPE" in data or b"<!ENTITY" in data:
        raise ImageUnreadable("le SVG contient des déclarations DOCTYPE/ENTITY (refusé par sécurité)")
    try:
        root = ET.fromstring(data)
    except ET.ParseError as exc:
        raise ImageUnreadable(f"SVG mal formé : {exc}") from exc
    if root.tag.split("}")[-1] != "svg":
        raise ImageUnreadable("le fichier n'est pas un document SVG")
    try:
        width = float(root.get("width", 0) or 0)
        height = float(root.get("height", 0) or 0)
    except ValueError:
        width = height = 0.0
    canvas = width * height

    texts = []
    damage_area, damage_boxes, vehicle_area = 0.0, 0, 0.0
    for el in root.iter():
        tag = el.tag.split("}")[-1]
        if tag in ("title", "desc", "text") and el.text:
            texts.append(el.text.strip())
        b = _bbox(el)
        if b is None:
            continue
        a = _area(b)
        if _is_damage_colour(el.get("fill")):
            damage_area += a
            damage_boxes += 1
        elif tag == "path" and el.get("stroke") and a < 0.9 * canvas:
            vehicle_area = max(vehicle_area, a)

    text = " ".join(texts)
    text_regions = regions_in(text)
    text_sev = severity_in(text)
    ratio = damage_area / vehicle_area if vehicle_area else None

    if damage_boxes:
        geo_sev = "minor" if (ratio or 0) < 0.03 else "moderate" if ratio < 0.20 else "severe"
        severity = geo_sev
        damage_visible = True
        # labels and geometry agree?  (a "no damage" label with a red overlay is contradictory)
        confidence = 0.6 if text_sev == "none" else 0.9 if text_regions else 0.7
    elif text_sev == "none":
        severity, damage_visible, confidence = "none", False, 0.85
    elif text_sev:
        severity, damage_visible, confidence = text_sev, text_sev != "none", 0.6
    else:
        severity, damage_visible, confidence = "unknown", None, 0.3

    regions = sorted(text_regions)
    return {"method": "svg-structure", "regions": regions, "severity": severity,
            "damage_visible": damage_visible, "damage_area_ratio": round(ratio, 4) if ratio else None,
            "labels": texts[:4], "confidence": confidence, "assessed": severity != "unknown"}


# ----------------------------------------------------------------------------- raster
def _raster_quality(path) -> tuple[Image.Image, dict]:
    try:
        with Image.open(path) as probe:
            probe.verify()
        img = Image.open(path)
        img.load()
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as exc:
        raise ImageUnreadable(f"image impossible à décoder : {exc}") from exc
    w, h = img.size
    if w < 64 or h < 64:
        raise ImageUnreadable(f"image trop petite pour être analysée ({w}x{h})")
    std = ImageStat.Stat(img.convert("L")).stddev[0]
    if std < 4:
        raise ImageUnreadable(f"image vide ou uniforme (écart-type de luminance={std:.1f})")
    return img, {"width": w, "height": h, "luminance_std": round(std, 1)}


def analyse_raster(path) -> dict:
    """Quality gate, then the damage models if they are installed."""
    _, quality = _raster_quality(path)
    if damage_models.available():
        try:
            res = damage_models.analyse(path)
            return {**res, "quality": quality}
        except Exception as exc:  # a model failure must not stop the claim
            note = f"analyse automatique impossible : {str(exc)[:120]}"
    else:
        note = "modèles de reconnaissance des dommages non installés : dommages non évalués"
    return {"method": "raster-quality-only", "regions": [], "severity": "unknown",
            "damage_visible": None, "confidence": 0.3, "assessed": False, "quality": quality, "note": note}


# ----------------------------------------------------------------------------- agent
def run_image_agent(images: list[Attachment], esm: EvidenceStoreManager) -> dict:
    written, errors = [], []
    for att in images:
        sid = slug(att.path.stem)
        try:
            res = analyse_svg(att.path) if att.path.suffix.lower() == ".svg" else analyse_raster(att.path)
        except ImageUnreadable as exc:
            errors.append(f"low_quality: {att.name}: {exc}")
            ev = esm.add(COMPONENT, evidence_id=f"ev-image-{sid}-unreadable", source_type="image",
                         source_ref=att.name, claim=f"L'image « {att.name} » est inutilisable : {exc}",
                         confidence=1.0, attributes={"kind": "unreadable_file", "file": att.name,
                                                     "modality": "image", "error_state": "low_quality",
                                                     "reason": str(exc)})
            if ev:
                written.append(ev.evidence_id)
            continue
        conf = res.pop("confidence")
        if res["assessed"]:
            where = fr.regions(res["regions"])
            if res["damage_visible"] and res.get("detections"):
                seen = ", ".join(dict.fromkeys(f"{d['label']}" + (f" sur {d['part_label']}" if d["part_label"] else "")
                                               for d in res["detections"][:3]))
                claim = (f"L'image « {att.name} » montre un dommage {fr.SEVERITY.get(res['severity'], res['severity'])} "
                         f"({where}) : {seen}.")
            elif res["damage_visible"]:
                claim = f"L'image « {att.name} » montre un dommage {fr.SEVERITY.get(res['severity'], res['severity'])} ({where})."
            else:
                claim = f"L'image « {att.name} » ne montre aucun dommage visible."
        else:
            claim = f"L'image « {att.name} » est lisible mais ses dommages n'ont pas pu être évalués automatiquement."
        ev = esm.add(COMPONENT, evidence_id=f"ev-image-{sid}", source_type="image",
                     source_ref=f"{att.name}#{res['method']}", claim=claim, confidence=conf,
                     attributes={"kind": "damage_assessment", "file": att.name, **res})
        if ev:
            written.append(ev.evidence_id)
    return {"evidence_ids": written, "errors": errors}
