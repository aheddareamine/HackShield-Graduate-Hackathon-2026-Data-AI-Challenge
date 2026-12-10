"""Contract reasoner: retrieval over contract clauses + deterministic condition checks.

1. Retrieval (the "R" of RAG): the contract is split into clauses and indexed with
   BM25. The query is built from the EvidenceStore (incident type, description,
   missing evidence, fraud signals). Clauses are also pulled in by explicit
   triggers so that a relevant clause is never lost to a retrieval miss.
2. Grounding: each retrieved clause is written into the EvidenceStore verbatim
   (source_type='contract'), with the clause text, so the blind arbiter can cite
   it and a reviewer can read it.
3. Condition evaluation: known clause conditions are checked against evidence and
   the result (`applies` true/false/null + per-condition detail + supporting
   evidence ids) is attached. Unknown clauses get applies=null (no guessing).
"""
from __future__ import annotations

import math
import re
from collections import Counter
from pathlib import Path

from configs.config import FRAUD_REVIEW_THRESHOLD
from src.evidence_store.store import EvidenceStoreManager
from src.models.contract import ContractClause
from src.models.decision import FraudReport
from src.models.evidence import EvidenceStore

COMPONENT = "contract_reasoner"
CLAUSE_HEADER = re.compile(r"^##\s*Clause\s+(C-\d{2})\s*[-–:]\s*(.+)$", re.M)
TOKEN = re.compile(r"[a-zà-ÿ0-9_]+")
STOP = {"the", "a", "an", "of", "is", "and", "or", "to", "in", "when", "by", "it", "be", "are", "from", "with",
        "this", "that", "for", "not", "on", "de", "la", "le", "les", "des", "du", "et"}


def parse_contract(path: Path) -> list[ContractClause]:
    text = Path(path).read_text(encoding="utf-8")
    heads = list(CLAUSE_HEADER.finditer(text))
    clauses = []
    for i, m in enumerate(heads):
        end = heads[i + 1].start() if i + 1 < len(heads) else len(text)
        body = " ".join(text[m.end():end].split())
        clauses.append(ContractClause(clause_id=m.group(1), title=m.group(2).strip(), text=body,
                                      source_ref=f"{Path(path).name}#{m.group(1)}"))
    return clauses


def _tok(s: str) -> list[str]:
    return [t for t in TOKEN.findall(s.lower().replace("`", "")) if t not in STOP]


class BM25:
    def __init__(self, docs: list[str], k1: float = 1.5, b: float = 0.75):
        self.docs = [_tok(d) for d in docs]
        self.k1, self.b = k1, b
        self.avgdl = sum(map(len, self.docs)) / max(1, len(self.docs))
        df = Counter(t for d in self.docs for t in set(d))
        n = len(self.docs)
        self.idf = {t: math.log(1 + (n - f + 0.5) / (f + 0.5)) for t, f in df.items()}

    def scores(self, query: str) -> list[float]:
        q = _tok(query)
        out = []
        for d in self.docs:
            tf, dl = Counter(d), len(d)
            out.append(sum(self.idf.get(t, 0) * tf[t] * (self.k1 + 1) /
                           (tf[t] + self.k1 * (1 - self.b + self.b * dl / self.avgdl)) for t in q if t in tf))
        return out


def build_query(store: EvidenceStore, fraud: FraudReport | None) -> str:
    parts = []
    if (t := store.first("incident_type")):
        parts.append(t.attributes["incident_type"].replace("_", " "))
        parts.append(str(t.attributes.get("required_coverage") or ""))
    if (d := store.first("description")):
        parts.append(d.attributes["text"])
    if store.by_kind("missing_evidence") or store.by_kind("unreadable_file"):
        parts.append("missing evidence requirement human review")
    if store.first("policy_deductible"):
        parts.append("deductible repair amount")
    if fraud and fraud.signals:
        parts.append("contradictions date damage description repair estimate fraud review")
    return " ".join(p for p in parts if p)


def _triggers(store: EvidenceStore, fraud: FraudReport | None) -> set[str]:
    trig = set()
    itype = (store.first("incident_type") or None)
    itype = itype.attributes["incident_type"] if itype else None
    if itype == "collision":
        trig |= {"C-01"}
    if itype == "mechanical_failure":
        trig |= {"C-02"}
    if store.by_kind("missing_evidence") or store.by_kind("unreadable_file") or store.by_kind("extraction_failed"):
        trig.add("C-03")
    if fraud and (any(s.material for s in fraud.signals) or fraud.score >= FRAUD_REVIEW_THRESHOLD):
        trig.add("C-04")
    cov = store.first("policy_coverage")
    if cov and cov.attributes.get("incident_type_covered") and store.first("policy_deductible"):
        trig.add("C-05")
    return trig


# ----------------------------------------------------------------------------- condition checks
def _ev_ids(*evs) -> list[str]:
    return [e.evidence_id for e in evs if e is not None]


def evaluate(clause_id: str, store: EvidenceStore, fraud: FraudReport | None) -> dict:
    itype_ev = store.first("incident_type")
    itype = itype_ev.attributes["incident_type"] if itype_ev else None
    cov, period = store.first("policy_coverage"), store.first("policy_period")
    desc = store.first("description")

    if clause_id == "C-01":
        conds = {
            "incident_is_collision": None if itype is None else itype == "collision",
            "policy_covers_collision": None if cov is None else "collision_damage" in cov.attributes.get("coverage", []),
            "incident_within_policy_period": None if period is None else period.attributes.get("incident_in_period"),
            "damage_consistent_with_event": "evaluated by the coherence auditor (see consistency section)",
        }
        hard = [conds["incident_is_collision"], conds["policy_covers_collision"], conds["incident_within_policy_period"]]
        applies = False if False in hard else None if None in hard else True
        return {"applies": applies, "exclusion": False, "conditions": conds,
                "supporting_evidence_ids": _ev_ids(itype_ev, cov, period, store.first("incident_date"))}
    if clause_id == "C-02":
        collision_mentioned = bool(desc and re.search(r"collision|impact|choc|crash|hit\b", desc.attributes["text"], re.I)
                                   and not re.search(r"without (a |any )?collision|sans (collision|choc)", desc.attributes["text"], re.I))
        conds = {"incident_is_mechanical_failure": None if itype is None else itype == "mechanical_failure",
                 "no_insured_collision": not collision_mentioned}
        applies = None if conds["incident_is_mechanical_failure"] is None else (
            conds["incident_is_mechanical_failure"] and conds["no_insured_collision"])
        return {"applies": applies, "exclusion": True, "conditions": conds,
                "supporting_evidence_ids": _ev_ids(itype_ev, desc, cov)}
    if clause_id == "C-03":
        gaps = store.by_kind("missing_evidence") + store.by_kind("unreadable_file") + store.by_kind("extraction_failed")
        return {"applies": bool(gaps), "exclusion": False,
                "conditions": {"evidence_gaps": [g.attributes.get("requirement") or g.attributes.get("file") for g in gaps]},
                "supporting_evidence_ids": _ev_ids(*gaps)}
    if clause_id == "C-04":
        material = [s for s in (fraud.signals if fraud else []) if s.material]
        over = bool(fraud and fraud.score >= FRAUD_REVIEW_THRESHOLD)
        return {"applies": bool(material) or over, "exclusion": False,
                "conditions": {"material_contradictions": [s.name for s in material],
                               "fraud_score_over_review_threshold": over},
                "supporting_evidence_ids": sorted({e for s in material for e in s.evidence_ids})}
    if clause_id == "C-05":
        ded = store.first("policy_deductible")
        return {"applies": ded is not None, "exclusion": False,
                "conditions": {"deductible_eur": ded.attributes["deductible_eur"] if ded else None,
                               "only_if_claim_accepted": True},
                "supporting_evidence_ids": _ev_ids(ded)}
    return {"applies": None, "exclusion": False, "conditions": {"note": "no evaluator for this clause"},
            "supporting_evidence_ids": []}


def run_contract_reasoner(store: EvidenceStore, esm: EvidenceStoreManager, clauses: list[ContractClause],
                          fraud: FraudReport | None, top_k: int = 3) -> dict:
    if not clauses:
        return {"evidence_ids": [], "errors": ["extraction_failed: contract has no parsable clauses"]}
    query = build_query(store, fraud)
    scores = BM25([f"{c.title} {c.text}" for c in clauses]).scores(query)
    ranked = sorted(zip(clauses, scores), key=lambda x: -x[1])
    by_retrieval = {c.clause_id for c, s in ranked[:top_k] if s > 0}
    triggered = _triggers(store, fraud)
    selected = [(c, s) for c, s in ranked if c.clause_id in by_retrieval | triggered]
    written = []
    for c, s in sorted(selected, key=lambda x: x[0].clause_id):
        ev_detail = evaluate(c.clause_id, store, fraud)
        how = (["bm25"] if c.clause_id in by_retrieval else []) + (["trigger"] if c.clause_id in triggered else [])
        ev = esm.add(COMPONENT, evidence_id=f"ev-contract-{c.clause_id.lower()}", source_type="contract",
                     source_ref=c.source_ref, claim=f"Clause {c.clause_id} ({c.title}): {c.text}",
                     confidence=1.0,
                     attributes={"kind": "contract_clause", "clause_id": c.clause_id, "title": c.title,
                                 "text": c.text, "retrieval_score": round(s, 3), "retrieved_by": how, **ev_detail})
        if ev:
            written.append(ev.evidence_id)
    return {"evidence_ids": written, "query": query, "retrieved": sorted(by_retrieval),
            "triggered": sorted(triggered), "ranking": [(c.clause_id, round(s, 3)) for c, s in ranked]}
