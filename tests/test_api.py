"""HTTP API: processing, evidence access, uploads (incl. broken ones) and human review."""
import json
from pathlib import Path

from fastapi.testclient import TestClient

from src.api.main import app

client = TestClient(app)


def test_health_and_cases():
    assert client.get("/api/health").json()["status"] == "ok"
    ids = {c["case_id"] for c in client.get("/api/cases").json()}
    assert {"CLM-SYN-001", "CLM-SYN-004", "TST-001"} <= ids


def test_run_case_and_trace_citations():
    r = client.post("/api/claims/run/CLM-SYN-001").json()
    assert (r["decision"], r["route"]) == ("covered", "automatic")
    ev_ids = {e["evidence_id"] for e in client.get(f"/api/claims/{r['run_id']}/evidence").json()["evidences"]}
    decision = client.get(f"/api/claims/{r['run_id']}/decision").json()
    assert all(c in ev_ids for c in decision["citations"] if c.startswith("ev-"))


def test_unknown_ids_give_structured_errors():
    assert client.post("/api/claims/run/NOPE").json()["error"]["code"] == "unknown_case"
    resp = client.get("/api/claims/doesnotexist")
    assert resp.status_code == 404 and resp.json()["error"]["code"] == "unknown_run"


def test_upload_folder():
    folder = Path("data/eval-split/tst-001")
    files = [("files", (p.name, p.read_bytes())) for p in folder.iterdir()]
    r = client.post("/api/claims/upload", files=files).json()
    assert r["claim_id"] == "TST-001" and r["decision"] == "covered"
    assert not any(Path("results/uploads").glob("*/claim.json"))  # raw pieces not kept


def test_upload_broken_claim_is_handled_not_crashed():
    r = client.post("/api/claims/upload", files=[("files", ("claim.json", b"{ not json"))])
    assert r.status_code == 200
    body = r.json()
    assert body["route"] == "human_review" and "invalid_input" in body["error_states"]


def test_review_flow(tmp_path, monkeypatch):
    import src.api.main as api
    monkeypatch.setattr(api, "REVIEW_LOG", tmp_path / "reviews.jsonl")
    run = client.post("/api/claims/run/CLM-SYN-003").json()
    assert run["review_status"] == "pending"
    bad = client.post(f"/api/claims/{run['run_id']}/review",
                      json={"action": "override", "reviewer": "hajar", "final_decision": "covered"})
    assert bad.json()["error"]["code"] == "missing_comment"
    ok = client.post(f"/api/claims/{run['run_id']}/review",
                     json={"action": "override", "reviewer": "hajar", "final_decision": "covered",
                           "comment": "Facture du garage reçue, montant confirmé."}).json()
    assert ok["automated_decision"] == "undetermined" and ok["final_decision"] == "covered"
    assert json.loads((tmp_path / "reviews.jsonl").read_text().splitlines()[0])["reviewer"] == "hajar"
    assert client.get(f"/api/claims/{run['run_id']}").json()["review_status"] == "override"
