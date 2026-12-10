"""HTTP API: processing, evidence access, uploads (incl. broken ones) and human review."""
import pytest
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


def test_dossier_view_and_file_serving():
    run = client.post("/api/claims/run/CLM-KIT-002").json()
    detail = client.get(f"/api/claims/{run['run_id']}").json()
    names = {a["name"]: a for a in detail["dossier"]["attachments"]}
    assert names["devis.pdf"]["text"] and "98765-B-2" in names["devis.pdf"]["text"]
    assert names["constat.png"]["kind"] == "scan" and detail["dossier"]["form"]["vehicle"]["plate"] == "12345-A-6"
    f = client.get(f"/api/claims/{run['run_id']}/files/photo_avant.jpg")
    assert f.status_code == 200 and f.headers["content-type"] == "image/jpeg"
    assert "default-src 'none'" in f.headers["content-security-policy"]
    assert client.get(f"/api/claims/{run['run_id']}/files/..%2Fclaim.json").status_code == 404


def test_live_degradation_changes_the_route_without_touching_raw_data():
    keys = {d["key"] for d in client.get("/api/degradations").json()}
    assert "retirer_devis" in keys
    r = client.post("/api/claims/run/CLM-SYN-001/degrade/retirer_devis").json()
    assert r["route"] == "human_review" and "retirer le devis" in r["source"]
    assert client.post("/api/claims/run/CLM-SYN-001").json()["route"] == "automatic"  # original untouched
    assert client.post("/api/claims/run/CLM-SYN-001/degrade/gonfler_montant").json()["route"] == "fraud_review"
    assert client.post("/api/claims/run/CLM-SYN-001/degrade/nope").json()["error"]["code"] == "unknown_degradation"


@pytest.mark.parametrize("mode,expected_error", [
    ("invented_citation", "ev-expertise-inventee"),
    ("certainty_wording", "certainty"),
    ("unsupported_coverage", "covered"),
])
def test_tampered_decision_is_rejected(mode, expected_error):
    run = client.post("/api/claims/run/CLM-SYN-003").json()
    out = client.post(f"/api/claims/{run['run_id']}/tamper", json={"mode": mode}).json()
    assert out["valid"] is False and any(expected_error in e for e in out["errors"])
    # the stored decision is unchanged
    assert client.get(f"/api/claims/{run['run_id']}/decision").json()["route"] == "fraud_review"
