"""Held-out split: structural guarantees only (accuracy is reported by src.evaluate, not asserted)."""
import json
from pathlib import Path

import pytest

from src.evidence_store.validator import validate_decision
from src.models.evidence import EvidenceStore

LABELS = json.loads(Path("data/eval-split/labels.json").read_text())


@pytest.mark.parametrize("lab", LABELS, ids=[l["claim_id"] for l in LABELS])
def test_heldout_case_is_valid_and_traceable(orch, lab):
    r = orch.run_folder(lab["folder"])
    store = EvidenceStore.model_validate(r.evidence_store)
    assert validate_decision(r.decision, store, {"C-01", "C-02", "C-03", "C-04", "C-05"}).valid
    assert all(t.status != "failed" for t in r.trace if t.step == "schema_validation")
