"""Intake, validation and classification (deterministic, no LLM).

Two input layouts are accepted and normalised into a `ClaimBundle`:
  1. a claim folder containing `claim.json` (policy inline or looked up by id) and attachments
     (layout of `data/sample-claim/` and `data/eval-split/*`);
  2. an entry of `data/synthetic-dataset/claims.json` (policy looked up in policies.json).
"""
from __future__ import annotations

import json
import re
from datetime import date, datetime
from pathlib import Path
from typing import Any

from configs.config import (
    AUDIO_EXT, DEFAULT_CONTRACT, DOCUMENT_EXT, FORM_EXT, IMAGE_EXT, MAX_FILE_BYTES, SYNTHETIC_DIR,
)
from src.models.claim import Attachment, ClaimBundle, ClaimForm, Policy

COVERAGE_ALIASES = {
    "dommages collision": "collision_damage", "collision": "collision_damage",
    "collision_damage": "collision_damage", "bris de glace": "glass", "glass": "glass",
    "vol": "theft", "theft": "theft", "responsabilite civile": "third_party_liability",
    "third_party_liability": "third_party_liability",
}

INCIDENT_KEYWORDS = [
    ("mechanical_failure", r"\b(engine|moteur|panne|mechanical|m[ée]canique|gearbox|bo[iî]te de vitesse)"),
    ("glass", r"\b(windshield|windscreen|pare-brise|vitre|glass)"),
    ("theft", r"\b(theft|stolen|vol[ée]?)\b"),
    ("collision", r"\b(collision|impact|choc|crash|accroch|hit|collided|accident)"),
]


class IntakeError(Exception):
    pass


# ----------------------------------------------------------------------------- helpers
def _parse_date(value: Any) -> date | None:
    if value in (None, ""):
        return None
    if isinstance(value, date):
        return value
    s = str(value).strip()
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y"):
        try:
            return datetime.strptime(s[:10], fmt).date()
        except ValueError:
            continue
    raise IntakeError(f"unparseable date '{s}'")


def _parse_datetime(value: Any) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError as exc:
        raise IntakeError(f"unparseable datetime '{value}'") from exc


def _to_amount(value: Any) -> float | None:
    if value in (None, ""):
        return None
    try:
        amount = float(value)
    except (TypeError, ValueError) as exc:
        raise IntakeError(f"amount '{value}' is not a number") from exc
    if amount < 0:
        raise IntakeError(f"negative amount {amount}")
    return amount


def infer_incident_type(description: str | None) -> str | None:
    text = (description or "").lower()
    for itype, pattern in INCIDENT_KEYWORDS:
        if re.search(pattern, text):
            return itype
    return None


def _normalise_coverage(raw: Any) -> list[str]:
    items = raw if isinstance(raw, list) else [raw] if raw else []
    return [COVERAGE_ALIASES.get(str(i).strip().lower(), str(i).strip().lower()) for i in items]


def _policy_from(raw: dict | None) -> Policy | None:
    if not raw or not raw.get("policy_id"):
        return None
    return Policy(
        policy_id=raw["policy_id"],
        product=raw.get("product"),
        effective_from=_parse_date(raw.get("effective_from")),
        effective_to=_parse_date(raw.get("effective_to")),
        coverage=_normalise_coverage(raw.get("coverage")),
        deductible_eur=_to_amount(raw.get("deductible_eur")),
    )


def _lookup_policy(policy_id: str | None) -> dict | None:
    path = SYNTHETIC_DIR / "policies.json"
    if not policy_id or not path.exists():
        return None
    for p in json.loads(path.read_text(encoding="utf-8")):
        if p.get("policy_id") == policy_id:
            return p
    return None


def _build_form(raw: dict, form_ref: str, errors: list[str]) -> ClaimForm | None:
    claim_id = raw.get("claim_id")
    if not claim_id or not isinstance(claim_id, str):
        errors.append("invalid_input: claim form has no claim_id")
        return None
    incident = raw.get("incident") or {}
    if not isinstance(incident, dict):
        errors.append("invalid_input: 'incident' must be an object")
        incident = {}
    form = ClaimForm(claim_id=claim_id, form_ref=form_ref, raw=raw)
    # each field parsed independently so one bad field does not hide the others
    for field, fn, key, src in [
        ("incident_date", _parse_date, "date", incident),
        ("estimated_amount_eur", _to_amount, "estimated_amount_eur", incident if "estimated_amount_eur" in incident else raw),
        ("declared_at", _parse_datetime, "declared_at", raw),
        ("requested_reimbursement_eur", _to_amount, "requested_reimbursement_eur",
         incident if "requested_reimbursement_eur" in incident else raw),
    ]:
        try:
            setattr(form, field, fn(src.get(key)))
        except IntakeError as exc:
            errors.append(f"invalid_input: {field}: {exc}")
    form.description = (incident.get("description") or "").strip() or None
    form.location = incident.get("location")
    form.damaged_area = (incident.get("damaged_area") or "").strip() or None
    vehicle = raw.get("vehicle") if isinstance(raw.get("vehicle"), dict) else {}
    form.vehicle_plate = (vehicle.get("plate") or "").strip() or None
    form.vehicle_model = (vehicle.get("model") or "").strip() or None
    form.reported_by = raw.get("reported_by")
    pol = raw.get("policy") if isinstance(raw.get("policy"), dict) else {}
    form.policy_id = raw.get("policy_id") or pol.get("policy_id")
    form.incident_type = incident.get("type")
    if not form.incident_type:
        form.incident_type = infer_incident_type(form.description)
        form.incident_type_inferred = form.incident_type is not None
    if form.incident_date is None and not any("incident_date" in e for e in errors):
        errors.append("invalid_input: incident date is missing")
    if not form.description:
        errors.append("missing_evidence: incident description is missing")
    return form


# ----------------------------------------------------------------------------- loaders
def load_claim_folder(folder: str | Path) -> ClaimBundle:
    folder = Path(folder)
    errors: list[str] = []
    claim_path = folder / "claim.json"
    fallback_id = folder.name.upper()
    if not folder.is_dir():
        return ClaimBundle(claim_id=fallback_id, intake_errors=[f"invalid_input: folder '{folder}' not found"])
    if not claim_path.exists():
        return ClaimBundle(claim_id=fallback_id, base_dir=folder,
                           intake_errors=["invalid_input: claim.json is missing"])
    try:
        raw = json.loads(claim_path.read_text(encoding="utf-8"))
        if not isinstance(raw, dict):
            raise ValueError("top-level JSON must be an object")
    except (ValueError, UnicodeDecodeError) as exc:
        return ClaimBundle(claim_id=fallback_id, base_dir=folder,
                           intake_errors=[f"invalid_input: claim.json is not valid JSON ({exc})"])

    form = _build_form(raw, "claim.json", errors)
    claim_id = form.claim_id if form else fallback_id

    policy_raw: dict = {}
    if form and form.policy_id:
        policy_raw.update(_lookup_policy(form.policy_id) or {})
    if isinstance(raw.get("policy"), dict):
        policy_raw.update({k: v for k, v in raw["policy"].items() if v is not None})
    policy = None
    try:
        policy = _policy_from(policy_raw)
    except IntakeError as exc:
        errors.append(f"invalid_input: policy: {exc}")

    attachments = []
    for item in raw.get("attachments") or []:
        if isinstance(item, str):
            item = {"path": item}
        if not isinstance(item, dict) or not item.get("path"):
            errors.append(f"invalid_input: malformed attachment entry {item!r}")
            continue
        attachments.append(Attachment(path=_safe_join(folder, item["path"], errors), declared_type=item.get("type")))

    return ClaimBundle(
        claim_id=claim_id, form=form, policy=policy, attachments=attachments,
        contract_path=DEFAULT_CONTRACT,
        base_dir=folder, intake_errors=errors,
    )


def load_synthetic_case(claim_id: str, dataset_dir: str | Path = SYNTHETIC_DIR) -> ClaimBundle:
    dataset_dir = Path(dataset_dir)
    claims = json.loads((dataset_dir / "claims.json").read_text(encoding="utf-8"))
    raw = next((c for c in claims if c.get("claim_id") == claim_id), None)
    if raw is None:
        return ClaimBundle(claim_id=claim_id, intake_errors=[f"invalid_input: unknown claim '{claim_id}'"])
    errors: list[str] = []
    form = _build_form(raw, f"claims.json#{claim_id}", errors)
    policy = None
    try:
        policy = _policy_from(_lookup_policy(raw.get("policy_id")))
    except IntakeError as exc:
        errors.append(f"invalid_input: policy: {exc}")
    attachments = [Attachment(path=_safe_join(dataset_dir, p, errors, allow_parent=True)) for p in raw.get("attachments", [])]
    return ClaimBundle(
        claim_id=claim_id, form=form, policy=policy, attachments=attachments,
        contract_path=dataset_dir / "contracts" / "auto-policy-synthetic.md",
        base_dir=dataset_dir, intake_errors=errors,
    )


def _safe_join(base: Path, rel: str, errors: list[str], allow_parent: bool = False) -> Path:
    """Resolve an attachment path; refuse absolute paths and escapes outside the data dir."""
    p = Path(rel)
    if p.is_absolute():
        errors.append(f"invalid_input: absolute attachment path refused: {rel}")
        return base / p.name
    resolved = (base / p).resolve()
    root = (base.parent if allow_parent else base).resolve()
    if root not in resolved.parents and resolved != root:
        errors.append(f"invalid_input: attachment escapes the claim folder: {rel}")
        return base / p.name
    return resolved


# ----------------------------------------------------------------------------- classification
# Declared types for images that are scanned documents, not damage photos. Without OCR they are
# attached for the reviewer but never analysed as damage evidence.
SCAN_TYPES = {"accident_report": "constat amiable", "constat": "constat amiable",
              "registration": "carte grise", "carte_grise": "carte grise", "id_document": "pièce d'identité",
              "scanned_document": "document"}
TRANSCRIPT_TYPES = {"audio_transcript", "transcript", "declaration_audio"}

_MAGIC = [
    (b"\x89PNG", "image"), (b"\xff\xd8\xff", "image"), (b"GIF8", "image"), (b"BM", "image"),
    (b"RIFF", "image"), (b"%PDF", "document"),
]


def classify_attachment(att: Attachment) -> Attachment:
    """Decide which specialist handles a file, using extension AND content sniffing."""
    p = att.path
    if not p.exists():
        return att.model_copy(update={"kind": "missing", "classification_note": "fichier déclaré mais introuvable"})
    size = p.stat().st_size
    if size == 0:
        return att.model_copy(update={"kind": "unsupported", "classification_note": "fichier vide"})
    if size > MAX_FILE_BYTES:
        return att.model_copy(update={"kind": "unsupported", "classification_note": f"fichier trop volumineux ({size} octets)"})
    ext = p.suffix.lower()
    head = p.read_bytes()[:16]
    sniffed = next((k for magic, k in _MAGIC if head.startswith(magic)), None)
    if ext in IMAGE_EXT and (att.declared_type or "").lower() in SCAN_TYPES:
        kind = "scan"
        note = f"document scanné ({SCAN_TYPES[att.declared_type.lower()]}) : non lu automatiquement, à lire à l'écran"
    elif ext in IMAGE_EXT:
        kind, note = "image", None
        if ext != ".svg" and sniffed not in (None, "image"):
            note = f"extension {ext} mais le contenu ressemble à : {sniffed}"
    elif ext == ".txt" and (att.declared_type or "").lower() in TRANSCRIPT_TYPES:
        kind, note = "transcript", "transcription fournie d'une déclaration orale (pas de reconnaissance vocale)"
    elif ext in DOCUMENT_EXT:
        kind, note = "document", None
        if ext == ".pdf" and sniffed != "document":
            note = "extension .pdf mais pas d'en-tête %PDF"
    elif ext in FORM_EXT:
        kind, note = "form", None
    elif ext in AUDIO_EXT:
        kind, note = "audio", "modalité audio non implémentée dans ce prototype"
    else:
        kind, note = "unsupported", f"type de fichier non pris en charge « {ext or 'aucun'} »"
    return att.model_copy(update={"kind": kind, "classification_note": note})


def validate_and_classify(bundle: ClaimBundle) -> ClaimBundle:
    atts = [classify_attachment(a) for a in bundle.attachments]
    return bundle.model_copy(update={"attachments": atts})


def is_blocking(bundle: ClaimBundle) -> bool:
    """Intake errors that make the claim impossible to process at all.

    Only an unreadable/absent form is blocking. Everything else (bad date, missing
    file, unsupported type) is recorded as evidence and the pipeline continues, so
    the reviewer gets a usable, partially analysed file instead of a crash.
    """
    return bundle.form is None
