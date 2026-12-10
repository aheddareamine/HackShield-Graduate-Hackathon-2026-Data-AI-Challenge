"""Citation validator: deterministic gate between the arbiter and the output.

A decision is rejected (never silently fixed) when:
  * it cites an evidence_id that is not in the EvidenceStore (invented citation);
  * it cites a clause that does not exist in the contract data, or that was not
    retrieved into the EvidenceStore;
  * a statement has no evidence citation;
  * the citations do not support the conclusion (decision-specific rules);
  * numbers or scores disagree with the cited evidence;
  * the wording presents fraud as a certainty.
"""
from __future__ import annotations

import re

from configs.config import AUTO_DECISION_MIN_CONFIDENCE, FRAUD_REVIEW_THRESHOLD
from src.models.decision import Decision
from src.models.evidence import EvidenceStore

CLAUSE_ID_RE = re.compile(r"^C-\d{2}$")
CERTAIN_FRAUD_RE = re.compile(
    r"(fraud (is )?(proven|confirmed|certain)|is fraudulent|committed fraud|"
    r"fraude (est |a [ée]t[ée] |serait )?(av[ée]r[ée]e|prouv[ée]e|certaine|confirm[ée]e|[ée]tablie)|"
    r"(est|sont) frauduleu|a fraud[ée]|a commis une fraude)",
    re.IGNORECASE,
)


class CitationValidationResult:
    def __init__(self, errors: list[str], checked: int, existing: int, supporting: int):
        self.errors = errors
        self.checked = checked          # number of citations checked
        self.existing = existing        # citations that exist (store or contract)
        self.supporting = supporting    # support rules satisfied

    @property
    def valid(self) -> bool:
        return not self.errors

    def as_dict(self) -> dict:
        return {"valid": self.valid, "errors": self.errors, "citations_checked": self.checked,
                "citations_existing": self.existing, "support_rules_passed": self.supporting}


def validate_decision(
    decision: Decision, store: EvidenceStore, contract_clause_ids: set[str]
) -> CitationValidationResult:
    errors: list[str] = []
    store_ids = store.ids()
    retrieved_clauses = {e.attributes.get("clause_id") for e in store.by_kind("contract_clause")}

    # 1. Existence of every citation ------------------------------------------------
    existing = 0
    for c in decision.citations:
        if c.startswith("ev-"):
            if c in store_ids:
                existing += 1
            else:
                errors.append(f"citation '{c}' does not exist in the EvidenceStore")
        elif CLAUSE_ID_RE.match(c):
            if c not in contract_clause_ids:
                errors.append(f"clause '{c}' does not exist in the contract data")
            elif c not in retrieved_clauses:
                errors.append(f"clause '{c}' was not retrieved into the EvidenceStore")
            else:
                existing += 1
        else:
            errors.append(f"citation '{c}' is neither an evidence_id nor a clause id")

    if not decision.evidence_citations():
        errors.append("decision cites no evidence_id")

    # 2. Every statement is grounded ------------------------------------------------
    cited = set(decision.citations)
    for i, st in enumerate(decision.statements):
        if not st.evidence_ids:
            errors.append(f"statement #{i} has no evidence citation: '{st.text[:60]}'")
        for ref in [*st.evidence_ids, *st.clause_ids]:
            if ref not in cited:
                errors.append(f"statement #{i} cites '{ref}' which is missing from decision.citations")
            if ref.startswith("ev-") and ref not in store_ids:
                errors.append(f"statement #{i} cites unknown evidence '{ref}'")
    if not decision.statements:
        errors.append("decision has no statements")

    # 3. Support rules: do the citations justify the conclusion? ------------------
    support_errors = _support_rules(decision, store)
    errors.extend(support_errors)
    supporting = 0 if support_errors else 1

    # 4. No certainty about fraud -----------------------------------------------------
    texts = [decision.explanation, *(s.text for s in decision.statements)]
    if any(CERTAIN_FRAUD_RE.search(t or "") for t in texts):
        errors.append("decision presents fraud as a certainty (forbidden, see C-04)")

    return CitationValidationResult(errors, len(decision.citations), existing, supporting)


def _support_rules(d: Decision, store: EvidenceStore) -> list[str]:
    errs: list[str] = []
    clauses = set(d.clause_citations())

    # The arbiter cannot invent its own fraud score.
    if abs(d.fraud_score - store.fraud.score) > 1e-6:
        errs.append(f"fraud_score {d.fraud_score} differs from EvidenceStore score {store.fraud.score}")

    if d.route == "automatic":
        if d.needs_human_review:
            errs.append("automatic route but needs_human_review=true")
        if d.confidence < AUTO_DECISION_MIN_CONFIDENCE:
            errs.append(f"automatic route with confidence {d.confidence:.2f} < {AUTO_DECISION_MIN_CONFIDENCE}")
        if store.fraud.score >= FRAUD_REVIEW_THRESHOLD:
            errs.append("automatic route while fraud score is above the review threshold")
        if d.decision == "undetermined":
            errs.append("automatic route requires a covered/not_covered decision")
    else:
        if not d.needs_human_review:
            errs.append(f"route '{d.route}' requires needs_human_review=true")
        if not d.review_reasons:
            errs.append("human/fraud review without review_reasons")

    if d.decision == "covered":
        for required in ("C-01", "C-05"):
            if required not in clauses:
                errs.append(f"covered decision must cite {required}")
        c01 = store.clause("C-01")
        if c01 is not None and c01.attributes.get("applies") is False:
            errs.append("covered decision cites C-01 but C-01 conditions are not met")
        amount_ev = [store.get(e) for e in d.evidence_citations()]
        amounts = [e for e in amount_ev if e is not None and e.kind == "document_amount"]
        deductibles = [e for e in amount_ev if e is not None and e.kind == "policy_deductible"]
        if not amounts:
            errs.append("covered decision must cite the repair-estimate amount evidence")
        if not deductibles:
            errs.append("covered decision must cite the policy deductible evidence")
        if amounts and deductibles and d.eligible_amount_eur is not None:
            expected = max(0.0, float(amounts[0].attributes["amount_eur"]) - float(deductibles[0].attributes["deductible_eur"]))
            if abs(expected - d.eligible_amount_eur) > 0.01:
                errs.append(f"eligible amount {d.eligible_amount_eur} != estimate - deductible ({expected})")

    if d.decision == "not_covered":
        exclusions = [
            c for c in clauses
            if (ev := store.clause(c)) is not None and ev.attributes.get("exclusion") and ev.attributes.get("applies") is True
        ]
        if not exclusions:
            errs.append("not_covered decision must cite an exclusion clause whose conditions apply")

    if d.route == "fraud_review" and "C-04" not in clauses:
        errs.append("fraud_review must cite C-04")
    if d.route == "human_review" and not clauses:
        errs.append("human_review must cite at least one contract clause")
    return errs
