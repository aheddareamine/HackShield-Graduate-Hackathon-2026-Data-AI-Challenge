"""EvidenceStore models.

These mirror `contracts/evidence-store.schema.json` exactly (the store is also
validated against that JSON Schema at runtime, see `src/evidence_store/store.py`).
"""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

EVIDENCE_ID_PATTERN = r"^ev-[a-z0-9-]+$"

SourceType = Literal["form", "image", "pdf", "audio", "contract"]
ConsistencyStatus = Literal["consistent", "ambiguous", "inconsistent"]


class Evidence(BaseModel):
    """One structured finding written by a specialist agent.

    `attributes.kind` is a VeriClaim convention: a machine-readable tag that lets
    downstream components (and the blind arbiter) find evidence without parsing
    the free-text `claim`.
    """

    model_config = ConfigDict(extra="forbid")

    evidence_id: str = Field(pattern=EVIDENCE_ID_PATTERN)
    source_type: SourceType
    source_ref: str | None = None
    claim: str = Field(min_length=1)
    confidence: float = Field(ge=0.0, le=1.0)
    attributes: dict[str, Any] = Field(default_factory=dict)

    @property
    def kind(self) -> str | None:
        return self.attributes.get("kind")


class FraudSection(BaseModel):
    model_config = ConfigDict(extra="forbid")

    score: float = Field(ge=0.0, le=1.0)
    signals: list[str] = Field(default_factory=list)


class ConsistencySection(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: ConsistencyStatus
    issues: list[str] = Field(default_factory=list)


class EvidenceStore(BaseModel):
    """The only object the blind arbiter is allowed to read."""

    model_config = ConfigDict(extra="forbid")

    claim_id: str
    domain: Literal["auto"] = "auto"
    evidences: list[Evidence] = Field(default_factory=list)
    fraud: FraudSection = Field(default_factory=lambda: FraudSection(score=0.0, signals=[]))
    consistency: ConsistencySection = Field(
        default_factory=lambda: ConsistencySection(status="ambiguous", issues=["not audited yet"])
    )

    # --- read helpers (pure functions over the store, safe for the arbiter) ---
    def ids(self) -> set[str]:
        return {e.evidence_id for e in self.evidences}

    def get(self, evidence_id: str) -> Evidence | None:
        return next((e for e in self.evidences if e.evidence_id == evidence_id), None)

    def by_kind(self, kind: str) -> list[Evidence]:
        return [e for e in self.evidences if e.kind == kind]

    def first(self, kind: str) -> Evidence | None:
        found = self.by_kind(kind)
        return found[0] if found else None

    def clause(self, clause_id: str) -> Evidence | None:
        return next(
            (e for e in self.by_kind("contract_clause") if e.attributes.get("clause_id") == clause_id),
            None,
        )
