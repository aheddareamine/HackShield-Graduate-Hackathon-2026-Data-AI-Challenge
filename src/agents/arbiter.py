"""Blind arbiter.

What the arbiter can see:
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

from configs.config import AUTO_DECISION_MIN_CONFIDENCE, FRAUD_REVIEW_THRESHOLD
from src.models.decision import Decision, Statement
from src.models.evidence import Evidence, EvidenceStore
from src.utils import fr

DISCLAIMER = ("Le score de fraude est un indicateur de risque qui oriente le dossier vers un humain ; "
              "il ne constitue pas une preuve de fraude (C-04).")
RISK_FR = {"low": "faible", "medium": "moyen", "high": "élevé", "unknown": "inconnu"}
CONDITION_FR = {
    "incident_is_collision": "le sinistre est une collision",
    "policy_covers_collision": "le contrat couvre les dommages collision",
    "incident_within_policy_period": "le sinistre est dans la période de validité du contrat",
}


def _unmet(conditions: dict) -> str:
    parts = []
    for k, label in CONDITION_FR.items():
        v = conditions.get(k)
        if v is False:
            parts.append(f"non : {label}")
        elif v is None:
            parts.append(f"non vérifiable : {label}")
    return " ; ".join(parts) or "conditions non établies"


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
                b.say(f"Score de risque de fraude {score:.2f} ({RISK_FR[_risk(store)]}). {DISCLAIMER}",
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
            b.say("La déclaration n'a pas pu être lue ; aucune analyse n'est possible.", blocking,
                  ["C-03"] if c03 else [])
            b.reasons.append("déclaration inexploitable")
            return finish("undetermined", "human_review", 0.0,
                          "Déclaration absente ou invalide : dossier transmis à un gestionnaire pour complément.")

        # 1. exclusion ------------------------------------------------------------------
        exclusions = [e for e in store.by_kind("contract_clause")
                      if e.attributes.get("exclusion") and e.attributes.get("applies") is True]
        if exclusions and score < FRAUD_REVIEW_THRESHOLD:
            ex = exclusions[0]
            cid = ex.attributes["clause_id"]
            support = [store.get(i) for i in ex.attributes.get("supporting_evidence_ids", [])]
            b.say(f"Le sinistre déclaré est de type « {fr.incident(itype.attributes['incident_type']) if itype else '?'} ».",
                  [itype, desc])
            b.say(f"La clause {cid} ({ex.attributes['title']}) exclut ce sinistre : {ex.attributes['text']}",
                  [ex, *support], [cid])
            if cov is not None:
                b.say(f"Garanties du contrat : {fr.coverage(cov.attributes['coverage'])}.", [cov])
            conf = min([e.confidence for e in [itype, ex] if e is not None] + [1.0])
            if conf >= AUTO_DECISION_MIN_CONFIDENCE:
                return finish("not_covered", "automatic", conf * (1 - score),
                              f"Non couvert : la clause {cid} exclut {'la ' + fr.incident(itype.attributes['incident_type']) if itype else 'ce sinistre'}.")
            b.reasons.append(f"l'exclusion {cid} s'applique mais la confiance dans les preuves est faible ({conf:.2f})")
            return finish("undetermined", "human_review", conf, f"L'exclusion {cid} s'applique probablement ; confirmation nécessaire.")

        # 2. evidence gaps ---------------------------------------------------------------
        c03, c04, c01 = clause("C-03"), clause("C-04"), clause("C-01")
        material = bool(c04 and c04.attributes.get("applies"))
        # a material contradiction outranks a gap: the claim goes to fraud review (C-04) and the
        # gaps are listed after the contradictions
        deferred_gaps = gaps if material else []
        if gaps and not material:
            for g in gaps:
                b.reasons.append(g.claim)
            b.say("Le dossier est incomplet : " + " ; ".join(g.claim for g in gaps),
                  gaps, ["C-03"] if c03 else [])
            if c03:
                b.say(f"Clause C-03 : {c03.attributes['text']}", [c03, *gaps], ["C-03"])
            if not c03 and c01:  # always ground the review in a clause
                b.say("La garantie C-01 ne peut pas être confirmée sans les pièces manquantes.", [c01, *gaps], ["C-01"])
            return finish("undetermined", "human_review", 0.5,
                          "Revue humaine requise : des pièces sont manquantes ou inutilisables. Aucune conclusion "
                          "n'est tirée de l'absence de ces pièces (C-03).")

        # 3. fraud review ------------------------------------------------------------------
        if score >= FRAUD_REVIEW_THRESHOLD or (c04 and c04.attributes.get("applies")) or store.consistency.status == "inconsistent":
            support = [store.get(i) for i in (c04.attributes.get("supporting_evidence_ids", []) if c04 else [])]
            b.reasons.append(f"score de fraude {score:.2f} / cohérence « {store.consistency.status} »")
            for s in store.fraud.signals:
                if s.startswith("[material]"):
                    b.reasons.append(s)
            if c04:
                b.say("Des contradictions importantes ont été relevées entre la déclaration, les photos et/ou le "
                      "devis ; une revue fraude est nécessaire avant toute décision.",
                      [c04, *support], ["C-04"])
            if c01:
                b.say("La garantie C-01 exige des dommages cohérents avec l'événement déclaré, ce qui "
                      "n'est pas établi.", [c01, desc, *support[:2]], ["C-01"])
            if deferred_gaps:
                b.reasons.extend(g.claim for g in deferred_gaps)
                b.say("Le dossier est également incomplet : " + " ; ".join(g.claim for g in deferred_gaps),
                      deferred_gaps, ["C-03"] if c03 else [])
            return finish("undetermined", "fraud_review", 0.5,
                          "Orienté vers une revue fraude : contradictions détectées. Ce n'est pas une accusation ; "
                          "un signal de fraude n'est pas une preuve de fraude (C-04).")

        # 4. coverage --------------------------------------------------------------------
        if c01 is None or c01.attributes.get("applies") is not True:
            retrieved = store.by_kind("contract_clause")
            why = ("aucune clause retrouvée n'établit la garantie pour ce type de sinistre" if c01 is None
                   else f"conditions de C-01 non remplies ({_unmet(c01.attributes.get('conditions', {}))})")
            b.reasons.append(why)
            cites = [c01] if c01 else retrieved
            if c01 is None and retrieved:
                why += f" (clauses retrouvées : {', '.join(e.attributes['clause_id'] for e in retrieved)} ; aucune ne couvre "\
                       f"« {fr.incident(itype.attributes['incident_type']) if itype else 'inconnu'} »)"
            b.say(f"La garantie ne peut pas être établie automatiquement : {why}.",
                  [*cites, itype, cov, period], [e.attributes["clause_id"] for e in cites])
            return finish("undetermined", "human_review", 0.4, f"Revue humaine : {why}.")

        # 5. ambiguity / confidence -------------------------------------------------------
        amount = next((a for a in store.by_kind("document_amount") if a.attributes.get("doc_type") == "repair_estimate"), None)
        images = [e for e in store.by_kind("damage_assessment") if e.attributes.get("assessed")]
        key = [e for e in [inc_date, itype, cov, period, amount, ded, *images] if e is not None]
        conf = min(e.confidence for e in key) * (1 - score)
        if store.consistency.status != "consistent" or conf < AUTO_DECISION_MIN_CONFIDENCE or amount is None or ded is None:
            b.reasons.append(f"cohérence « {store.consistency.status} », confiance {conf:.2f}")
            b.reasons.extend(i for i in store.consistency.issues if i.startswith("[minor]"))
            b.say("Le dossier est ambigu ; un gestionnaire doit confirmer les conditions de garantie de C-01.",
                  [c01, *key[:3]], ["C-01"])
            return finish("undetermined", "human_review", conf, "Revue humaine : preuves ambiguës ou peu fiables.")

        # 6. covered --------------------------------------------------------------------
        eligible = round(max(0.0, float(amount.attributes["amount_eur"]) - float(ded.attributes["deductible_eur"])), 2)
        b.say(f"Le sinistre ({fr.incident(itype.attributes['incident_type'])}, {inc_date.attributes['incident_date']}) "
              f"survient pendant la période de validité du contrat et la garantie collision est active.",
              [inc_date, itype, period, cov, c01], ["C-01"])
        if images:
            b.say("Les photos montrent des dommages cohérents avec la déclaration : "
                  + "; ".join(i.claim for i in images if i.attributes.get("damage_visible")), [*images, desc], ["C-01"])
        b.say(f"Montant indemnisable = devis {amount.attributes['amount_eur']:.2f} EUR - franchise "
              f"{ded.attributes['deductible_eur']:.2f} EUR = {eligible:.2f} EUR.", [amount, ded, clause("C-05")], ["C-05"])
        return finish("covered", "automatic", conf,
                      f"Collision couverte (C-01). Montant indemnisable de {eligible:.2f} EUR après déduction de la "
                      f"franchise de {ded.attributes['deductible_eur']:.0f} EUR (C-05).", eligible)
