"""Prove the arbiter is blind: it decides from the EvidenceStore alone.

1. Build the EvidenceStore from a copy of the claim, DELETE the raw files,
   block every file-reading primitive, then run the arbiter.
2. The arbiter refuses any input that is not an EvidenceStore.
3. The arbiter module imports nothing that can reach the filesystem.
4. An arbiter that cites invented evidence is rejected, logged, and replaced
   by a safe human-review decision (pipeline level).
"""
import ast
import builtins
import io
import os
import pathlib
import shutil

import pytest

from src.agents import arbiter as arbiter_module
from src.agents.arbiter import RulesArbiter
from src.agents.validator import load_claim_folder
from src.models.decision import Decision, Statement
from src.orchestrator import Orchestrator
from src.perturbations import materialise_synthetic


@pytest.mark.parametrize("cid", ["CLM-SYN-001", "CLM-SYN-002", "CLM-SYN-003", "CLM-SYN-004"])
def test_arbiter_works_with_raw_files_deleted_and_io_blocked(tmp_path, monkeypatch, cid):
    folder = materialise_synthetic(cid, tmp_path)
    orch = Orchestrator()
    esm, _, clause_ids, _ = orch.build_store(lambda: load_claim_folder(folder))
    store = esm.snapshot()
    reference = orch.run_folder(folder).decision

    shutil.rmtree(folder)  # raw pieces are gone
    assert not folder.exists()

    def blocked(*a, **k):
        raise AssertionError(f"arbiter tried to read a file: {a[:1]}")
    monkeypatch.setattr(builtins, "open", blocked)
    monkeypatch.setattr(io, "open", blocked)
    monkeypatch.setattr(os, "open", blocked)
    monkeypatch.setattr(pathlib.Path, "read_text", blocked)
    monkeypatch.setattr(pathlib.Path, "read_bytes", blocked)
    monkeypatch.setattr(pathlib.Path, "open", blocked)

    d = RulesArbiter().decide(store)
    monkeypatch.undo()
    assert (d.decision, d.route, d.citations) == (reference.decision, reference.route, reference.citations)


def test_arbiter_rejects_raw_inputs(tmp_path):
    folder = materialise_synthetic("CLM-SYN-001", tmp_path)
    with pytest.raises(TypeError):
        RulesArbiter().decide(load_claim_folder(folder))
    with pytest.raises(TypeError):
        RulesArbiter().decide({"claim_id": "x", "evidences": []})


def test_arbiter_module_has_no_filesystem_imports():
    tree = ast.parse(pathlib.Path(arbiter_module.__file__).read_text())
    imported = {a.name.split(".")[0] for n in ast.walk(tree) if isinstance(n, ast.Import) for a in n.names}
    imported |= {(n.module or "").split(".")[0] for n in ast.walk(tree) if isinstance(n, ast.ImportFrom)}
    assert not imported & {"os", "pathlib", "shutil", "io", "glob"}
    calls = {n.func.id for n in ast.walk(tree) if isinstance(n, ast.Call) and isinstance(n.func, ast.Name)}
    assert "open" not in calls


class LyingArbiter:
    """Simulates a hallucinating model: cites evidence that does not exist."""
    name = "lying"

    def decide(self, store):
        return Decision(claim_id=store.claim_id, decision="covered", route="automatic", needs_human_review=False,
                        fraud_score=store.fraud.score, fraud_risk="low", citations=["ev-made-up", "C-01", "C-05"],
                        statements=[Statement(text="Covered.", evidence_ids=["ev-made-up"], clause_ids=["C-01"])],
                        confidence=0.99, explanation="Covered.", arbiter="lying", eligible_amount_eur=1850)


def test_invented_citation_rejected_observable_and_safe(orch):
    r = Orchestrator(arbiter=LyingArbiter()).run_synthetic("CLM-SYN-001")
    assert r.decision.route == "human_review" and r.decision.decision == "undetermined"
    assert "citation_invalid" in r.error_states
    assert r.decision.arbiter == "safe-fallback"
    rejected = [x for x in r.rejected_outputs if x.component == "arbiter:lying"]
    assert rejected and any("ev-made-up" in reason for reason in rejected[0].reasons)
    assert rejected[0].payload["citations"][0] == "ev-made-up"  # the bad output is kept for audit
    assert any(t.step == "arbiter" and t.status == "failed" for t in r.trace)
