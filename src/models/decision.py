"""Decision, fraud report and pipeline result models."""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

CoverageDecision = Literal["covered", "not_covered", "undetermined"]
Route = Literal["automatic", "human_review", "fraud_review"]
FraudRisk = Literal["low", "medium", "high", "unknown"]
ErrorState = Literal[
    "invalid_input", "low_quality", "extraction_failed", "citation_invalid", "needs_human_review"
]


class FraudSignal(BaseModel):
    name: str
    description: str
    weight: float = Field(ge=0, le=1)
    confidence: float = Field(ge=0, le=1)
    evidence_ids: list[str] = Field(default_factory=list)
    material: bool = False  # material contradiction in the sense of clause C-04

    @property
    def contribution(self) -> float:
        return self.weight * self.confidence

    def as_text(self) -> str:
        ev = ", ".join(self.evidence_ids) or "aucune preuve"
        return (
            f"{self.name} : {self.description} "
            f"(poids={self.weight:.2f}, confiance={self.confidence:.2f}, preuves=[{ev}])"
        )


class FraudReport(BaseModel):
    score: float = Field(ge=0, le=1)
    risk: FraudRisk
    signals: list[FraudSignal] = Field(default_factory=list)
    evidence_complete: bool = True
    review_threshold: float
    disclaimer: str = (
        "Le score de fraude est un indicateur de risque qui déclenche une revue humaine. "
        "Il ne constitue jamais une preuve de fraude (clause C-04)."
    )


class Statement(BaseModel):
    """One sentence of the decision. Must cite at least one evidence_id."""

    text: str
    evidence_ids: list[str] = Field(default_factory=list)
    clause_ids: list[str] = Field(default_factory=list)


class Decision(BaseModel):
    claim_id: str
    decision: CoverageDecision
    route: Route
    needs_human_review: bool
    fraud_score: float = Field(ge=0, le=1)
    fraud_risk: FraudRisk
    fraud_signals: list[str] = Field(default_factory=list)
    eligible_amount_eur: float | None = None
    deductible_eur: float | None = None
    citations: list[str] = Field(default_factory=list)  # evidence ids + clause ids
    statements: list[Statement] = Field(default_factory=list)
    confidence: float = Field(ge=0, le=1)
    review_reasons: list[str] = Field(default_factory=list)
    error_states: list[ErrorState] = Field(default_factory=list)
    explanation: str
    arbiter: str = "rules-v1"
    disclaimer: str | None = None

    def evidence_citations(self) -> list[str]:
        return [c for c in self.citations if c.startswith("ev-")]

    def clause_citations(self) -> list[str]:
        return [c for c in self.citations if not c.startswith("ev-")]


class StepTrace(BaseModel):
    step: str
    status: Literal["ok", "degraded", "failed", "skipped"]
    duration_ms: float
    detail: str | None = None
    errors: list[str] = Field(default_factory=list)
    data: dict[str, Any] = Field(default_factory=dict)


class RejectedOutput(BaseModel):
    """Invalid outputs are kept, not silently dropped (observability requirement)."""

    component: str
    reasons: list[str]
    payload: dict[str, Any] | None = None


class PipelineResult(BaseModel):
    claim_id: str
    decision: Decision
    evidence_store: dict[str, Any]
    fraud_report: FraudReport | None = None
    letter: str
    trace: list[StepTrace] = Field(default_factory=list)
    rejected_outputs: list[RejectedOutput] = Field(default_factory=list)
    error_states: list[ErrorState] = Field(default_factory=list)
    latency_ms: float = 0.0
