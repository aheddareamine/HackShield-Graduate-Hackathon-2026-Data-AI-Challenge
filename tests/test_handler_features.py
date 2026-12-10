"""Claim-handler features: notes, case export and re-import, dashboard, portfolio, photo fallback."""
import io
import json

from fastapi.testclient import TestClient

from src.api import main as api
from src.api.main import app

client = TestClient(app)


def _run(case="CLM-KIT-002"):
    return client.post(f"/api/claims/run/{case}").json()


def test_notes_are_kept_and_never_change_the_decision():
    r = _run()
    n = client.post(f"/api/claims/{r['run_id']}/notes", json={"author": "S. Bennani", "text": "Garage appelé", "document": "devis.pdf"})
    assert n.status_code == 200 and n.json()["document"] == "devis.pdf"
    bad = client.post(f"/api/claims/{r['run_id']}/notes", json={"author": "x", "text": "y", "document": "nope.pdf"})
    assert bad.status_code == 404
    detail = client.get(f"/api/claims/{r['run_id']}").json()
    assert [x["text"] for x in detail["notes"]] == ["Garage appelé"]
    assert detail["route"] == r["route"] and detail["notes_count"] == 1


def test_export_then_import_restores_notes_reviews_and_files():
    r = _run()
    rid = r["run_id"]
    client.post(f"/api/claims/{rid}/notes", json={"author": "K. Alaoui", "text": "Constat vérifié", "document": None})
    client.post(f"/api/claims/{rid}/review", json={"action": "request_documents", "reviewer": "K. Alaoui", "comment": "Devis corrigé"})
    exported = client.get(f"/api/claims/{rid}/export")
    assert exported.status_code == 200 and "attachment" in exported.headers["content-disposition"]
    back = client.post("/api/claims/import", files={"file": ("d.json", exported.content, "application/json")}).json()
    assert back["claim_id"] == "CLM-KIT-002" and back["source"] == "import" and back["review_status"] == "request_documents"
    detail = client.get(f"/api/claims/{back['run_id']}").json()
    assert detail["notes"][0]["text"] == "Constat vérifié"
    assert detail["result"]["decision"] == r["result"]["decision"]
    assert client.get(f"/api/claims/{back['run_id']}/files/devis.pdf").status_code == 200


def test_import_rejects_other_files():
    resp = client.post("/api/claims/import", files={"file": ("x.json", io.BytesIO(b'{"a": 1}'), "application/json")})
    assert resp.status_code == 400 and resp.json()["error"]["code"] == "invalid_export"


def test_portfolio_and_dashboard():
    n = api.load_portfolio()
    assert n == 60
    d = client.get("/api/dashboard").json()
    assert d["total"] >= 60 and d["portfolio"]["done"]
    assert sum(d["routes"].values()) == d["total"]
    assert d["routes"].get("automatic", 0) > 0 and d["routes"].get("fraud_review", 0) > 0
    runs = client.get("/api/claims").json()
    assert any(r["policyholder"] and r["city"] for r in runs)


def test_photo_without_models_is_not_assessed(monkeypatch):
    from pathlib import Path
    from src.agents.image_agent import analyse_raster
    monkeypatch.setenv("VERICLAIM_VISION", "off")
    res = analyse_raster(Path("data/test-kit/kit-001/photo_avant.jpg"))
    assert res["assessed"] is False and res["confidence"] < 0.7
