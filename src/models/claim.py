"""Intake models: the normalised claim file handed to the orchestrator."""
from __future__ import annotations

from datetime import date, datetime
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

FileKind = Literal["image", "document", "form", "audio", "transcript", "scan", "unsupported", "missing"]


class Attachment(BaseModel):
    path: Path
    declared_type: str | None = None  # what the claim form says ("image", "pdf", ...)
    kind: FileKind = "unsupported"  # filled by the classifier
    classification_note: str | None = None

    @property
    def name(self) -> str:
        return self.path.name


class Policy(BaseModel):
    policy_id: str
    product: str | None = None
    effective_from: date | None = None
    effective_to: date | None = None
    coverage: list[str] = Field(default_factory=list)
    deductible_eur: float | None = None


class ClaimForm(BaseModel):
    """Normalised claim form. Raw values are kept in `raw` for traceability."""

    claim_id: str
    policy_id: str | None = None
    incident_date: date | None = None
    incident_type: str | None = None
    incident_type_inferred: bool = False
    description: str | None = None
    location: str | None = None
    estimated_amount_eur: float | None = None
    requested_reimbursement_eur: float | None = None
    damaged_area: str | None = None
    vehicle_plate: str | None = None
    vehicle_model: str | None = None
    declared_at: datetime | None = None
    reported_by: str | None = None
    form_ref: str = "claim.json"
    raw: dict = Field(default_factory=dict)


class ClaimBundle(BaseModel):
    """Everything intake produced. Specialists read from here; the arbiter never does."""

    claim_id: str
    form: ClaimForm | None = None
    policy: Policy | None = None
    attachments: list[Attachment] = Field(default_factory=list)
    contract_path: Path | None = None
    base_dir: Path | None = None
    intake_errors: list[str] = Field(default_factory=list)
