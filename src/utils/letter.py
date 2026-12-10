"""Draft response letter (template-based, deterministic, French).

The letter only restates the validated decision; it never adds facts. Internal
fraud wording never appears in a letter to the policyholder.
"""
from __future__ import annotations

from src.models.decision import Decision
from src.models.evidence import EvidenceStore
from src.utils import fr


def _clause_lines(store: EvidenceStore, decision: Decision) -> list[str]:
    lines = []
    for cid in decision.clause_citations():
        ev = store.clause(cid)
        if ev:
            lines.append(f"  - Clause {cid} ({ev.attributes['title']}) : {ev.attributes['text']}")
    return lines


def generate_letter(decision: Decision, store: EvidenceStore) -> str:
    head = [
        "PROJET DE LETTRE - généré automatiquement, à relire avant envoi",
        f"Objet : votre déclaration de sinistre {decision.claim_id}",
        "",
        "Madame, Monsieur,",
        "",
    ]
    if decision.decision == "covered" and decision.route == "automatic":
        body = [
            "Nous avons bien reçu votre déclaration et les pièces jointes. Après analyse, votre sinistre est "
            "pris en charge au titre de la garantie dommages collision.",
            f"Le montant indemnisable s'élève à {fr.dh(decision.eligible_amount_eur)}, apres deduction de la "
            f"franchise contractuelle de {fr.dh(decision.deductible_eur)}.",
        ]
    elif decision.decision == "not_covered" and decision.route == "automatic":
        body = [
            "Nous avons bien reçu votre déclaration. Après analyse, nous sommes au regret de vous informer que "
            "ce sinistre n'entre pas dans le champ des garanties de votre contrat, en application de la clause "
            "rappelée ci-dessous.",
        ]
    elif decision.route == "fraud_review":
        # neutral wording: no accusation towards the policyholder
        body = [
            "Nous avons bien reçu votre déclaration. Certaines informations du dossier nécessitent une "
            "vérification complémentaire par un gestionnaire avant qu'une décision puisse être prise.",
            "Un gestionnaire pourra vous contacter afin d'obtenir des précisions. Cette étape est habituelle "
            "et ne préjuge pas de la décision finale.",
        ]
    else:
        missing = [e.claim for e in store.evidences
                   if e.kind in ("missing_evidence", "unreadable_file", "extraction_failed")]
        body = ["Nous avons bien reçu votre déclaration. Votre dossier a été transmis à un gestionnaire pour "
                "examen."]
        if missing:
            body.append("Afin de poursuivre l'instruction, merci de nous transmettre ou de nous renvoyer :")
            body += [f"  - {m}" for m in missing]
    clauses = _clause_lines(store, decision)
    if clauses and decision.route != "fraud_review":
        body += ["", "Références contractuelles :", *clauses]
    tail = [
        "",
        f"Références du dossier (preuves) : {', '.join(decision.evidence_citations())}",
        "",
        "Nous restons a votre disposition pour toute question.",
        "Veuillez agréer, Madame, Monsieur, nos salutations distinguées.",
        "Le service sinistres",
    ]
    return "\n".join(head + body + tail)
