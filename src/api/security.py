"""HTTP security layer of the VeriClaim API, and the live self-checks shown on the security page.

Everything here is plain Python with no extra dependency:

* security headers on every response (CSP, nosniff, framing, referrer, permissions);
* a same-origin guard: a browser on another site cannot make the API act (CSRF);
* a request-size cap and a per-client rate limit on the endpoints that write or compute;
* `self_checks()`: each protection is exercised for real against the running code, so the
  security page shows what was tested a moment ago, not a list of promises.

`VERICLAIM_RATE_LIMIT=off` turns the rate limit off (the test suite does; one test turns it back on).
"""
from __future__ import annotations

import ast
import os
import tempfile
import threading
import time
import uuid
from collections import deque
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import Request
from fastapi.responses import JSONResponse

# ----------------------------------------------------------------------------- headers
# The UI is a static bundle served by this app: scripts only from here, no inline script, no eval.
# style-src keeps 'unsafe-inline' because the toast library injects a <style> element.
PAGE_CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-src 'self'; "
            "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'")
# Attachments come from claimants: shown inside <img>/<iframe>, they must never run anything.
FILE_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:"  # no 'sandbox': Chrome then refuses to show PDFs
SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
}

UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
MAX_REQUEST_BYTES = 70 * 1024 * 1024  # the largest legitimate body is an exported case (64 MB)

# (bucket, requests, seconds): heavy endpoints run the whole pipeline or take files
RATE_RULES = {"heavy": (30, 60), "write": (120, 60)}
HEAVY_PREFIXES = ("/api/claims/upload", "/api/claims/import", "/api/claims/run/")


def _error(status: int, code: str, message: str, headers: dict | None = None) -> JSONResponse:
    return JSONResponse(status_code=status, content={"error": {"code": code, "message": message}},
                        headers={**SECURITY_HEADERS, **(headers or {})})


class RateLimiter:
    """Sliding window per client and bucket. In memory: enough for one local server."""

    def __init__(self, rules: dict[str, tuple[int, int]]):
        self.rules = rules
        self.enabled = os.environ.get("VERICLAIM_RATE_LIMIT", "on") != "off"
        self._hits: dict[tuple[str, str], deque] = {}
        self._lock = threading.Lock()

    def hit(self, client: str, bucket: str) -> int | None:
        """Record one request. Returns None if allowed, else the seconds to wait."""
        if not self.enabled:
            return None
        limit, window = self.rules[bucket]
        now = time.monotonic()
        with self._lock:
            q = self._hits.setdefault((client, bucket), deque())
            while q and now - q[0] > window:
                q.popleft()
            if len(q) >= limit:
                return max(1, int(window - (now - q[0])) + 1)
            q.append(now)
        return None

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


limiter = RateLimiter(RATE_RULES)


def same_origin(request: Request) -> bool:
    """False when a browser sends a write request from another site.

    Browsers always send Origin (and Sec-Fetch-Site) on cross-site POSTs; tools such as curl
    send neither, and they are not a CSRF vector."""
    if request.headers.get("sec-fetch-site") == "cross-site":
        return False
    origin = request.headers.get("origin")
    if not origin or origin == "null":
        return origin is None
    return urlsplit(origin).netloc.lower() == (request.headers.get("host") or "").lower()


async def security_middleware(request: Request, call_next):
    path, method = request.url.path, request.method
    if path.startswith("/api/") and method in UNSAFE_METHODS:
        if not same_origin(request):
            return _error(403, "cross_origin_refused",
                          "Requête refusée : elle vient d'un autre site que VeriClaim")
        length = request.headers.get("content-length")
        if length and length.isdigit() and int(length) > MAX_REQUEST_BYTES:
            return _error(413, "request_too_large", "Requête trop volumineuse")
        bucket = "heavy" if path.startswith(HEAVY_PREFIXES) else "write"
        client = request.client.host if request.client else "unknown"
        wait = limiter.hit(client, bucket)
        if wait is not None:
            return _error(429, "rate_limited", f"Trop de requêtes : réessayer dans {wait} s",
                          {"Retry-After": str(wait)})
    response = await call_next(request)
    for k, v in SECURITY_HEADERS.items():
        response.headers.setdefault(k, v)
    if "content-security-policy" not in response.headers:
        response.headers["Content-Security-Policy"] = PAGE_CSP
    if path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "no-store")
    return response


def incident_id() -> str:
    return uuid.uuid4().hex[:8]


# ----------------------------------------------------------------------------- live self-checks
ROOT = Path(__file__).resolve().parents[2]


def _check_citation_validator() -> tuple[bool, str]:
    from configs.config import DEFAULT_CONTRACT
    from src.agents.contract_reasoner import parse_contract
    from src.evidence_store.validator import validate_decision
    from src.models.decision import Statement
    from src.models.evidence import EvidenceStore
    from src.orchestrator import Orchestrator

    r = Orchestrator().run_synthetic("CLM-SYN-001")
    d = r.decision.model_copy(deep=True)
    d.statements.append(Statement(text="Un expert confirme les dommages.", evidence_ids=["ev-inventee"], clause_ids=[]))
    d.citations.append("ev-inventee")
    check = validate_decision(d, EvidenceStore.model_validate(r.evidence_store),
                              {c.clause_id for c in parse_contract(DEFAULT_CONTRACT)})
    return (not check.valid, "une décision citant la preuve inventée « ev-inventee » a été "
            + ("rejetée" if not check.valid else "ACCEPTÉE"))


def _check_arbiter_blind() -> tuple[bool, str]:
    tree = ast.parse((ROOT / "src" / "agents" / "arbiter.py").read_text("utf-8"))
    imported = {a.name.split(".")[0] for n in ast.walk(tree) if isinstance(n, ast.Import) for a in n.names}
    imported |= {(n.module or "").split(".")[0] for n in ast.walk(tree) if isinstance(n, ast.ImportFrom)}
    calls_open = any(isinstance(n, ast.Call) and getattr(n.func, "id", None) == "open" for n in ast.walk(tree))
    bad = sorted(imported & {"os", "pathlib", "shutil", "io", "glob", "socket", "urllib", "requests", "httpx"})
    ok = not bad and not calls_open
    return ok, ("le module de décision n'importe ni fichier ni réseau et n'appelle jamais open()" if ok
                else f"le module de décision importe {bad or 'open()'}")


def _check_path_escape() -> tuple[bool, str]:
    from src.agents.validator import _safe_join
    with tempfile.TemporaryDirectory() as tmp:
        errors: list[str] = []
        _safe_join(Path(tmp), "../../etc/passwd", errors)
        _safe_join(Path(tmp), "/etc/passwd", errors)
    ok = len(errors) == 2
    return ok, "« ../../etc/passwd » et « /etc/passwd » ont été " + ("refusés" if ok else "acceptés")


def _check_disguised_file() -> tuple[bool, str]:
    from src.agents.validator import classify_attachment
    from src.models.claim import Attachment
    with tempfile.TemporaryDirectory() as tmp:
        p = Path(tmp) / "photo.jpg"
        p.write_bytes(b"%PDF-1.4 fake")
        att = classify_attachment(Attachment(path=p))
    ok = bool(att.classification_note)
    return ok, ("un PDF renommé « photo.jpg » est repéré par son contenu, pas par son nom" if ok
                else "un fichier déguisé n'a pas été repéré")


def _check_svg_entities() -> tuple[bool, str]:
    from src.agents.image_agent import ImageUnreadable, analyse_svg
    with tempfile.TemporaryDirectory() as tmp:
        p = Path(tmp) / "x.svg"
        p.write_bytes(b'<?xml version="1.0"?><!DOCTYPE s [<!ENTITY x SYSTEM "file:///etc/passwd">]>'
                      b'<svg xmlns="http://www.w3.org/2000/svg">&x;</svg>')
        try:
            analyse_svg(p)
            return False, "un SVG piégé (entité externe) a été lu"
        except ImageUnreadable:
            return True, "un SVG piégé qui tente de lire /etc/passwd a été refusé"


def _check_filenames() -> tuple[bool, str]:
    from src.api.main import safe_filename
    out = safe_filename("../../app/<script>.html")
    ok = not any(c in out for c in "/\\<>") and not out.startswith(".")
    return ok, f"« ../../app/<script>.html » devient « {out} »"


NETWORK_MODULES = {"requests", "httpx", "aiohttp", "socket", "openai", "anthropic", "mistralai", "langfuse",
                   "supabase", "urllib3"}


def _check_offline() -> tuple[bool, str]:
    """No module of the pipeline imports a network client: no claim data can leave the machine."""
    found = set()
    for f in (ROOT / "src").rglob("*.py"):
        if f.parent.name == "api":
            continue  # the web server itself, which only answers local requests
        tree = ast.parse(f.read_text("utf-8"))
        for n in ast.walk(tree):
            names = [a.name for a in n.names] if isinstance(n, ast.Import) else \
                [n.module or ""] if isinstance(n, ast.ImportFrom) else []
            for name in names:
                if name.split(".")[0] in NETWORK_MODULES or name.startswith("urllib.request"):
                    found.add(f"{f.relative_to(ROOT)}: {name}")
    return not found, ("aucun module d'analyse n'importe de client réseau ni d'API d'IA : les pièces restent sur "
                       "la machine" if not found else "client réseau trouvé : " + ", ".join(sorted(found)))


def _check_uploads_deleted() -> tuple[bool, str]:
    from src.api.main import UPLOAD_DIR
    left = [p for p in UPLOAD_DIR.iterdir()] if UPLOAD_DIR.exists() else []
    return not left, ("aucun fichier déposé ne reste sur le disque après l'analyse" if not left
                      else f"{len(left)} dossier(s) déposé(s) encore sur le disque")


CHECKS = [
    ("citation_validator", "Aucune décision sans preuve", _check_citation_validator),
    ("blind_arbiter", "La décision ne lit que les preuves extraites", _check_arbiter_blind),
    ("path_escape", "Pas d'accès en dehors du dossier", _check_path_escape),
    ("disguised_file", "Fichiers déguisés repérés", _check_disguised_file),
    ("svg_entities", "SVG piégés refusés", _check_svg_entities),
    ("filenames", "Noms de fichiers nettoyés", _check_filenames),
    ("offline", "Hors ligne, aucune donnée ne sort", _check_offline),
    ("uploads_deleted", "Pièces déposées effacées après analyse", _check_uploads_deleted),
]


def self_checks() -> list[dict]:
    out = []
    for key, title, fn in CHECKS:
        started = time.perf_counter()
        try:
            ok, detail = fn()
        except Exception as exc:  # a broken check is reported, never hidden
            ok, detail = False, f"le test n'a pas pu s'exécuter ({type(exc).__name__})"
        out.append({"id": key, "title": title, "passed": ok, "detail": detail,
                    "ms": round((time.perf_counter() - started) * 1000, 1)})
    return out
