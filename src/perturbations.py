"""Perturbation suite: degrade a known-good claim and check the system stays usable.

Each perturbation materialises a claim folder in a temp directory (raw data is
never modified) and states the expected route. The point is not the label
itself but that the system (1) does not crash, (2) produces a validated
decision, (3) explains what went wrong.
"""
from __future__ import annotations

import json
import shutil
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

from configs.config import SYNTHETIC_DIR


def materialise_synthetic(claim_id: str, dest: Path) -> Path:
    """Copy a CLM-SYN case into the folder layout (claim.json + policy inline + files)."""
    claims = json.loads((SYNTHETIC_DIR / "claims.json").read_text(encoding="utf-8"))
    policies = {p["policy_id"]: p for p in json.loads((SYNTHETIC_DIR / "policies.json").read_text(encoding="utf-8"))}
    raw = next(c for c in claims if c["claim_id"] == claim_id)
    folder = dest / claim_id.lower()
    folder.mkdir(parents=True, exist_ok=True)
    atts = []
    for rel in raw["attachments"]:
        src = (SYNTHETIC_DIR / rel).resolve()
        shutil.copy(src, folder / src.name)
        atts.append({"type": "image" if src.suffix == ".svg" else "pdf", "path": src.name})
    pol = dict(policies[raw["policy_id"]])
    out = {"claim_id": raw["claim_id"], "domain": "auto", "policy_id": raw["policy_id"], "policy": pol,
           "incident": {**raw["incident"], "estimated_amount_eur": raw["estimated_amount_eur"]},
           "attachments": atts, "reported_by": raw.get("reported_by")}
    (folder / "claim.json").write_text(json.dumps(out, indent=2), encoding="utf-8")
    return folder


def _edit_claim(folder: Path, fn: Callable[[dict], None]) -> None:
    p = folder / "claim.json"
    data = json.loads(p.read_text(encoding="utf-8"))
    fn(data)
    p.write_text(json.dumps(data, indent=2), encoding="utf-8")


def _drop_attachment(folder: Path, suffix: str, delete_file: bool = True, keep_in_form: bool = False) -> None:
    def fn(d):
        if not keep_in_form:
            d["attachments"] = [a for a in d["attachments"] if not a["path"].endswith(suffix)]
    _edit_claim(folder, fn)
    if delete_file:
        for f in folder.glob(f"*{suffix}"):
            f.unlink()


@dataclass
class Perturbation:
    name: str
    base: str
    apply: Callable[[Path], None]
    expected_route: str
    expected_decision: str = "undetermined"
    expected_error_state: str | None = None
    description: str = ""


PERTURBATIONS: list[Perturbation] = [
    Perturbation("remove_repair_estimate", "CLM-SYN-001", lambda f: _drop_attachment(f, ".txt"),
                 "human_review", description="repair estimate removed from the file"),
    Perturbation("remove_damage_photo", "CLM-SYN-001", lambda f: _drop_attachment(f, ".svg"),
                 "human_review", description="damage photo removed"),
    Perturbation("declared_file_missing", "CLM-SYN-001",
                 lambda f: _drop_attachment(f, ".txt", delete_file=True, keep_in_form=True),
                 "human_review", expected_error_state="invalid_input",
                 description="estimate listed in the form but absent on disk"),
    Perturbation("corrupted_image", "CLM-SYN-001",
                 lambda f: (f / "damage-left-side.svg").write_bytes(b"\x00\x13garbage<svg"),
                 "human_review", expected_error_state="low_quality", description="SVG bytes corrupted"),
    Perturbation("empty_image", "CLM-SYN-001", lambda f: (f / "damage-left-side.svg").write_bytes(b""),
                 "human_review", expected_error_state="invalid_input", description="0-byte image"),
    Perturbation("unreadable_document", "CLM-SYN-001",
                 lambda f: (f / "repair-estimate.txt").write_bytes(bytes(range(256)) * 8),
                 "human_review", expected_error_state="low_quality", description="estimate replaced by binary data"),
    Perturbation("estimate_without_total", "CLM-SYN-001",
                 lambda f: (f / "repair-estimate.txt").write_text(
                     "DEVIS DE REPARATION\nZone: portiere avant gauche\nDate du devis: 2026-11-18\n", encoding="utf-8"),
                 "human_review", expected_error_state="extraction_failed", description="total amount removed"),
    Perturbation("unsupported_attachment", "CLM-SYN-001",
                 lambda f: ((f / "notes.exe").write_bytes(b"MZ\x90\x00"),
                            _edit_claim(f, lambda d: d["attachments"].append({"type": "other", "path": "notes.exe"}))),
                 "human_review", expected_error_state="invalid_input", description="unsupported .exe attached"),
    Perturbation("date_before_policy", "CLM-SYN-001",
                 lambda f: _edit_claim(f, lambda d: d["incident"].update(date="2025-12-15")),
                 "human_review", description="incident date moved before the policy start date"),
    Perturbation("date_after_estimate", "CLM-SYN-001",
                 lambda f: _edit_claim(f, lambda d: d["incident"].update(date="2026-11-28")),
                 "fraud_review", description="incident date moved after the estimate date"),
    Perturbation("unparseable_date", "CLM-SYN-001",
                 lambda f: _edit_claim(f, lambda d: d["incident"].update(date="17th of Nov")),
                 "human_review", expected_error_state="invalid_input", description="date in free text"),
    Perturbation("inflated_amount", "CLM-SYN-001",
                 lambda f: _edit_claim(f, lambda d: d["incident"].update(estimated_amount_eur=6000)),
                 "fraud_review", description="declared amount x3.2 vs estimate"),
    Perturbation("missing_claim_json", "CLM-SYN-001", lambda f: (f / "claim.json").unlink(),
                 "human_review", expected_error_state="invalid_input", description="claim.json deleted"),
    Perturbation("invalid_json", "CLM-SYN-001",
                 lambda f: (f / "claim.json").write_text("{ not json", encoding="utf-8"),
                 "human_review", expected_error_state="invalid_input", description="claim.json not parseable"),
    Perturbation("exclusion_without_estimate", "CLM-SYN-004", lambda f: _drop_attachment(f, ".txt"),
                 "automatic", expected_decision="not_covered",
                 description="exclusion still decidable when the (irrelevant) estimate is removed"),
    Perturbation("missing_description", "CLM-SYN-001",
                 lambda f: _edit_claim(f, lambda d: d["incident"].update(description="")),
                 "human_review", description="incident description emptied"),
]


# ----------------------------------------------------------------------------- live degradations (UI)
# Generic versions that work on any claim folder with a claim.json; used by the API so a
# reviewer can degrade a case on screen and watch the pipeline react.
def _attachments_of(folder: Path, types: tuple[str, ...]) -> list[dict]:
    data = json.loads((folder / "claim.json").read_text(encoding="utf-8"))
    return [a for a in data.get("attachments", []) if (a.get("type") or "").lower() in types]


def _drop_types(folder: Path, types: tuple[str, ...]) -> None:
    for a in _attachments_of(folder, types):
        (folder / a["path"]).unlink(missing_ok=True)
    _edit_claim(folder, lambda d: d.update(attachments=[a for a in d.get("attachments", [])
                                                        if (a.get("type") or "").lower() not in types]))


def _corrupt_first_image(folder: Path) -> None:
    imgs = _attachments_of(folder, ("image",))
    if imgs:
        (folder / imgs[0]["path"]).write_bytes(b"\x00\x13garbage, not an image")


def _shift_incident_date(folder: Path, days: int) -> None:
    from datetime import date, timedelta

    def fn(d):
        inc = d.setdefault("incident", {})
        try:
            inc["date"] = (date.fromisoformat(inc["date"]) + timedelta(days=days)).isoformat()
        except (KeyError, ValueError):
            inc["date"] = "2026-12-01"
    _edit_claim(folder, fn)


def _inflate_amount(folder: Path) -> None:
    def fn(d):
        inc = d.setdefault("incident", {})
        base = inc.get("estimated_amount_eur") or d.get("estimated_amount_eur") or 1000
        inc["estimated_amount_eur"] = round(float(base) * 3)
    _edit_claim(folder, fn)


def _add_unsupported(folder: Path) -> None:
    (folder / "notes.exe").write_bytes(b"MZ\x90\x00")
    _edit_claim(folder, lambda d: d.setdefault("attachments", []).append({"type": "other", "path": "notes.exe"}))


LIVE_DEGRADATIONS: dict[str, tuple[str, str, Callable[[Path], None]]] = {
    # key: (label, what the pipeline is expected to do, function)
    "retirer_devis": ("Retirer le devis", "pièce manquante → revue humaine (C-03)",
                      lambda f: _drop_types(f, ("pdf", "document"))),
    "retirer_photos": ("Retirer les photos", "pièce manquante → revue humaine (C-03)",
                       lambda f: _drop_types(f, ("image",))),
    "corrompre_photo": ("Corrompre une photo", "fichier illisible (low_quality) → revue humaine", _corrupt_first_image),
    "gonfler_montant": ("Tripler le montant déclaré", "contradiction de montant → revue fraude (C-04)", _inflate_amount),
    "date_apres_devis": ("Déplacer l'accident 20 jours plus tard", "devis antérieur au sinistre → revue fraude (C-04)",
                         lambda f: _shift_incident_date(f, 20)),
    "piece_non_supportee": ("Joindre un fichier .exe", "type non pris en charge (invalid_input) signalé", _add_unsupported),
    "declaration_cassee": ("Casser claim.json", "déclaration illisible (invalid_input) → revue humaine",
                           lambda f: (f / "claim.json").write_text("{ pas du json", encoding="utf-8")),
}
