"""Evaluation harness: dev split, held-out test split, perturbation split.

    python -m src.evaluate            # writes results/metrics.json + results/evaluation-report.md

Splits
  dev           data/synthetic-dataset (4 cases) - visible labels, used to design the rules
  test          data/eval-split (15 cases)       - held out, labels written before the first run
  perturbation  16 degradations of dev cases     - robustness / error handling
"""
from __future__ import annotations

import json
import statistics
import tempfile
from collections import Counter, defaultdict
from pathlib import Path

from configs.config import FRAUD_REVIEW_THRESHOLD, RESULTS_DIR, ROOT, SYNTHETIC_DIR
from src.agents.contract_reasoner import parse_contract
from src.evidence_store.validator import validate_decision
from src.models.decision import PipelineResult
from src.models.evidence import EvidenceStore
from src.orchestrator import Orchestrator
from src.perturbations import PERTURBATIONS, materialise_synthetic
from src.utils import fr

CONTRACT_IDS = {c.clause_id for c in parse_contract(SYNTHETIC_DIR / "contracts" / "auto-policy-synthetic.md")}


def _p95(xs: list[float]) -> float:
    if not xs:
        return 0.0
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(round(0.95 * (len(xs) - 1))))]


def _prf(tp, fp, fn):
    p = tp / (tp + fp) if tp + fp else None
    r = tp / (tp + fn) if tp + fn else None
    f = 2 * p * r / (p + r) if p and r else (0.0 if p is not None and r is not None else None)
    return {"precision": p, "recall": r, "f1": f}


# ----------------------------------------------------------------------------- runners
def run_dev(orch: Orchestrator) -> list[tuple[dict, PipelineResult]]:
    labels = json.loads((SYNTHETIC_DIR / "expected-results.json").read_text())
    out = []
    for lab in labels:
        lab = {**lab, "fraud_flag": {"high": True, "low": False}.get(lab["fraud_risk"])}
        out.append((lab, orch.run_synthetic(lab["claim_id"])))
    return out


def run_test(orch: Orchestrator) -> list[tuple[dict, PipelineResult]]:
    labels = json.loads((ROOT / "data" / "eval-split" / "labels.json").read_text())
    return [(lab, orch.run_folder(ROOT / lab["folder"])) for lab in labels]


def run_perturbations(orch: Orchestrator) -> list[tuple[dict, PipelineResult]]:
    out = []
    with tempfile.TemporaryDirectory(prefix="vericlaim-pert-") as tmp:
        for p in PERTURBATIONS:
            folder = materialise_synthetic(p.base, Path(tmp) / p.name)
            p.apply(folder)
            lab = {"claim_id": f"{p.base}+{p.name}", "route": p.expected_route,
                   "coverage_decision": p.expected_decision, "expected_error_state": p.expected_error_state,
                   "description": p.description, "fraud_flag": None, "required_citations": []}
            try:
                res = orch.run_folder(folder)
            except Exception as exc:  # a crash is itself a measured failure
                lab["crash"] = f"{type(exc).__name__}: {exc}"
                res = None
            out.append((lab, res))
    return out


# ----------------------------------------------------------------------------- metrics
def split_metrics(rows: list[tuple[dict, PipelineResult | None]]) -> dict:
    n = len(rows)
    crashes = [lab["claim_id"] for lab, r in rows if r is None]
    ok_rows = [(lab, r) for lab, r in rows if r is not None]
    per_case, lat, step_lat = [], [], defaultdict(list)
    agent_status = defaultdict(Counter)
    dec_ok = route_ok = joint_ok = 0
    human_pred = 0
    auto_tp = auto_fp = auto_fn = 0  # "automatic" as the positive class
    hum_tp = hum_fp = hum_fn = 0
    invalid_citation_decisions = 0
    cit_checked = cit_existing = support_ok = 0
    clause_req = clause_hit = 0
    amount_total = amount_ok = 0
    fraud_tp = fraud_fp = fraud_fn = fraud_tn = 0
    fraud_examples = {"false_positives": [], "false_negatives": []}
    scores, labelled_scores = [], []
    schema_errors = rejected = fallback = 0
    err_expected = err_hit = 0
    explained = 0

    for lab, r in ok_rows:
        d = r.decision
        store = EvidenceStore.model_validate(r.evidence_store)
        check = validate_decision(d, store, CONTRACT_IDS)
        lat.append(r.latency_ms)
        for t in r.trace:
            name = t.step.split("[")[0]
            agent_status[name][t.status] += 1
            step_lat[name].append(t.duration_ms)
            if t.step == "schema_validation" and t.errors:
                schema_errors += 1
        rejected += len(r.rejected_outputs)
        fallback += d.arbiter == "safe-fallback"
        if not check.valid:
            invalid_citation_decisions += 1
        cit_checked += check.checked
        cit_existing += check.existing
        support_ok += check.supporting
        exp_dec, exp_route = lab["coverage_decision"], lab["route"]
        dok, rok = d.decision == exp_dec, d.route == exp_route
        dec_ok += dok; route_ok += rok; joint_ok += dok and rok
        pred_h, exp_h = d.route != "automatic", exp_route != "automatic"
        human_pred += pred_h
        auto_tp += (not pred_h) and (not exp_h); auto_fp += (not pred_h) and exp_h; auto_fn += pred_h and (not exp_h)
        hum_tp += pred_h and exp_h; hum_fp += pred_h and (not exp_h); hum_fn += (not pred_h) and exp_h
        req = lab.get("required_citations", [])
        clause_req += len(req)
        clause_hit += sum(c in d.citations for c in req)
        if lab.get("eligible_amount_eur") is not None:
            amount_total += 1
            amount_ok += d.eligible_amount_eur is not None and abs(d.eligible_amount_eur - lab["eligible_amount_eur"]) < 0.01
        if lab.get("expected_error_state"):
            err_expected += 1
            err_hit += lab["expected_error_state"] in d.error_states
        if d.route == "automatic" or d.review_reasons:
            explained += 1
        scores.append(d.fraud_score)
        if lab.get("fraud_flag") is not None:
            labelled_scores.append((d.fraud_score, lab["fraud_flag"]))
            pred = d.route == "fraud_review"
            if pred and lab["fraud_flag"]:
                fraud_tp += 1
            elif pred:
                fraud_fp += 1
                fraud_examples["false_positives"].append({"claim_id": lab["claim_id"], "score": d.fraud_score,
                                                          "signals": d.fraud_signals})
            elif lab["fraud_flag"]:
                fraud_fn += 1
                fraud_examples["false_negatives"].append({"claim_id": lab["claim_id"], "score": d.fraud_score,
                                                          "signals": d.fraud_signals})
            else:
                fraud_tn += 1
        per_case.append({
            "claim_id": lab["claim_id"], "scenario": lab.get("scenario") or lab.get("description"),
            "expected": {"decision": exp_dec, "route": exp_route}, "predicted": {"decision": d.decision, "route": d.route},
            "correct": bool(dok and rok), "fraud_score": d.fraud_score, "fraud_risk": d.fraud_risk,
            "eligible_amount_eur": d.eligible_amount_eur, "citations": d.citations,
            "required_citations_present": all(c in d.citations for c in req),
            "citation_valid": check.valid, "error_states": d.error_states, "latency_ms": r.latency_ms,
            "review_reasons": d.review_reasons[:3],
        })

    m = len(ok_rows) or 1
    return {
        "n_cases": n, "crashes": crashes,
        "decision_accuracy": dec_ok / m, "route_accuracy": route_ok / m, "joint_accuracy": joint_ok / m,
        "human_review_rate": human_pred / m,
        "routing": {"automatic": _prf(auto_tp, auto_fp, auto_fn), "human_or_fraud_review": _prf(hum_tp, hum_fp, hum_fn),
                    "ambiguous_cases_sent_to_human": f"{hum_tp}/{hum_tp + hum_fn}"},
        "citations": {
            "decisions_without_valid_citation_rate": invalid_citation_decisions / m,
            "citations_existing_rate": cit_existing / cit_checked if cit_checked else None,
            "decisions_passing_support_rules_rate": support_ok / m,
            "required_clause_recall": clause_hit / clause_req if clause_req else None,
        },
        "eligible_amount_exact_match": (amount_ok / amount_total) if amount_total else None,
        "expected_error_state_detected": f"{err_hit}/{err_expected}" if err_expected else None,
        "decisions_with_explanation_rate": explained / m,
        "fraud": {
            "review_threshold": FRAUD_REVIEW_THRESHOLD,
            "confusion_matrix": {"tp": fraud_tp, "fp": fraud_fp, "fn": fraud_fn, "tn": fraud_tn},
            **_prf(fraud_tp, fraud_fp, fraud_fn),
            "score_distribution": {"min": min(scores, default=0), "median": statistics.median(scores) if scores else 0,
                                   "max": max(scores, default=0),
                                   "histogram": dict(Counter(f"{int(s * 10) / 10:.1f}" for s in scores))},
            **fraud_examples,
            # what the SCORE alone would do at each threshold (routing also uses the material-contradiction gate)
            "score_only_threshold_sweep": {
                f"{t:.2f}": _prf(sum(1 for sc, y in labelled_scores if sc >= t and y),
                                 sum(1 for sc, y in labelled_scores if sc >= t and not y),
                                 sum(1 for sc, y in labelled_scores if sc < t and y))
                for t in (0.10, 0.20, 0.30, 0.40, 0.50)},
        },
        "operations": {
            "latency_ms_mean": statistics.mean(lat) if lat else None, "latency_ms_p95": _p95(lat),
            "step_latency_ms_mean": {k: round(statistics.mean(v), 2) for k, v in step_lat.items()},
            "step_status_counts": {k: dict(v) for k, v in agent_status.items()},
            "schema_errors": schema_errors, "rejected_outputs": rejected, "safe_fallbacks": fallback,
        },
        "cases": per_case,
    }


def extraction_metrics(rows) -> dict:
    hits, totals = Counter(), Counter()
    misses = []
    for lab, r in rows:
        exp = lab.get("expected_fields") or {}
        if r is None or not exp:
            continue
        st = EvidenceStore.model_validate(r.evidence_store)
        got = {
            "doc_amount_eur": next((e.attributes["amount_eur"] for e in st.by_kind("document_amount")), None),
            "doc_date": next((e.attributes["date"] for e in st.by_kind("document_date")), None),
            "incident_type": (st.first("incident_type").attributes["incident_type"] if st.first("incident_type") else None),
            "image_region": sorted({rg for e in st.by_kind("damage_assessment") if e.attributes.get("damage_visible")
                                    for rg in e.attributes.get("regions", [])}),
        }
        for k, v in exp.items():
            totals[k] += 1
            ok = (v in got[k]) if k == "image_region" else (got[k] == v)
            hits[k] += ok
            if not ok:
                misses.append({"claim_id": lab["claim_id"], "field": k, "expected": v, "got": got[k]})
    return {"field_exact_match": {k: f"{hits[k]}/{totals[k]}" for k in totals},
            "overall": sum(hits.values()) / max(1, sum(totals.values())), "misses": misses}


# ----------------------------------------------------------------------------- report
def _fmt(x):
    return "n/a" if x is None else f"{x:.0%}" if isinstance(x, float) else str(x)


def write_report(metrics: dict, path: Path) -> None:
    L = ["# VeriClaim - evaluation report (generated by `python -m src.evaluate`)", "",
         "Mode: fully offline, deterministic, no model API. Cost per claim: 0 DH.", ""]
    for split in ("dev", "test", "perturbation"):
        s = metrics[split]
        L += [f"## Split `{split}` ({s['n_cases']} cases)", "",
              "| metric | value |", "|---|---|",
              f"| decision accuracy | {_fmt(s['decision_accuracy'])} |",
              f"| route accuracy | {_fmt(s['route_accuracy'])} |",
              f"| decision + route (joint) | {_fmt(s['joint_accuracy'])} |",
              f"| human-review rate | {_fmt(s['human_review_rate'])} |",
              f"| automatic routing precision / recall | {_fmt(s['routing']['automatic']['precision'])} / {_fmt(s['routing']['automatic']['recall'])} |",
              f"| review routing precision / recall | {_fmt(s['routing']['human_or_fraud_review']['precision'])} / {_fmt(s['routing']['human_or_fraud_review']['recall'])} |",
              f"| ambiguous cases sent to a human | {s['routing']['ambiguous_cases_sent_to_human']} |",
              f"| decisions without valid citation | {_fmt(s['citations']['decisions_without_valid_citation_rate'])} |",
              f"| citations existing in store/contract | {_fmt(s['citations']['citations_existing_rate'])} |",
              f"| decisions passing support rules | {_fmt(s['citations']['decisions_passing_support_rules_rate'])} |",
              f"| required clause recall | {_fmt(s['citations']['required_clause_recall'])} |",
              f"| eligible amount exact match | {_fmt(s['eligible_amount_exact_match'])} |",
              f"| expected error state detected | {_fmt(s['expected_error_state_detected'])} |",
              f"| fraud precision / recall / F1 | {_fmt(s['fraud']['precision'])} / {_fmt(s['fraud']['recall'])} / {_fmt(s['fraud']['f1'])} |",
              f"| fraud confusion (tp/fp/fn/tn) | {s['fraud']['confusion_matrix']} |",
              "| score-only recall @0.2 / @0.3 / @0.5 | " + " / ".join(
                  _fmt(s['fraud']['score_only_threshold_sweep'][k]['recall']) for k in ("0.20", "0.30", "0.50")) + " |",
              f"| latency mean / p95 (ms) | {s['operations']['latency_ms_mean']:.1f} / {s['operations']['latency_ms_p95']:.1f} |",
              f"| crashes | {len(s['crashes'])} |",
              f"| schema errors / rejected outputs / safe fallbacks | {s['operations']['schema_errors']} / {s['operations']['rejected_outputs']} / {s['operations']['safe_fallbacks']} |",
              "", "| case | scenario | expected | predicted | fraud | ok |", "|---|---|---|---|---|---|"]
        for c in s["cases"]:
            L.append(f"| {c['claim_id']} | {c['scenario'] or ''} | {c['expected']['decision']}/{c['expected']['route']} | "
                     f"{c['predicted']['decision']}/{c['predicted']['route']} | {c['fraud_score']:.2f} | {'yes' if c['correct'] else '**NO**'} |")
        L.append("")
    ex = metrics["extraction_test"]
    L += ["## Extraction (test split, field level)", "", f"Overall exact match: {_fmt(ex['overall'])}", ""]
    L += [f"- `{k}`: {v}" for k, v in ex["field_exact_match"].items()]
    if ex["misses"]:
        L += ["", "Misses:"] + [f"- {m['claim_id']} `{m['field']}`: expected {m['expected']}, got {m['got']}" for m in ex["misses"]]
    path.write_text("\n".join(L) + "\n", encoding="utf-8")


def write_synthetic_results(dev, out: Path) -> None:
    """Committed test results for the 4 mandatory synthetic claims: one decision, EvidenceStore,
    trace and letter per case, plus a summary table (expected vs obtained)."""
    out.mkdir(parents=True, exist_ok=True)
    L = ["# Résultats des 4 dossiers synthétiques obligatoires", "",
         "Généré par `python -m src.evaluate`. Attendu : `data/synthetic-dataset/expected-results.json`.", "",
         "| Dossier | Décision attendue | Décision obtenue | Route attendue | Route obtenue | Risque fraude attendu "
         "| Score / risque obtenu | Clauses requises | Clauses citées | Montant | OK |",
         "|---|---|---|---|---|---|---|---|---|---|---|"]
    for lab, r in dev:
        d, cid = r.decision, lab["claim_id"]
        cited = [c for c in d.citations if not c.startswith("ev-")]
        ok = (d.decision == lab["coverage_decision"] and d.route == lab["route"]
              and set(lab["required_citations"]) <= set(cited))
        L.append(f"| {cid} | {lab['coverage_decision']} | {d.decision} | {lab['route']} | {d.route} | {lab['fraud_risk']} "
                 f"| {d.fraud_score:.2f} / {d.fraud_risk} | {', '.join(lab['required_citations'])} | {', '.join(cited)} "
                 f"| {f'{fr.dh(d.eligible_amount_eur)}' if d.eligible_amount_eur is not None else '—'} | {'oui' if ok else 'NON'} |")
        (out / f"{cid}-decision.json").write_text(d.model_dump_json(indent=2), encoding="utf-8")
        (out / f"{cid}-evidence-store.json").write_text(json.dumps(r.evidence_store, indent=2, ensure_ascii=False), encoding="utf-8")
        (out / f"{cid}-trace.json").write_text(json.dumps([t.model_dump(mode="json") for t in r.trace], indent=2,
                                                          ensure_ascii=False), encoding="utf-8")
        (out / f"{cid}-letter.txt").write_text(r.letter, encoding="utf-8")
    L += ["", "Pour chaque dossier : `*-decision.json` (décision, citations, explication), `*-evidence-store.json` "
          "(conforme à `contracts/evidence-store.schema.json`), `*-trace.json` (étapes et durées), `*-letter.txt` "
          "(projet de lettre)."]
    (out / "README.md").write_text("\n".join(L) + "\n", encoding="utf-8")


def main() -> int:
    orch = Orchestrator()
    dev, test, pert = run_dev(orch), run_test(orch), run_perturbations(orch)
    metrics = {"dev": split_metrics(dev), "test": split_metrics(test), "perturbation": split_metrics(pert),
               "extraction_test": extraction_metrics(test)}
    metrics["cost"] = {"mode": "offline, no model API", "cost_eur_per_claim": 0.0}
    RESULTS_DIR.mkdir(exist_ok=True)
    (RESULTS_DIR / "metrics.json").write_text(json.dumps(metrics, indent=2, default=str), encoding="utf-8")
    write_report(metrics, RESULTS_DIR / "evaluation-report.md")
    ex = next(r for lab, r in dev if lab["claim_id"] == "CLM-SYN-001")
    (RESULTS_DIR / "example-decision.json").write_text(ex.decision.model_dump_json(indent=2), encoding="utf-8")
    (RESULTS_DIR / "example-evidence-store.json").write_text(json.dumps(ex.evidence_store, indent=2), encoding="utf-8")
    write_synthetic_results(dev, RESULTS_DIR / "synthetic-claims")
    for split in ("dev", "test", "perturbation"):
        s = metrics[split]
        print(f"{split:13s} n={s['n_cases']:2d} joint_acc={s['joint_accuracy']:.0%} "
              f"invalid_citations={s['citations']['decisions_without_valid_citation_rate']:.0%} "
              f"human_rate={s['human_review_rate']:.0%} fraud_f1={_fmt(s['fraud']['f1'])} crashes={len(s['crashes'])}")
    print(f"extraction (test): {metrics['extraction_test']['overall']:.0%}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
