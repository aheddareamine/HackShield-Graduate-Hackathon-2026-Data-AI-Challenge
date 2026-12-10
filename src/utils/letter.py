"""Draft response letter (template-based, deterministic, French).

The letter only restates the validated decision; it never adds facts. Internal
fraud wording never appears in a letter to the policyholder.
"""
from __future__ import annotations

from src.models.decision import Decision
from src.models.evidence import EvidenceStore


def _clause_lines(store: EvidenceStore, decision: Decision) -> list[str]:
    lines = []
    for cid in decision.clause_citations():
        ev = store.clause(cid)
        if ev:
            lines.append(f"  - Clause {cid} ({ev.attributes['title']}) : {ev.attributes['text']}")
    return lines


def generate_letter(decision: Decision, store: EvidenceStore) -> str:
    head = [
        "PROJET DE LETTRE - genere automatiquement, a relire avant envoi",
        f"Objet : votre declaration de sinistre {decision.claim_id}",
        "",
        "Madame, Monsieur,",
        "",
    ]
    if decision.decision == "covered" and decision.route == "automatic":
        body = [
            "Nous avons bien recu votre declaration et les pieces jointes. Apres analyse, votre sinistre est "
            "pris en charge au titre de la garantie dommages collision.",
            f"Le montant indemnisable s'eleve a {decision.eligible_amount_eur:.2f} EUR, apres deduction de la "
            f"franchise contractuelle de {decision.deductible_eur:.2f} EUR.",
        ]
    elif decision.decision == "not_covered" and decision.route == "automatic":
        body = [
            "Nous avons bien recu votre declaration. Apres analyse, nous sommes au regret de vous informer que "
            "ce sinistre n'entre pas dans le champ des garanties de votre contrat, pour la raison suivante :",
        ]
    elif decision.route == "fraud_review":
        # neutral wording: no accusation towards the policyholder
        body = [
            "Nous avons bien recu votre declaration. Certaines informations du dossier necessitent une "
            "verification complementaire par un gestionnaire avant qu'une decision puisse etre prise.",
            "Un gestionnaire pourra vous contacter afin d'obtenir des precisions. Cette etape est habituelle "
            "et ne prejuge pas de la decision finale.",
        ]
    else:
        missing = [r for r in decision.review_reasons if "missing" in r.lower() or "unusable" in r.lower()
                   or "absent" in r.lower()]
        body = ["Nous avons bien recu votre declaration. Votre dossier a ete transmis a un gestionnaire pour "
                "examen."]
        if missing:
            body.append("Afin de poursuivre l'instruction, merci de nous transmettre ou de nous renvoyer :")
            body += [f"  - {m}" for m in missing]
    clauses = _clause_lines(store, decision)
    if clauses and decision.route != "fraud_review":
        body += ["", "References contractuelles :", *clauses]
    tail = [
        "",
        f"References du dossier (preuves) : {', '.join(decision.evidence_citations())}",
        "",
        "Nous restons a votre disposition pour toute question.",
        "Veuillez agreer, Madame, Monsieur, nos salutations distinguees.",
        "Le service sinistres",
    ]
    return "\n".join(head + body + tail)
