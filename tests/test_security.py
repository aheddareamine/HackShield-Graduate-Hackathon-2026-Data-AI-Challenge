"""HTTP security layer: headers, same-origin guard, rate limit, error hygiene, folder upload, import check."""
import base64
import json
from pathlib import Path

from fastapi.testclient import TestClient

from src.api import main as api
from src.api import security
from src.api.main import app

client = TestClient(app)
KIT = Path(__file__).resolve().parent.parent / "data" / "test-kit" / "kit-002"


def _folder_files(prefix="kit-002/"):
    return [("files", (prefix + p.name, p.read_bytes(), "application/octet-stream")) for p in sorted(KIT.iterdir())]


def test_security_headers_on_api_and_page():
    r = client.get("/api/health")
    for h in ("x-content-type-options", "x-frame-options", "referrer-policy", "permissions-policy",
              "content-security-policy"):
        assert h in r.headers, h
    assert "script-src 'self'" in r.headers["content-security-policy"]
    assert r.headers["cache-control"] == "no-store"


def test_served_attachment_cannot_run_scripts():
    rid = client.post("/api/claims/run/CLM-KIT-002").json()["run_id"]
    r = client.get(f"/api/claims/{rid}/files/devis.pdf")
    assert r.headers["content-security-policy"].startswith("default-src 'none'")
    assert r.headers["x-content-type-options"] == "nosniff"


def test_cross_site_write_is_refused_and_same_site_allowed():
    evil = client.post("/api/claims/run/CLM-SYN-001", headers={"Origin": "https://evil.example"})
    assert evil.status_code == 403 and evil.json()["error"]["code"] == "cross_origin_refused"
    fetch_meta = client.post("/api/claims/run/CLM-SYN-001", headers={"Sec-Fetch-Site": "cross-site"})
    assert fetch_meta.status_code == 403
    ok = client.post("/api/claims/run/CLM-SYN-001", headers={"Origin": "http://testserver"})
    assert ok.status_code == 200
    # reading is never blocked
    assert client.get("/api/cases", headers={"Origin": "https://evil.example"}).status_code == 200


def test_rate_limit_returns_429_with_retry_after(monkeypatch):
    monkeypatch.setattr(security.limiter, "enabled", True)
    monkeypatch.setitem(security.limiter.rules, "heavy", (3, 60))
    security.limiter.reset()
    try:
        codes = [client.post("/api/claims/run/CLM-SYN-001").status_code for _ in range(4)]
        assert codes == [200, 200, 200, 429]
        r = client.post("/api/claims/run/CLM-SYN-001")
        assert r.json()["error"]["code"] == "rate_limited" and int(r.headers["retry-after"]) >= 1
    finally:
        security.limiter.reset()


def test_oversized_request_refused_before_reading():
    r = client.post("/api/claims/import", headers={"Content-Length": str(security.MAX_REQUEST_BYTES + 1)},
                    content=b"x")
    assert r.status_code == 413


def test_internal_error_hides_details(monkeypatch):
    def boom():
        raise RuntimeError("/home/secret/path leaked")
    monkeypatch.setattr(api, "_catalogue", boom)
    r = TestClient(app, raise_server_exceptions=False).get("/api/cases")
    body = r.json()["error"]
    assert r.status_code == 500 and body["code"] == "internal_error" and len(body["incident"]) == 8
    assert "secret" not in r.text


def test_validation_error_does_not_echo_input():
    rid = client.post("/api/claims/run/CLM-SYN-001").json()["run_id"]
    r = client.post(f"/api/claims/{rid}/review", json={"action": "<script>alert(1)</script>", "reviewer": "x"})
    assert r.status_code == 422 and "<script>" not in r.text


def test_dropped_folder_is_analysed():
    files = _folder_files() + [("files", ("kit-002/.DS_Store", b"\x00\x01", "application/octet-stream"))]
    r = client.post("/api/claims/upload", files=files)
    assert r.status_code == 200
    body = r.json()
    assert body["claim_id"] == "CLM-KIT-002" and body["route"] == "fraud_review"
    assert not any(api.UPLOAD_DIR.iterdir())  # nothing left on disk


def test_duplicate_names_refused():
    files = _folder_files("a/") + [("files", ("b/claim.json", b"{}", "application/json"))]
    r = client.post("/api/claims/upload", files=files)
    assert r.status_code == 400 and r.json()["error"]["code"] == "duplicate_names"


def test_tampered_export_is_refused_on_import():
    rid = client.post("/api/claims/run/CLM-KIT-002").json()["run_id"]
    payload = json.loads(client.get(f"/api/claims/{rid}/export").content)
    d = payload["result"]["decision"]
    d.update(decision="covered", route="automatic", needs_human_review=False, confidence=0.95)
    r = client.post("/api/claims/import", files={"file": ("d.json", json.dumps(payload).encode(), "application/json")})
    assert r.status_code == 422 and r.json()["error"]["code"] == "tampered_export"


def test_import_cannot_declare_html_or_escape_names():
    rid = client.post("/api/claims/run/CLM-KIT-002").json()["run_id"]
    payload = json.loads(client.get(f"/api/claims/{rid}/export").content)
    payload["dossier"]["files"]["../../evil.html"] = {"media_type": "text/html",
                                                      "base64": base64.b64encode(b"<script>x</script>").decode()}
    back = client.post("/api/claims/import",
                       files={"file": ("d.json", json.dumps(payload).encode(), "application/json")}).json()
    r = client.get(f"/api/claims/{back['run_id']}/files/evil.html")
    assert r.status_code == 200 and r.headers["content-type"] == "application/octet-stream"


def test_security_page_checks_all_pass():
    r = client.get("/api/security").json()
    assert r["total"] >= 8 and r["passed"] == r["total"], [c for c in r["checks"] if not c["passed"]]
    assert r["limits"] and r["protections"]



def test_untrusted_photo_result_is_not_a_material_contradiction():
    """SIN-2026-04157 carries a real photo where the models see no damage (confidence 0.6). That doubtful result
    must not send the claim to fraud review on its own: it goes to a human instead."""
    import pytest
    from src.agents.validator import load_claim_folder
    from src.orchestrator import Orchestrator
    from src.vision import damage
    if not damage.available():
        pytest.skip("vision models not installed")
    folder = Path(__file__).resolve().parent.parent / "data" / "portfolio" / "sin-2026-04157"
    r = Orchestrator().run(lambda: load_claim_folder(folder))
    sev = [s for s in r.fraud_report.signals if s.name == "severity_mismatch"]
    assert sev and not sev[0].material and sev[0].confidence < 0.70
    assert r.decision.route == "human_review"
