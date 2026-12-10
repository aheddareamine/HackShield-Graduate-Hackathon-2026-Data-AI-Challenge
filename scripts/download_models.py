"""Download the photo-analysis models into models/ (the only step that needs internet).

    python scripts/download_models.py

Then install the inference libraries (CPU is enough):

    pip install -r requirements-vision.txt

Without these files VeriClaim still runs: photos are only quality-checked and sent to a claim handler.

Models
  damage/yolo11m-cardd-ft.pt   YOLO11m fine-tuned on CarDD with undamaged-car negatives
                               (huggingface.co/shanexf/car-damage-yolo11m-ft), main damage detector
  damage/yolo11m-cardd.pt      YOLO11m on CarDD (github.com/ReverendBayes/YOLO11m-Car-Damage-Detector, MIT),
                               second opinion only: a detection seen by both models is marked as confirmed
  carparts/yolo11n-carparts-seg.pt  YOLO11n segmentation of car parts, trained on the Ultralytics
                               carparts-seg dataset (huggingface.co/konst22/yolo11n-carparts-seg)
"""
from __future__ import annotations

import hashlib
import sys
import urllib.request
from pathlib import Path

MODELS = Path(__file__).resolve().parent.parent / "models"
FILES = {
    "damage/yolo11m-cardd-ft.pt": "https://huggingface.co/shanexf/car-damage-yolo11m-ft/resolve/main/damage_best.pt",
    "damage/yolo11m-cardd.pt": "https://media.githubusercontent.com/media/ReverendBayes/YOLO11m-Car-Damage-Detector/main/trained.pt",
    "carparts/yolo11n-carparts-seg.pt": "https://huggingface.co/konst22/yolo11n-carparts-seg/resolve/main/best.pt",
}
SHA256 = {
    "damage/yolo11m-cardd-ft.pt": "c3897968f77c7624a32a269ea6c8d92100f14d4383743f8be353de2f92e2d3e1",
    "damage/yolo11m-cardd.pt": "40d324e82d8a9cef052d747bba1b65ba70e66fa2153cc832570370128d2c3818",
    "carparts/yolo11n-carparts-seg.pt": "6e94225e0934a8e405d083b7757bf5adeaee2c87d05c9868d2c7ea6799a92092",
}


def sha256(p: Path) -> str:
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def main() -> int:
    ok = True
    for rel, url in FILES.items():
        dst = MODELS / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        if dst.exists() and dst.stat().st_size > 1_000_000:
            print(f"present   {rel}")
        else:
            print(f"download  {rel}")
            tmp = dst.with_suffix(".part")
            urllib.request.urlretrieve(url, tmp)
            tmp.replace(dst)
        want = SHA256.get(rel)
        if want and sha256(dst) != want:
            print(f"ERROR checksum mismatch for {rel}", file=sys.stderr)
            ok = False
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
