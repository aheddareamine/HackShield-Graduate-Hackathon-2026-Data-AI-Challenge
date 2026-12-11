"""Measure the photo models on real photos: is the damage found, is the zone right, how often do they raise
a false alarm on an undamaged car?

    python scripts/measure_vision.py            # downloads 338 photos (~45 MB) into data/raw/vision-eval/

Source: HuggingFace `DrBimmer/comprehensive-car-damage` (MIT). It only gives a category per photo (front damaged,
rear damaged, undamaged), no boxes and no severity, so this measures detection and zone, not box precision.
Writes results/vision-metrics.json. The photos are not part of any evaluation split used to set rules.
"""
from __future__ import annotations

import json
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from src.vision.damage import analyse, available  # noqa: E402

BASE = "https://huggingface.co/datasets/DrBimmer/comprehensive-car-damage/resolve/main"
# category -> (source folder, file prefix, indices); the indices are the first ones of each folder
SETS = {"front": [("F_Breakage", "FB", range(1, 61)), ("F_Crushed", "FC", range(1, 61))],
        "rear": [("R_Breakage", "RB", range(1, 61)), ("R_Crushed", "RC", range(1, 61))],
        "undamaged": [("F_Normal", "FN", range(1, 51)), ("R_Normal", "RN", range(1, 51))]}
CACHE = ROOT / "data" / "raw" / "vision-eval"  # git-ignored
OUT = ROOT / "results" / "vision-metrics.json"


def fetch(folder: str, name: str) -> Path | None:
    path = CACHE / name
    if not path.exists():
        try:
            data = urllib.request.urlopen(f"{BASE}/{folder}/{name}", timeout=60).read()
        except OSError:
            return None
        if not data.startswith(b"\xff\xd8"):  # a few entries of the source are not JPEG files
            return None
        path.write_bytes(data)
    return path


def main() -> None:
    if not available():
        sys.exit("vision models not installed: see README (scripts/download_models.py)")
    CACHE.mkdir(parents=True, exist_ok=True)
    per_photo, summary = {}, {}
    for cat, sources in SETS.items():
        rows = []
        for folder, prefix, idx in sources:
            for i in idx:
                p = fetch(folder, f"{prefix}_{i}.jpg")
                if p is None:
                    continue
                r = analyse(p)
                per_photo[p.name] = {"category": cat, "regions": r["regions"], "confidence": r["confidence"],
                                     "damage_visible": r["damage_visible"]}
                rows.append(per_photo[p.name])
        n = len(rows)
        found = [r for r in rows if r["damage_visible"]]
        s = {"photos": n, "damage_found": len(found),
             "no_damage_seen": sum(r["damage_visible"] is False for r in rows),
             "not_assessed": sum(r["damage_visible"] is None for r in rows),
             "found_confident": sum(r["confidence"] >= 0.70 for r in found)}
        if cat != "undamaged":
            s["right_zone"] = sum(cat in r["regions"] for r in found)
            s["right_zone_confident"] = sum(cat in r["regions"] and r["confidence"] >= 0.70 for r in found)
        summary[cat] = s
        print(cat, s, flush=True)
    OUT.write_text(json.dumps({"source": "DrBimmer/comprehensive-car-damage (MIT)", "summary": summary,
                               "per_photo": per_photo}, indent=1), "utf-8")
    print(f"written {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
