"""CLI entry point.

  python -m src.main synthetic CLM-SYN-001 [--out results/runs]
  python -m src.main synthetic all
  python -m src.main folder data/sample-claim
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from configs.config import SYNTHETIC_DIR
from src.models.decision import PipelineResult
from src.orchestrator import Orchestrator
from src.utils import fr


def summarise(r: PipelineResult) -> str:
    d = r.decision
    lines = [
        f"== {r.claim_id}: decision={d.decision} route={d.route} fraud={d.fraud_score:.2f} ({d.fraud_risk}) "
        f"confidence={d.confidence:.2f} latency={r.latency_ms:.0f}ms",
        f"   citations: {', '.join(d.citations)}",
    ]
    if d.eligible_amount_eur is not None:
        lines.append(f"   eligible amount: {fr.dh(d.eligible_amount_eur)} (deductible {d.deductible_eur})")
    for reason in d.review_reasons[:4]:
        lines.append(f"   review: {reason[:140]}")
    if r.error_states:
        lines.append(f"   error states: {', '.join(r.error_states)}")
    for t in r.trace:
        if t.status != "ok":
            lines.append(f"   step {t.step}: {t.status} {'; '.join(t.errors)[:160]}")
    return "\n".join(lines)


def save(r: PipelineResult, out: Path) -> Path:
    out.mkdir(parents=True, exist_ok=True)
    path = out / f"{r.claim_id}.json"
    path.write_text(r.model_dump_json(indent=2), encoding="utf-8")
    return path


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="vericlaim")
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("synthetic", help="run a case from data/synthetic-dataset")
    s.add_argument("claim_id", help="e.g. CLM-SYN-001, or 'all'")
    f = sub.add_parser("folder", help="run a claim folder containing claim.json")
    f.add_argument("path")
    for p in (s, f):
        p.add_argument("--out", default="results/runs", help="where to write full JSON results")
        p.add_argument("--letter", action="store_true", help="print the draft letter")
    args = ap.parse_args(argv)

    orch = Orchestrator()
    if args.cmd == "synthetic":
        ids = ([c["claim_id"] for c in json.loads((SYNTHETIC_DIR / "claims.json").read_text())]
               if args.claim_id == "all" else [args.claim_id])
        results = [orch.run_synthetic(i) for i in ids]
    else:
        results = [orch.run_folder(args.path)]
    for r in results:
        print(summarise(r))
        if args.letter:
            print("\n" + r.letter + "\n")
        print(f"   -> {save(r, Path(args.out))}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
