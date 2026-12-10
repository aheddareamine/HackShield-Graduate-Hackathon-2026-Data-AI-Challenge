"""Blind arbiter.

BLINDNESS CONTRACT
  * The only input is an `EvidenceStore` object (a validated snapshot).
  * No file paths, no ClaimBundle, no raw documents are reachable from here.
  * This module imports nothing that touches the filesystem; the test
    `tests/test_arbiter_blindness.py` deletes the raw files and blocks `open()`
    while the arbiter runs to prove it.

The arbiter is a deterministic decision table; its output is still checked by
the citation validator like any other output.

Decision table (first matching row wins):
  0. claim form unusable                      -> undetermined / human_review (invalid_input)
  1. exclusion clause applies, low fraud      -> not_covered / automatic
  2. evidence gap (C-03)                      -> undetermined / human_review
  3. fraud score >= threshold or material
     contradiction (C-04)                     -> undetermined / fraud_review
  4. coverage conditions not established      -> undetermined / human_review
  5. ambiguity or confidence < 0.70           -> undetermined / human_review
  6. otherwise                                -> covered / automatic, deductible applied (C-01, C-05)
"""
from __future__ import annotations

import json

from configs.config import AUTO_DECISION_MIN_CONFIDENCE, FRAUD_REVIEW_THRESHOLD
from src.models.decision import Decision, Statement
from src.models.evidence import Evidence, EvidenceStore

DISCLAIMER = ("The fraud score is a risk indicator used to route the file to a human; "
              "it is not proof of fraud (C-04).")


class _Builder:
    def __init__(self, store: EvidenceStore):
        self.store = store
        self.statements: list[Statement] = []
        self.reasons: list[str] = []

    def say(self, text: str, evs: list[Evidence | None], clauses: list[str] = ()) -> None:
        ids = [e.evidence_id for e in evs if e is not None]
        self.statements.append(Statement(text=text, evidence_ids=ids, clause_ids=list(clauses)))

    def citations(self) -> list[str]:
        out: list[str] = []
        for s in self.statements:
            for c in [*s.evidence_ids, *s.clause_ids]:
                if c not in out:
                    out.append(c)
        return out


def _risk(store: EvidenceStore) -> str:
    gaps = store.by_kind("missing_evidence") + store.by_kind("unreadable_file") + store.by_kind("extraction_failed")
    s = store.fraud.score
    material = any(sig.startswith("[material]") for sig in store.fraud.signals)
    if gaps and s < FRAUD_REVIEW_THRESHOLD and not material:
        return "unknown"
    band = "low" if s < 0.30 else "medium" if s < FRAUD_REVIEW_THRESHOLD else "high"
    # a material contradiction is never reported as "low" risk, whatever the score
    return "medium" if material and band == "low" else band


class RulesArbiter:
    name = "rules-v1"

    def decide(self, store: EvidenceStore) -> Decision:
        if not isinstance(store, EvidenceStore):
            raise TypeError("the arbiter only accepts an EvidenceStore")
        b = _Builder(store)
        clause = store.clause
        score = store.fraud.score
        itype = store.first("incident_type")
        cov, period, ded = store.first("policy_coverage"), store.first("policy_period"), store.first("policy_deductible")
        inc_date, desc = store.first("incident_date"), store.first("description")
        gaps = store.by_kind("missing_evidence") + store.by_kind("unreadable_file") + store.by_kind("extraction_failed")
        error_states: list[str] = []
        for g in gaps:  # each gap carries its own error state (low_quality, invalid_input, extraction_failed)
            if g.attributes.get("error_state") and g.attributes["error_state"] not in error_states:
                error_states.append(g.attributes["error_state"])
        if any(i.attributes.get("severity") == "invalid_input" for i in store.by_kind("intake_issue")) \
                and "invalid_input" not in error_states:
            error_states.append("invalid_input")

        def finish(decision, route, confidence, explanation, eligible=None):
            human = route != "automatic"
            states = list(dict.fromkeys(error_states + (["needs_human_review"] if human else [])))
            if human:
                b.say(f"Fraud risk score {score:.2f} ({_risk(store)}). {DISCLAIMER}",
                      [itype or desc or inc_date or (gaps[0] if gaps else None)] or [])
            return Decision(
                claim_id=store.claim_id, decision=decision, route=route, needs_human_review=human,
                fraud_score=score, fraud_risk=_risk(store), fraud_signals=list(store.fraud.signals),
                eligible_amount_eur=eligible, deductible_eur=ded.attributes["deductible_eur"] if ded else None,
                citations=b.citations(), statements=b.statements, confidence=round(confidence, 3),
                review_reasons=b.reasons, error_states=states, explanation=explanation, arbiter=self.name,
                disclaimer=DISCLAIMER if score > 0 or human else None)

        # 0. unusable claim form ------------------------------------------------------
        blocking = [g for g in gaps if g.attributes.get("blocking")]
        if blocking:
            c03 = clause("C-03")
            b.say("The claim form could not be read; no assessment is possible.", blocking,
                  ["C-03"] if c03 else [])
            b.reasons.append("claim form unusable")
            return finish("undetermined", "human_review", 0.0,
                          "Claim form missing or invalid: routed to a human for completion.")

        # 1. exclusion ------------------------------------------------------------------
        exclusions = [e for e in store.by_kind("contract_clause")
                      if e.attributes.get("exclusion") and e.attributes.get("applies") is True]
        if exclusions and score < FRAUD_REVIEW_THRESHOLD:
            ex = exclusions[0]
            cid = ex.attributes["clause_id"]
            support = [store.get(i) for i in ex.attributes.get("supporting_evidence_ids", [])]
            b.say(f"The declared incident is of type '{itype.attributes['incident_type'] if itype else '?'}'.",
                  [itype, desc])
            b.say(f"Clause {cid} ({ex.attributes['title']}) excludes this loss: {ex.attributes['text']}",
                  [ex, *support], [cid])
            if cov is not None:
                b.say(f"Policy coverage: {', '.join(cov.attributes['coverage']) or 'none'}.", [cov])
            conf = min([e.confidence for e in [itype, ex] if e is not None] + [1.0])
            if conf >= AUTO_DECISION_MIN_CONFIDENCE:
                return finish("not_covered", "automatic", conf * (1 - score),
                              f"Not covered: clause {cid} excludes {itype.attributes['incident_type'].replace('_', ' ') if itype else 'this loss'}.")
            b.reasons.append(f"exclusion {cid} applies but supporting evidence confidence is low ({conf:.2f})")
            return finish("undetermined", "human_review", conf, f"Exclusion {cid} likely applies; confirmation needed.")

        # 2. evidence gaps ---------------------------------------------------------------
        c03, c04, c01 = clause("C-03"), clause("C-04"), clause("C-01")
        if gaps:
            for g in gaps:
                b.reasons.append(g.claim)
            b.say("The file is incomplete: " + "; ".join(g.claim for g in gaps),
                  gaps, ["C-03"] if c03 else [])
            if c03:
                b.say(f"Clause C-03: {c03.attributes['text']}", [c03, *gaps], ["C-03"])
            if c04 and c04.attributes.get("applies"):
                b.reasons.append("fraud signals also present")
                b.say("Material contradictions were also detected and must be reviewed (C-04).",
                      [c04, *[store.get(i) for i in c04.attributes.get("supporting_evidence_ids", [])]], ["C-04"])
            if not c03 and c01:  # always ground the review in a clause
                b.say("Coverage under C-01 cannot be confirmed without the missing evidence.", [c01, *gaps], ["C-01"])
            return finish("undetermined", "human_review", 0.5,
                          "Human review required: evidence is missing or unusable. No conclusion is drawn "
                          "from the missing items (C-03).")

        # 3. fraud review ------------------------------------------------------------------
        if score >= FRAUD_REVIEW_THRESHOLD or (c04 and c04.attributes.get("applies")) or store.consistency.status == "inconsistent":
            support = [store.get(i) for i in (c04.attributes.get("supporting_evidence_ids", []) if c04 else [])]
            b.reasons.append(f"fraud score {score:.2f} / consistency '{store.consistency.status}'")
            for s in store.fraud.signals:
                if s.startswith("[material]"):
                    b.reasons.append(s)
            if c04:
                b.say("Material contradictions were found between the declaration, the photos and/or the "
                      "repair estimate; a fraud review is required before any decision.",
                      [c04, *support], ["C-04"])
            if c01:
                b.say("Coverage under C-01 requires damage consistent with the declared event, which is "
                      "not established.", [c01, desc, *support[:2]], ["C-01"])
            return finish("undetermined", "fraud_review", 0.5,
                          "Routed to fraud review: contradictions detected. This is not an accusation; "
                          "a fraud signal is not proof of fraud (C-04).")

        # 4. coverage --------------------------------------------------------------------
        if c01 is None or c01.attributes.get("applies") is not True:
            retrieved = store.by_kind("contract_clause")
            why = ("no retrieved clause establishes coverage for this incident type" if c01 is None
                   else f"C-01 conditions not met: {json.dumps(c01.attributes.get('conditions'))}")
            b.reasons.append(why)
            cites = [c01] if c01 else retrieved
            if c01 is None and retrieved:
                why += f" (retrieved: {', '.join(e.attributes['clause_id'] for e in retrieved)}; none covers "\
                       f"'{itype.attributes['incident_type'] if itype else 'unknown'}')"
            b.say(f"Coverage cannot be established automatically: {why}.",
                  [*cites, itype, cov, period], [e.attributes["clause_id"] for e in cites])
            return finish("undetermined", "human_review", 0.4, f"Human review: {why}.")

        # 5. ambiguity / confidence -------------------------------------------------------
        amount = next((a for a in store.by_kind("document_amount") if a.attributes.get("doc_type") == "repair_estimate"), None)
        images = [e for e in store.by_kind("damage_assessment") if e.attributes.get("assessed")]
        key = [e for e in [inc_date, itype, cov, period, amount, ded, *images] if e is not None]
        conf = min(e.confidence for e in key) * (1 - score)
        if store.consistency.status != "consistent" or conf < AUTO_DECISION_MIN_CONFIDENCE or amount is None or ded is None:
            b.reasons.append(f"consistency '{store.consistency.status}', confidence {conf:.2f}")
            b.reasons.extend(i for i in store.consistency.issues if i.startswith("[minor]"))
            b.say("The file is ambiguous; a human must confirm the coverage conditions of C-01.",
                  [c01, *key[:3]], ["C-01"])
            return finish("undetermined", "human_review", conf, "Human review: ambiguous or low-confidence evidence.")

        # 6. covered --------------------------------------------------------------------
        eligible = round(max(0.0, float(amount.attributes["amount_eur"]) - float(ded.attributes["deductible_eur"])), 2)
        b.say(f"The incident ({itype.attributes['incident_type']}, {inc_date.attributes['incident_date']}) "
              f"falls within the policy period and the collision cover is active.", [inc_date, itype, period, cov, c01], ["C-01"])
        if images:
            b.say("The photos show damage consistent with the declaration: "
                  + "; ".join(i.claim for i in images if i.attributes.get("damage_visible")), [*images, desc], ["C-01"])
        b.say(f"Eligible amount = repair estimate {amount.attributes['amount_eur']:.2f} EUR - deductible "
              f"{ded.attributes['deductible_eur']:.2f} EUR = {eligible:.2f} EUR.", [amount, ded, clause("C-05")], ["C-05"])
        return finish("covered", "automatic", conf,
                      f"Covered collision (C-01). Eligible amount {eligible:.2f} EUR after the "
                      f"{ded.attributes['deductible_eur']:.0f} EUR deductible (C-05).", eligible)
