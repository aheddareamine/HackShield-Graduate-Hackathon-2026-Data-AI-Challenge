"""Degraded inputs: the pipeline never crashes, explains the failure and stays usable."""
import pytest

from src.agents import image_agent
from src.evidence_store.validator import validate_decision
from src.models.evidence import EvidenceStore
from src.orchestrator import Orchestrator
from src.perturbations import PERTURBATIONS, materialise_synthetic

CONTRACT = {"C-01", "C-02", "C-03", "C-04", "C-05"}


@pytest.mark.parametrize("p", PERTURBATIONS, ids=[p.name for p in PERTURBATIONS])
def test_perturbation(tmp_path, orch, p):
    folder = materialise_synthetic(p.base, tmp_path)
    p.apply(folder)
    r = orch.run_folder(folder)
    d = r.decision
    assert d.route == p.expected_route, d.review_reasons
    assert d.decision == p.expected_decision
    if p.expected_error_state:
        assert p.expected_error_state in d.error_states, d.error_states
    if d.route != "automatic":
        assert d.review_reasons, "a degraded case must explain why it goes to a human"
        assert "needs_human_review" in d.error_states
    store = EvidenceStore.model_validate(r.evidence_store)
    assert validate_decision(d, store, CONTRACT).valid
    assert r.letter  # a usable output is always produced


def test_agent_crash_is_contained(tmp_path, monkeypatch):
    import src.orchestrator as o

    def boom(*a, **k):
        raise RuntimeError("simulated PDF parser crash")
    monkeypatch.setattr(o, "run_pdf_agent", boom)
    folder = materialise_synthetic("CLM-SYN-001", tmp_path)
    r = Orchestrator().run_folder(folder)
    assert any(t.step == "pdf_agent" and t.status == "failed" for t in r.trace)
    assert "extraction_failed" in r.decision.error_states
    assert r.decision.route == "human_review"


def test_raster_photo_without_damage_model_goes_to_human(orch):
    r = orch.run_folder("data/eval-split/tst-008")  # readable PNG photo
    img = next(e for e in r.evidence_store["evidences"] if e["evidence_id"].startswith("ev-image-"))
    assert img["attributes"]["assessed"] is False
    assert r.decision.route == "human_review"


def test_svg_with_entities_is_refused(tmp_path):
    p = tmp_path / "evil.svg"
    p.write_text('<!DOCTYPE svg [<!ENTITY a "aaaa">]><svg xmlns="http://www.w3.org/2000/svg">&a;</svg>')
    with pytest.raises(image_agent.ImageUnreadable):
        image_agent.analyse_svg(p)
