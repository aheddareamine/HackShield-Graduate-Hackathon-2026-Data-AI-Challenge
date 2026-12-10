"""VeriClaim HTTP API (FastAPI) + static hosting of the React UI.

    uvicorn src.api.main:app --reload        # http://127.0.0.1:8000  (UI)  /docs (OpenAPI)

The API is a thin layer over the deterministic orchestrator: it never takes a
decision itself. Reviewer actions are recorded next to the automated decision,
never instead of it, so the audit trail keeps both.
"""
from __future__ import annotations

import json
import mimetypes
import re
import shutil
import tempfile
import threading
import uuid
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from configs.config import RESULTS_DIR, ROOT, SYNTHETIC_DIR
from configs.config import DEFAULT_CONTRACT
from src.agents.contract_reasoner import parse_contract
from src.agents.pdf_agent import DocumentUnreadable, extract_text
from src.agents.validator import load_claim_folder, load_synthetic_case, validate_and_classify
from src.evidence_store.validator import validate_decision
from src.models.decision import PipelineResult, Statement
from src.models.evidence import EvidenceStore
from src.orchestrator import Orchestrator
from src.perturbations import LIVE_DEGRADATIONS, materialise_synthetic

UPLOAD_DIR = RESULTS_DIR / "uploads"
REVIEW_LOG = RESULTS_DIR / "reviews.jsonl"
NOTES_LOG = RESULTS_DIR / "notes.jsonl"
PORTFOLIO_DIR = ROOT / "data" / "portfolio"
FRONTEND_DIST = ROOT / "frontend" / "dist"
KIT_DIR = ROOT / "data" / "test-kit"
EVAL_DIR = ROOT / "data" / "eval-split"
# Served attachments are shown inside <img>/<iframe>; this header stops any script they might carry.
FILE_HEADERS = {"Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
                "X-Content-Type-Options": "nosniff"}
MAX_UPLOAD_FILES = 10
MAX_UPLOAD_BYTES = 15 * 1024 * 1024
SAFE_NAME = re.compile(r"[^A-Za-z0-9._-]")

app = FastAPI(
    title="VeriClaim API",
    version="1.0.0",
    description="Tri et arbitrage traçable de sinistres automobiles (prototype, données synthétiques).",
)
_orch = Orchestrator()
_runs: dict[str, dict] = {}  # run_id -> {"result": PipelineResult, "source": str, "created_at": str}
_reviews: dict[str, list[dict]] = {}
_notes: dict[str, list[dict]] = {}
_lock = threading.Lock()
_portfolio_state = {"loaded": 0, "total": 0, "done": False}


# ----------------------------------------------------------------------------- errors
class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str):
        self.status, self.code, self.message = status, code, message


@app.exception_handler(ApiError)
async def _api_error(_: Request, exc: ApiError):
    return JSONResponse(status_code=exc.status, content={"error": {"code": exc.code, "message": exc.message}})


@app.exception_handler(RequestValidationError)
async def _validation_error(_: Request, exc: RequestValidationError):
    return JSONResponse(status_code=422, content={"error": {"code": "invalid_request",
                                                            "message": "Requête invalide", "details": exc.errors()}})


@app.exception_handler(Exception)
async def _unexpected(_: Request, exc: Exception):  # never leak a stack trace to the client
    return JSONResponse(status_code=500, content={"error": {"code": "internal_error", "message": str(exc)[:300]}})


# ----------------------------------------------------------------------------- catalogue of demo cases
def _catalogue() -> list[dict]:
    cases = []
    kit = KIT_DIR / "labels.json"
    if kit.exists():
        for lab in json.loads(kit.read_text("utf-8")):
            cases.append({"case_id": lab["claim_id"], "split": "kit", "title": lab.get("scenario"),
                          "expected_route": lab.get("route")})
    expected = {e["claim_id"]: e for e in json.loads((SYNTHETIC_DIR / "expected-results.json").read_text("utf-8"))}
    for c in json.loads((SYNTHETIC_DIR / "claims.json").read_text("utf-8")):
        cases.append({"case_id": c["claim_id"], "split": "dev", "title": c["incident"]["description"],
                      "expected_route": expected.get(c["claim_id"], {}).get("route")})
    labels = ROOT / "data" / "eval-split" / "labels.json"
    if labels.exists():
        for lab in json.loads(labels.read_text("utf-8")):
            cases.append({"case_id": lab["claim_id"], "split": "test", "title": lab.get("scenario"),
                          "expected_route": lab.get("route")})
    return cases


def _case_folder(case_id: str) -> Path | None:
    if case_id.startswith("TST-") and (EVAL_DIR / case_id.lower()).is_dir():
        return EVAL_DIR / case_id.lower()
    if case_id.startswith("CLM-KIT-"):
        folder = KIT_DIR / f"kit-{case_id.rsplit('-', 1)[-1]}"
        return folder if folder.is_dir() else None
    return None


def _load_case(case_id: str):
    if case_id.startswith("CLM-SYN-"):
        return lambda: load_synthetic_case(case_id)
    folder = _case_folder(case_id)
    if folder is not None:
        return lambda: load_claim_folder(folder)
    raise ApiError(404, "unknown_case", f"Cas inconnu : {case_id}")


def _dossier(load) -> dict:
    """What came in, for display only: form fields and the attachments (bytes kept in memory).

    This never feeds the decision, which is taken from the EvidenceStore alone."""
    try:
        bundle = validate_and_classify(load())
    except Exception:  # the pipeline reports intake problems itself
        return {"form": None, "attachments": [], "files": {}}
    files, atts = {}, []
    for a in bundle.attachments:
        info = {"name": a.name, "declared_type": a.declared_type, "kind": a.kind, "note": a.classification_note,
                "size": None, "media_type": None, "text": None}
        p = a.path
        if p.exists() and p.is_file() and p.stat().st_size <= MAX_UPLOAD_BYTES:
            data = p.read_bytes()
            info["size"] = len(data)
            info["media_type"] = mimetypes.guess_type(p.name)[0] or "application/octet-stream"
            files[a.name] = (data, info["media_type"])
            if a.kind in ("document", "transcript"):
                try:
                    info["text"] = extract_text(p)[0][:4000]
                except DocumentUnreadable as exc:
                    info["text_error"] = str(exc)
        atts.append(info)
    form = bundle.form.raw if bundle.form else None
    return {"form": form, "attachments": atts, "files": files}


def _store(result: PipelineResult, source: str, dossier: dict | None = None, created_at: str | None = None) -> dict:
    run_id = uuid.uuid4().hex[:10]
    entry = {"run_id": run_id, "result": result, "source": source, "dossier": dossier or {},
             "created_at": created_at or datetime.now(timezone.utc).isoformat(timespec="seconds")}
    with _lock:
        _runs[run_id] = entry
    return entry


def _summary(entry: dict) -> dict:
    r: PipelineResult = entry["result"]
    d = r.decision
    reviews = _reviews.get(entry["run_id"], [])
    form = (entry.get("dossier") or {}).get("form") or {}
    inc, meta = form.get("incident") or {}, form.get("meta") or {}
    return {"run_id": entry["run_id"], "claim_id": r.claim_id, "source": entry["source"],
            "policyholder": meta.get("policyholder"), "city": meta.get("city"), "garage": meta.get("garage"),
            "channel": meta.get("channel"), "incident_type": inc.get("type"), "incident_date": inc.get("date"),
            "declared_amount": inc.get("estimated_amount_eur", form.get("estimated_amount_eur")),
            "eligible_amount": d.eligible_amount_eur, "plate": (form.get("vehicle") or {}).get("plate"),
            "notes_count": len(_notes.get(entry["run_id"], [])),
            "created_at": entry["created_at"], "decision": d.decision, "route": d.route,
            "needs_human_review": d.needs_human_review, "fraud_score": d.fraud_score, "fraud_risk": d.fraud_risk,
            "confidence": d.confidence, "error_states": r.error_states, "latency_ms": r.latency_ms,
            "main_reason": _main_reason(r),
            "review_status": reviews[-1]["action"] if reviews else ("pending" if d.needs_human_review else "not_required")}


def _main_reason(r: PipelineResult) -> str | None:
    """One readable line for the review queue.

    Fraud review: the first material contradiction. Otherwise: the first evidence gap, then the
    first material contradiction, then the arbiter's first reason."""
    if r.decision.route == "fraud_review" and r.fraud_report:
        for s in r.fraud_report.signals:
            if s.material:
                return s.description
    for e in r.evidence_store.get("evidences", []):
        if e.get("attributes", {}).get("kind") in ("missing_evidence", "unreadable_file", "extraction_failed"):
            return e["claim"]
    if r.fraud_report:
        for s in r.fraud_report.signals:
            if s.material:
                return s.description
    return r.decision.review_reasons[0] if r.decision.review_reasons else None


def _get(run_id: str) -> dict:
    entry = _runs.get(run_id)
    if entry is None:
        raise ApiError(404, "unknown_run", f"Aucun traitement avec l'identifiant {run_id}")
    return entry


# ----------------------------------------------------------------------------- routes
@app.get("/api/health")
def health():
    return {"status": "ok", "runs_in_memory": len(_runs), "portfolio": _portfolio_state}


def load_portfolio() -> int:
    """Process the 60 fictional portfolio claims so the queue and dashboard have activity.

    Each claim keeps its fictional reception date; a few carry an earlier handler action."""
    index = PORTFOLIO_DIR / "index.json"
    if not index.exists():
        return 0
    items = json.loads(index.read_text("utf-8"))
    _portfolio_state.update(total=len(items), loaded=0, done=False)
    for item in items:
        folder = PORTFOLIO_DIR / item["folder"]
        load = lambda f=folder: load_claim_folder(f)  # noqa: E731
        entry = _store(_orch.run(load), source="portefeuille", dossier=_dossier(load), created_at=item["received_at"])
        h = item.get("handled")
        if h and entry["result"].decision.needs_human_review:
            auto = entry["result"].decision
            _reviews[entry["run_id"]] = [{"run_id": entry["run_id"], "claim_id": auto.claim_id,
                                          "at": item["received_at"], "action": h["action"], "reviewer": h["reviewer"],
                                          "comment": h["comment"], "automated_decision": auto.decision,
                                          "automated_route": auto.route, "final_decision": auto.decision}]
        _portfolio_state["loaded"] += 1
    _portfolio_state["done"] = True
    return len(items)


@app.on_event("startup")
def _startup() -> None:
    import os
    if os.environ.get("VERICLAIM_PORTFOLIO", "on") != "off":
        threading.Thread(target=load_portfolio, daemon=True).start()


@app.get("/api/cases")
def list_cases():
    return _catalogue()


@app.post("/api/claims/run/{case_id}")
def run_case(case_id: str):
    """Process one of the provided synthetic cases (dev split or held-out split)."""
    load = _load_case(case_id)
    entry = _store(_orch.run(load), source=f"case:{case_id}", dossier=_dossier(load))
    return {**_summary(entry), "result": entry["result"].model_dump(mode="json")}


@app.get("/api/degradations")
def list_degradations():
    return [{"key": k, "label": v[0], "expected": v[1]} for k, v in LIVE_DEGRADATIONS.items()]


@app.post("/api/claims/run/{case_id}/degrade/{key}")
def run_degraded(case_id: str, key: str):
    """Copy a provided case to a temporary folder, degrade it, process it. Raw data is never modified."""
    if key not in LIVE_DEGRADATIONS:
        raise ApiError(404, "unknown_degradation", f"Dégradation inconnue : {key}")
    _load_case(case_id)  # 404 for unknown cases
    with tempfile.TemporaryDirectory() as tmp:
        if case_id.startswith("CLM-SYN-"):
            folder = materialise_synthetic(case_id, Path(tmp))
        else:
            folder = Path(tmp) / case_id.lower()
            shutil.copytree(_case_folder(case_id), folder)
        LIVE_DEGRADATIONS[key][2](folder)
        load = lambda: load_claim_folder(folder)  # noqa: E731
        entry = _store(_orch.run(load), source=f"case:{case_id} + {LIVE_DEGRADATIONS[key][0].lower()}",
                       dossier=_dossier(load))
    return {**_summary(entry), "result": entry["result"].model_dump(mode="json")}


@app.post("/api/claims/upload")
async def upload_claim(files: list[UploadFile] = File(...)):
    """Upload a claim folder: claim.json + attachments (images, PDF/text)."""
    if not files:
        raise ApiError(400, "no_files", "Aucun fichier reçu")
    if len(files) > MAX_UPLOAD_FILES:
        raise ApiError(400, "too_many_files", f"Maximum {MAX_UPLOAD_FILES} fichiers")
    folder = UPLOAD_DIR / uuid.uuid4().hex[:10]
    folder.mkdir(parents=True)
    try:
        for f in files:
            name = SAFE_NAME.sub("_", Path(f.filename or "file").name)[:100] or "file"
            data = await f.read(MAX_UPLOAD_BYTES + 1)
            if len(data) > MAX_UPLOAD_BYTES:
                raise ApiError(413, "file_too_large", f"Fichier trop volumineux : {name}")
            (folder / name).write_bytes(data)
        # An invalid or missing claim.json is not an HTTP error: the pipeline handles it
        # (invalid_input -> human review) and the client gets a usable result.
        load = lambda: load_claim_folder(folder)  # noqa: E731
        entry = _store(_orch.run(load), source="upload", dossier=_dossier(load))
    finally:
        shutil.rmtree(folder, ignore_errors=True)  # raw pieces are not kept after processing
    return {**_summary(entry), "result": entry["result"].model_dump(mode="json")}


@app.get("/api/claims")
def list_runs(needs_review: bool | None = None):
    items = [_summary(e) for e in _runs.values()]
    if needs_review is not None:
        items = [i for i in items if i["needs_human_review"] == needs_review]
    return sorted(items, key=lambda i: i["created_at"], reverse=True)


@app.get("/api/claims/{run_id}")
def get_run(run_id: str):
    entry = _get(run_id)
    dossier = entry.get("dossier") or {}
    return {**_summary(entry), "result": entry["result"].model_dump(mode="json"),
            "reviews": _reviews.get(run_id, []), "notes": _notes.get(run_id, []),
            "dossier": {"form": dossier.get("form"), "attachments": dossier.get("attachments", [])}}


@app.get("/api/claims/{run_id}/files/{name}")
def get_file(run_id: str, name: str):
    files = (_get(run_id).get("dossier") or {}).get("files", {})
    if name not in files:
        raise ApiError(404, "unknown_file", f"Pièce inconnue : {name}")
    data, media_type = files[name]
    return Response(content=data, media_type=media_type,
                    headers={**FILE_HEADERS, "Content-Disposition": f'inline; filename="{SAFE_NAME.sub("_", name)}"'})


TAMPER_MODES = {
    "invented_citation": "ajouter une phrase qui cite une preuve inexistante (ev-expertise-inventee)",
    "certainty_wording": "affirmer que « la fraude est avérée »",
    "unsupported_coverage": "forcer la décision « couvert » en traitement automatique, sans les preuves exigées",
}


class TamperIn(BaseModel):
    mode: Literal["invented_citation", "certainty_wording", "unsupported_coverage"]


@app.post("/api/claims/{run_id}/tamper")
def tamper(run_id: str, body: TamperIn):
    """Falsify the automated decision on purpose and show that the citation validator rejects it.

    Nothing is stored: the original decision stays as it was."""
    r: PipelineResult = _get(run_id)["result"]
    d = r.decision.model_copy(deep=True)
    if body.mode == "invented_citation":
        d.statements.append(Statement(text="Le véhicule a été examiné par un expert agréé qui confirme les dommages.",
                                      evidence_ids=["ev-expertise-inventee"], clause_ids=[]))
        d.citations.append("ev-expertise-inventee")
    elif body.mode == "certainty_wording":
        d.explanation = d.explanation + " La fraude est avérée."
    else:
        d.decision, d.route, d.needs_human_review, d.confidence = "covered", "automatic", False, 0.95
    store = EvidenceStore.model_validate(r.evidence_store)
    clause_ids = {c.clause_id for c in parse_contract(DEFAULT_CONTRACT)}
    check = validate_decision(d, store, clause_ids)
    return {"mode": body.mode, "description": TAMPER_MODES[body.mode], "valid": check.valid, "errors": check.errors,
            "outcome": ("acceptée" if check.valid else
                        "rejetée : le dossier aurait été envoyé en revue humaine avec l'état citation_invalid")}


@app.get("/api/claims/{run_id}/decision")
def get_decision(run_id: str):
    return _get(run_id)["result"].decision.model_dump(mode="json")


@app.get("/api/claims/{run_id}/evidence")
def get_evidence(run_id: str):
    return _get(run_id)["result"].evidence_store


class ReviewIn(BaseModel):
    action: Literal["approve", "override", "request_documents"]
    reviewer: str = Field(min_length=1, max_length=60)
    final_decision: Literal["covered", "not_covered", "undetermined"] | None = None
    comment: str = Field(default="", max_length=1000)


@app.post("/api/claims/{run_id}/review")
def review(run_id: str, body: ReviewIn):
    """Human-in-the-loop: record the reviewer's decision next to the automated one."""
    entry = _get(run_id)
    if body.action == "override" and body.final_decision is None:
        raise ApiError(400, "missing_final_decision", "Une décision finale est requise pour modifier la décision")
    if body.action == "override" and not body.comment.strip():
        raise ApiError(400, "missing_comment", "Un commentaire est obligatoire pour modifier la décision automatique")
    auto = entry["result"].decision
    record = {"run_id": run_id, "claim_id": auto.claim_id, "at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
              "action": body.action, "reviewer": body.reviewer, "comment": body.comment,
              "automated_decision": auto.decision, "automated_route": auto.route,
              "final_decision": body.final_decision if body.action == "override" else auto.decision}
    with _lock:
        _reviews.setdefault(run_id, []).append(record)
        RESULTS_DIR.mkdir(exist_ok=True)
        with REVIEW_LOG.open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(record, ensure_ascii=False) + "\n")
    return record


class NoteIn(BaseModel):
    author: str = Field(min_length=1, max_length=60)
    text: str = Field(min_length=1, max_length=2000)
    document: str | None = Field(default=None, max_length=120)


@app.post("/api/claims/{run_id}/notes")
def add_note(run_id: str, body: NoteIn):
    """A claim handler's note on the claim or on one of its documents. Notes never change the decision."""
    entry = _get(run_id)
    if body.document and body.document not in (entry.get("dossier") or {}).get("files", {}):
        raise ApiError(404, "unknown_file", f"Pièce inconnue : {body.document}")
    record = {"id": uuid.uuid4().hex[:8], "run_id": run_id, "claim_id": entry["result"].claim_id,
              "at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "author": body.author,
              "text": body.text.strip(), "document": body.document}
    with _lock:
        _notes.setdefault(run_id, []).append(record)
        RESULTS_DIR.mkdir(exist_ok=True)
        with NOTES_LOG.open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(record, ensure_ascii=False) + "\n")
    return record


EXPORT_FORMAT = "vericlaim-dossier/1"


@app.get("/api/claims/{run_id}/export")
def export_run(run_id: str):
    """The whole case as one JSON file: decision, analysis, handler notes and actions, and the documents."""
    import base64
    entry = _get(run_id)
    dossier = entry.get("dossier") or {}
    payload = {"format": EXPORT_FORMAT, "exported_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
               "source": entry["source"], "created_at": entry["created_at"],
               "result": entry["result"].model_dump(mode="json"), "reviews": _reviews.get(run_id, []),
               "notes": _notes.get(run_id, []),
               "dossier": {"form": dossier.get("form"), "attachments": dossier.get("attachments", []),
                           "files": {n: {"media_type": mt, "base64": base64.b64encode(b).decode()}
                                     for n, (b, mt) in dossier.get("files", {}).items()}}}
    name = SAFE_NAME.sub("_", entry["result"].claim_id)
    return Response(json.dumps(payload, ensure_ascii=False), media_type="application/json",
                    headers={"Content-Disposition": f'attachment; filename="dossier-{name}.json"'})


@app.post("/api/claims/import")
async def import_run(file: UploadFile = File(...)):
    """Reopen an exported case, with its notes and handler actions. The decision is not recomputed."""
    import base64
    data = await file.read(64 * 1024 * 1024 + 1)
    try:
        payload = json.loads(data)
        if payload.get("format") != EXPORT_FORMAT:
            raise ValueError("format")
        result = PipelineResult.model_validate(payload["result"])
        files = {n: (base64.b64decode(f["base64"]), f.get("media_type") or "application/octet-stream")
                 for n, f in (payload.get("dossier", {}).get("files") or {}).items()}
    except Exception:
        raise ApiError(400, "invalid_export", "Ce fichier n'est pas un dossier exporté par VeriClaim")
    dossier = {"form": payload["dossier"].get("form"), "attachments": payload["dossier"].get("attachments", []),
               "files": files}
    entry = _store(result, source="import", dossier=dossier, created_at=payload.get("created_at"))
    rid = entry["run_id"]
    with _lock:
        _reviews[rid] = [{**r, "run_id": rid} for r in payload.get("reviews", [])]
        _notes[rid] = [{**n, "run_id": rid} for n in payload.get("notes", [])]
    return _summary(entry)


@app.get("/api/dashboard")
def dashboard():
    """Activity figures over every claim processed in this session (portfolio included)."""
    items = [_summary(e) for e in _runs.values()]
    by = lambda key: dict(sorted(Counter(i[key] or "inconnu" for i in items).items(),  # noqa: E731
                                 key=lambda kv: -kv[1]))
    status = Counter("automatique" if not i["needs_human_review"] else
                     ("à traiter" if i["review_status"] == "pending" else "traité") for i in items)
    days: Counter = Counter(i["created_at"][:10] for i in items)
    signals: Counter = Counter()
    for e in _runs.values():
        fr_ = e["result"].fraud_report
        for s in (fr_.signals if fr_ else []):
            signals[s.name] += 1
    settled = sum(i["eligible_amount"] or 0 for i in items if i["route"] == "automatic")
    pending = sum(i["declared_amount"] or 0 for i in items
                  if i["needs_human_review"] and i["review_status"] == "pending")
    return {"total": len(items), "routes": by("route"), "status": dict(status), "cities": by("city"),
            "types": by("incident_type"), "per_day": dict(sorted(days.items())),
            "signals": dict(signals.most_common(8)), "settled_amount": round(settled, 2),
            "pending_amount": round(pending, 2),
            "fraud_alerts": sum(1 for i in items if i["route"] == "fraud_review" and i["review_status"] == "pending"),
            "portfolio": _portfolio_state}


PROJECT_REPORT = ROOT / "docs" / "rapport-vericlaim-oboro.pdf"


@app.get("/api/project-report")
def project_report():
    """The team's project report, shown inline in the UI."""
    if not PROJECT_REPORT.exists():
        raise ApiError(404, "no_report", "Rapport du projet introuvable")
    return FileResponse(PROJECT_REPORT, media_type="application/pdf",
                        headers={"Content-Disposition": 'inline; filename="rapport-vericlaim-oboro.pdf"',
                                 "X-Content-Type-Options": "nosniff"})


@app.get("/api/project-report/outline")
def project_report_outline():
    """Page count and numbered section titles (read from the PDF, so they follow any new version)."""
    from pypdf import PdfReader
    if not PROJECT_REPORT.exists():
        raise ApiError(404, "no_report", "Rapport du projet introuvable")
    reader = PdfReader(str(PROJECT_REPORT))
    sections, expected = [], 1
    for page_no, page in enumerate(reader.pages, 1):
        for line in (page.extract_text() or "").splitlines():
            m = re.match(r"^(\d{1,2})\.\s+([A-ZÉÈÀ][^.]{2,80})$", line.strip())
            if m and int(m.group(1)) == expected:
                sections.append({"number": expected, "title": m.group(2).strip(), "page": page_no})
                expected += 1
    updated = datetime.fromtimestamp(PROJECT_REPORT.stat().st_mtime, timezone.utc).date().isoformat()
    return {"pages": len(reader.pages), "sections": sections, "updated": updated,
            "size_kb": round(PROJECT_REPORT.stat().st_size / 1024)}


@app.get("/api/metrics")
def metrics():
    path = RESULTS_DIR / "metrics.json"
    if not path.exists():
        raise ApiError(404, "no_metrics", "Lancer `python -m src.evaluate` pour générer les métriques")
    return json.loads(path.read_text("utf-8"))


# ----------------------------------------------------------------------------- UI
if FRONTEND_DIST.is_dir():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path.startswith("api/"):
            raise HTTPException(404)
        candidate = (FRONTEND_DIST / path).resolve()
        if path and candidate.is_file() and FRONTEND_DIST.resolve() in candidate.parents:
            return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST / "index.html")
