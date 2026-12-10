"""Completeness check (clause C-03), run deterministically after the specialists.

A requirement is satisfied only by *usable* evidence: an unreadable photo or an
image the system could not assess does not count as damage evidence.
"""
from __future__ import annotations

from configs.config import DEFAULT_REQUIRED_EVIDENCE, REQUIRED_EVIDENCE
from src.evidence_store.store import EvidenceStoreManager, slug
from src.models.claim import ClaimBundle
from src.models.evidence import EvidenceStore

COMPONENT = "completeness_check"

REQUIREMENT_TEXT = {
    "description": "a description of the incident",
    "damage_image": "a usable photo of the damage",
    "repair_estimate": "a readable repair estimate with a total amount",
}


def run_completeness_check(bundle: ClaimBundle, store: EvidenceStore, esm: EvidenceStoreManager) -> dict:
    written: list[str] = []

    def add(**kw):
        ev = esm.add(COMPONENT, source_type="form", **kw)
        if ev:
            written.append(ev.evidence_id)

    # attachments that never reached a specialist
    for att in bundle.attachments:
        if att.kind == "missing":
            add(evidence_id=f"ev-intake-missing-file-{slug(att.path.stem)}", source_ref=f"attachments#{att.name}",
                claim=f"The attachment '{att.name}' is listed in the claim but the file is absent.",
                confidence=1.0, attributes={"kind": "missing_evidence", "requirement": f"attachment:{att.name}",
                                            "error_state": "invalid_input"})
        elif att.kind in ("unsupported", "audio"):
            add(evidence_id=f"ev-intake-unsupported-{slug(att.path.stem)}", source_ref=f"attachments#{att.name}",
                claim=f"The attachment '{att.name}' could not be processed ({att.classification_note}).",
                confidence=1.0, attributes={"kind": "unreadable_file", "file": att.name, "modality": att.kind,
                                            "error_state": "invalid_input", "reason": att.classification_note})

    itype_ev = store.first("incident_type")
    itype = itype_ev.attributes["incident_type"] if itype_ev else None
    required = REQUIRED_EVIDENCE.get(itype, DEFAULT_REQUIRED_EVIDENCE) if itype else DEFAULT_REQUIRED_EVIDENCE

    have = {
        "description": store.first("description") is not None,
        "damage_image": any(e.attributes.get("assessed") for e in store.by_kind("damage_assessment")),
        "repair_estimate": any(
            e.attributes.get("doc_type") == "repair_estimate" for e in store.by_kind("document_amount")),
    }
    status = {}
    for req in required:
        ok = have.get(req, False)
        status[req] = ok
        if not ok:
            why = ""
            if req == "damage_image" and store.by_kind("damage_assessment"):
                why = " (images were supplied but none could be assessed)"
            elif req == "damage_image" and any(e.attributes.get("modality") == "image" for e in store.by_kind("unreadable_file")):
                why = " (the supplied image is unreadable)"
            elif req == "repair_estimate" and (store.by_kind("unreadable_file") or store.by_kind("extraction_failed")):
                why = " (a document was supplied but could not be used)"
            add(evidence_id=f"ev-completeness-missing-{slug(req)}", source_ref="claim file",
                claim=f"Required evidence missing for a '{itype or 'unknown'}' claim: {REQUIREMENT_TEXT.get(req, req)}{why}.",
                confidence=1.0, attributes={"kind": "missing_evidence", "requirement": req, "incident_type": itype})
    return {"evidence_ids": written, "required": required, "status": status}
