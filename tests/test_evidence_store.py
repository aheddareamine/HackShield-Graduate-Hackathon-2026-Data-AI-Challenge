"""EvidenceStore writes and the citation validator (rejection of invalid output)."""
import pytest

from src.evidence_store.store import EvidenceStoreManager
from src.evidence_store.validator import validate_decision

CONTRACT = {"C-01", "C-02", "C-03", "C-04", "C-05"}


def test_invalid_evidence_is_rejected_and_logged():
    esm = EvidenceStoreManager("CLM-T")
    assert esm.add("t", evidence_id="EV_BAD", source_type="form", claim="x", confidence=0.5) is None
    assert esm.add("t", evidence_id="ev-ok", source_type="video", claim="x", confidence=0.5) is None
    assert esm.add("t", evidence_id="ev-ok", source_type="form", claim="x", confidence=1.4) is None
    assert len(esm.rejected) == 3 and esm.store.evidences == []


def test_duplicate_ids_never_overwrite():
    esm = EvidenceStoreManager("CLM-T")
    a = esm.add("t", evidence_id="ev-a", source_type="form", claim="first", confidence=1)
    b = esm.add("t", evidence_id="ev-a", source_type="form", claim="second", confidence=1)
    assert (a.evidence_id, b.evidence_id) == ("ev-a", "ev-a-2")


def test_store_validates_against_contract_schema(synthetic_results):
    esm = EvidenceStoreManager("CLM-T")
    esm.add("t", evidence_id="ev-a", source_type="image", claim="c", confidence=0.3, attributes={"kind": "x"})
    esm.set_fraud(0.1, ["s"]); esm.set_consistency("consistent", [])
    assert esm.validate_against_schema() == []


@pytest.fixture()
def covered(synthetic_results):
    from src.models.evidence import EvidenceStore
    r = synthetic_results["CLM-SYN-001"]
    return r.decision, EvidenceStore.model_validate(r.evidence_store)


def _mutate(decision, **kw):
    return decision.model_copy(update=kw, deep=True)


def test_baseline_is_valid(covered):
    d, store = covered
    assert validate_decision(d, store, CONTRACT).valid


def test_invented_evidence_id_rejected(covered):
    d, store = covered
    bad = _mutate(d, citations=d.citations + ["ev-invented-proof"])
    res = validate_decision(bad, store, CONTRACT)
    assert not res.valid and any("ev-invented-proof" in e for e in res.errors)


def test_clause_not_in_contract_rejected(covered):
    d, store = covered
    res = validate_decision(_mutate(d, citations=d.citations + ["C-99"]), store, CONTRACT)
    assert any("C-99" in e and "contract" in e for e in res.errors)


def test_clause_not_retrieved_rejected(covered):
    d, store = covered
    res = validate_decision(_mutate(d, citations=d.citations + ["C-04"]), store, CONTRACT)
    assert any("not retrieved" in e for e in res.errors)


def test_statement_without_evidence_rejected(covered):
    d, store = covered
    st = [s.model_copy() for s in d.statements]
    st[0] = st[0].model_copy(update={"evidence_ids": []})
    assert not validate_decision(_mutate(d, statements=st), store, CONTRACT).valid


def test_covered_without_deductible_clause_rejected(covered):
    d, store = covered
    res = validate_decision(_mutate(d, citations=[c for c in d.citations if c != "C-05"],
                                    statements=[s for s in d.statements if "C-05" not in s.clause_ids]), store, CONTRACT)
    assert any("C-05" in e for e in res.errors)


def test_wrong_amount_rejected(covered):
    d, store = covered
    res = validate_decision(_mutate(d, eligible_amount_eur=1850.0), store, CONTRACT)
    assert any("eligible amount" in e for e in res.errors)


def test_invented_fraud_score_rejected(covered):
    d, store = covered
    res = validate_decision(_mutate(d, fraud_score=0.9), store, CONTRACT)
    assert any("fraud_score" in e for e in res.errors)


def test_fraud_certainty_wording_rejected(covered):
    d, store = covered
    res = validate_decision(_mutate(d, explanation="The claimant committed fraud."), store, CONTRACT)
    assert any("certainty" in e for e in res.errors)


def test_automatic_route_with_low_confidence_rejected(covered):
    d, store = covered
    res = validate_decision(_mutate(d, confidence=0.4), store, CONTRACT)
    assert any("confidence" in e for e in res.errors)
