"""Realistic test kit (correct vs falsified claim) and the checks ported from v7."""
from datetime import date

import pytest

from src.agents.transcript_agent import extract_date
from src.orchestrator import Orchestrator
from src.vision import damage


@pytest.fixture(scope="module")
def kit():
    o = Orchestrator()
    return {k: o.run_folder(f"data/test-kit/{k}") for k in ("kit-001", "kit-002")}


def test_correct_claim_has_no_fraud_signal(kit):
    r = kit["kit-001"]
    assert r.fraud_report.signals == []
    ids = {e["evidence_id"] for e in r.evidence_store["evidences"]}
    assert {"ev-pdf-devis-plate", "ev-pdf-devis-lines", "ev-audio-declaration-orale-date"} <= ids
    if damage.available():
        # the damage models see the front damage: everything agrees, the claim is settled (quote 4080 - deductible 300)
        assert (r.decision.decision, r.decision.route) == ("covered", "automatic")
        assert r.decision.eligible_amount_eur == 3780
        photos = [e for e in r.evidence_store["evidences"] if e["attributes"].get("kind") == "damage_assessment"]
        assert all(p["attributes"]["assessed"] and "front" in p["attributes"]["regions"] for p in photos)
    else:
        # without the models real photos cannot be assessed: a handler has to look (C-03)
        assert (r.decision.decision, r.decision.route) == ("undetermined", "human_review")
        assert "C-03" in r.decision.citations


def test_falsified_claim_goes_to_fraud_review_with_each_trap_named(kit):
    r = kit["kit-002"]
    assert (r.decision.decision, r.decision.route) == ("undetermined", "fraud_review")
    names = {s.name for s in r.fraud_report.signals}
    assert {"document_predates_incident", "plate_mismatch", "estimate_declaration_location_mismatch",
            "estimate_arithmetic_error", "amount_above_estimate", "oral_date_contradiction",
            "oral_zone_contradiction"} <= names
    assert any("franchise" in i for i in r.evidence_store["consistency"]["issues"])
    assert "C-04" in r.decision.citations and r.decision.fraud_score >= 0.5


def test_scanned_documents_are_attached_not_analysed(kit):
    ev = [e for e in kit["kit-001"].evidence_store["evidences"] if e["attributes"].get("kind") == "scanned_document"]
    assert {e["attributes"]["file"] for e in ev} == {"constat.png", "carte_grise.png"}


@pytest.mark.parametrize("text,year,expected", [
    ("C'etait le 2 aout 2026 vers 17h30", None, date(2026, 8, 2)),
    ("l'accident c'etait le 28 juillet", 2026, date(2026, 7, 28)),
    ("le 1er décembre", 2026, date(2026, 12, 1)),
    ("accident du 05/08/2026", None, date(2026, 8, 5)),
    ("je ne sais plus quand", 2026, None),
])
def test_transcript_dates(text, year, expected):
    assert extract_date(text, year)[0] == expected
