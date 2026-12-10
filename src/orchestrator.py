"""Deterministic orchestrator.

Plain Python decides the control flow: which steps run, in which order, with
which retries and which error states. No LLM is ever asked "what to do next".

  intake -> validate/classify -> [form+policy | image | pdf | transcript] (parallel)
         -> completeness (C-03) -> fraud aggregator -> contract reasoner (RAG)
         -> coherence auditor -> schema check -> BLIND ARBITER (EvidenceStore only)
         -> citation validator (reject / retry / safe fallback) -> letter
"""
from __future__ import annotations

import time
import traceback
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Callable

from configs.config import DEFAULT_CONTRACT
from src.agents import validator as intake
from src.agents.arbiter import DISCLAIMER, RulesArbiter
from src.agents.coherence_auditor import audit
from src.agents.completeness import run_completeness_check
from src.agents.contract_reasoner import parse_contract, run_contract_reasoner
from src.agents.form_agent import run_form_agent, run_policy_agent
from src.agents.fraud_aggregator import compute_fraud, signal_strings
from src.agents.image_agent import run_image_agent
from src.agents.pdf_agent import run_pdf_agent
from src.agents.transcript_agent import run_transcript_agent
from src.evidence_store.store import EvidenceStoreManager
from src.evidence_store.validator import validate_decision
from src.models.claim import ClaimBundle
from src.models.decision import Decision, PipelineResult, RejectedOutput, Statement, StepTrace
from src.models.evidence import EvidenceStore
from src.utils.letter import generate_letter


class Orchestrator:
    def __init__(self, arbiter=None):
        self.arbiter = arbiter if arbiter is not None else RulesArbiter()

    # ------------------------------------------------------------------ entry points
    def run_folder(self, folder: str | Path) -> PipelineResult:
        return self.run(lambda: intake.load_claim_folder(folder))

    def run_synthetic(self, claim_id: str, dataset_dir: str | Path | None = None) -> PipelineResult:
        args = (claim_id,) if dataset_dir is None else (claim_id, dataset_dir)
        return self.run(lambda: intake.load_synthetic_case(*args))

    def build_store(self, load: Callable[[], ClaimBundle]) -> tuple[EvidenceStoreManager, list[StepTrace], set[str], dict]:
        """Everything up to (and excluding) the arbiter. Exposed for the blindness test."""
        trace: list[StepTrace] = []
        ctx: dict = {}

        def step(name: str, fn: Callable, *a, **kw):
            t0 = time.perf_counter()
            try:
                out = fn(*a, **kw) or {}
                errs = out.get("errors", []) if isinstance(out, dict) else []
                status = "degraded" if errs else "ok"
                trace.append(StepTrace(step=name, status=status, duration_ms=_ms(t0), errors=errs,
                                       data={k: v for k, v in out.items() if k != "errors"} if isinstance(out, dict) else {}))
                return out
            except Exception as exc:  # an agent crash must never crash the pipeline
                trace.append(StepTrace(step=name, status="failed", duration_ms=_ms(t0),
                                       errors=[f"{type(exc).__name__}: {exc}"],
                                       data={"traceback": traceback.format_exc(limit=3)}))
                return None

        # 1. intake
        t0 = time.perf_counter()
        try:
            bundle = load()
        except Exception as exc:
            bundle = ClaimBundle(claim_id="UNKNOWN", intake_errors=[f"invalid_input: intake crashed: {exc}"])
        bundle = intake.validate_and_classify(bundle)
        ctx["bundle"] = bundle
        trace.append(StepTrace(step="intake_validation", status="degraded" if bundle.intake_errors else "ok",
                               duration_ms=_ms(t0), errors=bundle.intake_errors,
                               data={"attachments": [{"file": a.name, "kind": a.kind, "note": a.classification_note}
                                                     for a in bundle.attachments]}))
        esm = EvidenceStoreManager(bundle.claim_id)

        # 2. specialists (or blocking-intake path)
        if intake.is_blocking(bundle):
            esm.add("orchestrator", evidence_id="ev-intake-claim-form-invalid", source_type="form",
                    source_ref="claim.json", confidence=1.0,
                    claim="La déclaration est absente ou invalide : " + "; ".join(bundle.intake_errors),
                    attributes={"kind": "missing_evidence", "requirement": "claim_form", "blocking": True,
                                "error_state": "invalid_input"})
            trace.append(StepTrace(step="specialists", status="skipped", duration_ms=0.0,
                                   detail="claim form unusable: specialists not run"))
        else:
            images = [a for a in bundle.attachments if a.kind == "image"]
            docs = [a for a in bundle.attachments if a.kind == "document"]
            transcripts = [a for a in bundle.attachments if a.kind == "transcript"]
            year = bundle.form.incident_date.year if bundle.form and bundle.form.incident_date else None
            jobs = {
                "form_agent": (run_form_agent, (bundle, esm)),
                "policy_agent": (run_policy_agent, (bundle, esm)),
                "image_agent": (run_image_agent, (images, esm)),
                "pdf_agent": (run_pdf_agent, (docs, esm)),
            }
            if transcripts:
                jobs["transcript_agent"] = (run_transcript_agent, (transcripts, esm, year))
            with ThreadPoolExecutor(max_workers=len(jobs)) as pool:
                futures = {name: pool.submit(step, name, fn, *args) for name, (fn, args) in jobs.items()}
                for name, fut in futures.items():
                    if fut.result() is None:  # agent crashed -> observable evidence of the failure
                        esm.add("orchestrator", evidence_id=f"ev-agent-{name.replace('_', '-')}-failed",
                                source_type="form", source_ref=name, confidence=1.0,
                                claim=f"L'agent « {name} » a échoué ; sa modalité n'a pas été analysée.",
                                attributes={"kind": "extraction_failed", "agent": name,
                                            "error_state": "extraction_failed"})
            # stable order regardless of thread scheduling (reproducible output)
            esm.store.evidences.sort(key=lambda e: e.evidence_id)
            step("completeness_check", run_completeness_check, bundle, esm.snapshot(), esm)

        # 3. fraud
        fraud = compute_fraud(esm.snapshot())
        esm.set_fraud(fraud.score, signal_strings(fraud))
        ctx["fraud"] = fraud
        trace.append(StepTrace(step="fraud_aggregator", status="ok", duration_ms=0.0,
                               data={"score": fraud.score, "risk": fraud.risk, "signals": [s.name for s in fraud.signals]}))

        # 4. contract reasoning (RAG)
        contract_path = bundle.contract_path or DEFAULT_CONTRACT
        clauses = []
        try:
            clauses = parse_contract(contract_path)
        except OSError as exc:
            trace.append(StepTrace(step="contract_load", status="failed", duration_ms=0.0, errors=[str(exc)]))
        step("contract_reasoner", run_contract_reasoner, esm.snapshot(), esm, clauses, fraud)

        # 5. coherence audit
        t0 = time.perf_counter()
        status, issues = audit(esm.snapshot(), fraud)
        esm.set_consistency(status, issues)
        trace.append(StepTrace(step="coherence_auditor", status="ok", duration_ms=_ms(t0),
                               data={"status": status, "issues": len(issues)}))

        # 6. schema validation of the store against contracts/evidence-store.schema.json
        schema_errors = esm.validate_against_schema()
        trace.append(StepTrace(step="schema_validation", status="failed" if schema_errors else "ok",
                               duration_ms=0.0, errors=schema_errors))
        return esm, trace, {c.clause_id for c in clauses}, ctx

    def run(self, load: Callable[[], ClaimBundle]) -> PipelineResult:
        t_start = time.perf_counter()
        esm, trace, clause_ids, ctx = self.build_store(load)
        store = esm.snapshot()
        rejected = list(esm.rejected)
        decision = self.arbitrate(store, clause_ids, trace, rejected)
        letter = generate_letter(decision, store)
        states = list(dict.fromkeys(decision.error_states))
        return PipelineResult(
            claim_id=store.claim_id, decision=decision, evidence_store=esm.to_json_dict(),
            fraud_report=ctx.get("fraud"), letter=letter, trace=trace, rejected_outputs=rejected,
            error_states=states, latency_ms=_ms(t_start))

    # ------------------------------------------------------------------ arbiter gate
    def arbitrate(self, store: EvidenceStore, clause_ids: set[str], trace: list[StepTrace],
                  rejected: list[RejectedOutput]) -> Decision:
        """Run the arbiter once and validate. The arbiter is deterministic, so a retry
        would return the same output: an invalid decision goes straight to the safe fallback."""
        t0 = time.perf_counter()
        try:
            decision = self.arbiter.decide(store.model_copy(deep=True))
        except Exception as exc:
            trace.append(StepTrace(step="arbiter", status="failed", duration_ms=_ms(t0),
                                   errors=[f"{type(exc).__name__}: {exc}"]))
            rejected.append(RejectedOutput(component="arbiter", reasons=[f"crash: {exc}"]))
            return self._safe_fallback(store, clause_ids, trace)
        check = validate_decision(decision, store, clause_ids)
        trace.append(StepTrace(step="arbiter", status="ok" if check.valid else "failed",
                               duration_ms=_ms(t0), errors=check.errors,
                               data={"arbiter": decision.arbiter, "validation": check.as_dict()}))
        if check.valid:
            return decision
        rejected.append(RejectedOutput(component=f"arbiter:{decision.arbiter}", reasons=check.errors,
                                       payload=decision.model_dump(mode="json")))
        return self._safe_fallback(store, clause_ids, trace)

    def _safe_fallback(self, store: EvidenceStore, clause_ids: set[str], trace: list[StepTrace]) -> Decision:
        """Rejected output -> conservative, fully grounded human-review decision."""
        clauses = [c for c in ("C-03", "C-04", "C-01") if store.clause(c)] or \
                  [e.attributes["clause_id"] for e in store.by_kind("contract_clause")][:1]
        anchor = [e.evidence_id for e in store.evidences if e.kind in ("incident_type", "description", "missing_evidence")][:2] \
            or [store.evidences[0].evidence_id] if store.evidences else []
        clause_evs = [store.clause(c).evidence_id for c in clauses]
        st = [Statement(text="La décision automatique a été rejetée par le validateur de citations ; le dossier "
                             "est transmis à un gestionnaire avec l'ensemble des preuves.",
                        evidence_ids=anchor + clause_evs, clause_ids=clauses)]
        cites = list(dict.fromkeys(anchor + clause_evs + clauses))
        d = Decision(claim_id=store.claim_id, decision="undetermined", route="human_review", needs_human_review=True,
                     fraud_score=store.fraud.score, fraud_risk="unknown", fraud_signals=list(store.fraud.signals),
                     citations=cites, statements=st, confidence=0.0,
                     review_reasons=["décision automatique rejetée (citation_invalid)"],
                     error_states=["citation_invalid", "needs_human_review"],
                     explanation="Décision automatique rejetée par le validateur ; revue humaine requise.",
                     arbiter="safe-fallback", disclaimer=DISCLAIMER)
        check = validate_decision(d, store, clause_ids)
        trace.append(StepTrace(step="arbiter_fallback", status="ok" if check.valid else "degraded", duration_ms=0.0,
                               errors=check.errors, data={"validation": check.as_dict()}))
        return d


def _ms(t0: float) -> float:
    return round((time.perf_counter() - t0) * 1000, 2)
