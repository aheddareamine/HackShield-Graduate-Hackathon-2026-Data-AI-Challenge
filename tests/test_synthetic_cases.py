"""The 4 mandatory cases of data/synthetic-dataset (dev split)."""
import json

import pytest

from configs.config import SYNTHETIC_DIR
from src.evidence_store.validator import CERTAIN_FRAUD_RE, validate_decision
from src.models.evidence import EvidenceStore

EXPECTED = {e["claim_id"]: e for e in json.loads((SYNTHETIC_DIR / "expected-results.json").read_text())}
CONTRACT_IDS = {"C-01", "C-02", "C-03", "C-04", "C-05"}


@pytest.mark.parametrize("cid", sorted(EXPECTED))
def test_decision_route_and_citations(synthetic_results, cid):
    exp, r = EXPECTED[cid], synthetic_results[cid]
    d = r.decision
    assert d.decision == exp["coverage_decision"]
    assert d.route == exp["route"]
    assert d.fraud_risk == exp["fraud_risk"]
    for clause in exp["required_citations"]:
        assert clause in d.citations, f"{cid} must cite {clause}"
    assert d.needs_human_review == (exp["route"] != "automatic")


@pytest.mark.parametrize("cid", sorted(EXPECTED))
def test_every_citation_is_valid(synthetic_results, cid):
    r = synthetic_results[cid]
    store = EvidenceStore.model_validate(r.evidence_store)
    check = validate_decision(r.decision, store, CONTRACT_IDS)
    assert check.valid, check.errors
    assert check.existing == check.checked
    assert r.rejected_outputs == []


@pytest.mark.parametrize("cid", sorted(EXPECTED))
def test_store_matches_official_schema(synthetic_results, cid):
    schema_step = next(t for t in synthetic_results[cid].trace if t.step == "schema_validation")
    assert schema_step.status == "ok", schema_step.errors


def test_001_deductible_applied(synthetic_results):
    d = synthetic_results["CLM-SYN-001"].decision
    assert d.eligible_amount_eur == 1550.0 and d.deductible_eur == 300.0
    assert d.confidence >= 0.7


def test_002_no_invented_conclusion(synthetic_results):
    d = synthetic_results["CLM-SYN-002"].decision
    assert d.eligible_amount_eur is None
    assert "C-04" not in d.citations  # missing evidence is not treated as fraud (C-03)
    assert any("devis de réparation" in r for r in d.review_reasons)


def test_003_fraud_review_without_accusation(synthetic_results):
    r = synthetic_results["CLM-SYN-003"]
    names = {s.name for s in r.fraud_report.signals}
    assert {"amount_mismatch", "document_predates_incident"} <= names
    assert r.evidence_store["consistency"]["status"] == "inconsistent"
    texts = [r.decision.explanation, r.letter, *(s.text for s in r.decision.statements)]
    assert not any(CERTAIN_FRAUD_RE.search(t) for t in texts)
    assert "fraude" not in r.letter.lower()  # neutral letter to the policyholder


def test_004_exclusion_low_risk(synthetic_results):
    r = synthetic_results["CLM-SYN-004"]
    c02 = next(e for e in r.evidence_store["evidences"] if e["evidence_id"] == "ev-contract-c-02")
    assert c02["attributes"]["applies"] is True and c02["attributes"]["exclusion"] is True
    assert r.decision.fraud_score < 0.3
