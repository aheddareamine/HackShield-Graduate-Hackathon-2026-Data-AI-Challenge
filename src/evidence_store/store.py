"""EvidenceStore manager: the single write path for specialist findings.

Every write is validated (Pydantic + id uniqueness). Rejected writes are not
silently dropped: they are kept in `rejected` so the trace shows them.
"""
from __future__ import annotations

import json
import re
import threading
from typing import Any

import jsonschema
from pydantic import ValidationError

from configs.config import SCHEMA_PATH
from src.models.decision import RejectedOutput
from src.models.evidence import ConsistencySection, Evidence, EvidenceStore, FraudSection

_SCHEMA: dict | None = None


def load_schema() -> dict:
    global _SCHEMA
    if _SCHEMA is None:
        _SCHEMA = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    return _SCHEMA


def slug(text: str, max_len: int = 40) -> str:
    """Make a string safe for use inside an evidence_id (^ev-[a-z0-9-]+$)."""
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return (s[:max_len].strip("-")) or "x"


class EvidenceStoreManager:
    def __init__(self, claim_id: str):
        self.store = EvidenceStore(claim_id=claim_id)
        self.rejected: list[RejectedOutput] = []
        self._lock = threading.Lock()  # specialists write concurrently

    # ------------------------------------------------------------------ writes
    def add(self, component: str, **fields: Any) -> Evidence | None:
        """Validate and append one evidence item. Returns None if rejected."""
        try:
            ev = Evidence(**fields)
        except ValidationError as exc:
            self._reject(component, [e["msg"] + f" at {e['loc']}" for e in exc.errors()], fields)
            return None
        with self._lock:
            if ev.evidence_id in self.store.ids():
                # Deterministic de-duplication: suffix a counter instead of overwriting.
                n = 2
                while f"{ev.evidence_id}-{n}" in self.store.ids():
                    n += 1
                ev = ev.model_copy(update={"evidence_id": f"{ev.evidence_id}-{n}"})
            self.store.evidences.append(ev)
        return ev

    def set_fraud(self, score: float, signals: list[str]) -> None:
        self.store.fraud = FraudSection(score=round(score, 4), signals=signals)

    def set_consistency(self, status: str, issues: list[str]) -> None:
        self.store.consistency = ConsistencySection(status=status, issues=issues)

    def _reject(self, component: str, reasons: list[str], payload: dict | None) -> None:
        safe_payload = {k: (v if isinstance(v, (str, int, float, bool, dict, list, type(None))) else str(v))
                        for k, v in (payload or {}).items()}
        self.rejected.append(RejectedOutput(component=component, reasons=reasons, payload=safe_payload))

    # ------------------------------------------------------------------ export
    def snapshot(self) -> EvidenceStore:
        """Frozen deep copy: what downstream components (and the arbiter) receive."""
        with self._lock:
            return self.store.model_copy(deep=True)

    def to_json_dict(self) -> dict:
        return self.store.model_dump(mode="json", exclude_none=True)

    def validate_against_schema(self) -> list[str]:
        """Validate the store against the official JSON Schema from contracts/."""
        validator = jsonschema.Draft202012Validator(load_schema())
        return [f"{'/'.join(map(str, e.path))}: {e.message}" for e in validator.iter_errors(self.to_json_dict())]
