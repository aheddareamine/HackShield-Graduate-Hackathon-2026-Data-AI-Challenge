"""Coherence auditor: cross-checks all findings and sets `consistency`.

Issue levels:
  [material]  contradiction between modalities that requires fraud review (C-04)
  [minor]     ambiguity / gap / low confidence that requires human review
  [info]      noted, does not change the status
status = inconsistent if any material, ambiguous if any minor, else consistent.
"""
from __future__ import annotations

from configs.config import AUTO_DECISION_MIN_CONFIDENCE
from src.models.decision import FraudReport
from src.models.evidence import EvidenceStore
from src.utils import fr

KEY_KINDS = ("incident_date", "incident_type", "damage_assessment", "document_amount", "policy_coverage", "policy_period")


def audit(store: EvidenceStore, fraud: FraudReport) -> tuple[str, list[str]]:
    issues: list[str] = []
    for s in fraud.signals:
        level = "material" if s.material else ("info" if s.name == "unrelated_attachment" or s.weight < 0.1 else "minor")
        issues.append(f"[{level}] {s.name}: {s.description} [{', '.join(s.evidence_ids)}]")

    for g in store.by_kind("missing_evidence"):
        issues.append(f"[minor] pièce manquante : {g.claim} [{g.evidence_id}]")
    for u in store.by_kind("unreadable_file"):
        issues.append(f"[minor] fichier inutilisable : {u.claim} [{u.evidence_id}]")
    for x in store.by_kind("extraction_failed"):
        issues.append(f"[minor] extraction en échec : {x.claim} [{x.evidence_id}]")
    for i in store.by_kind("intake_issue"):
        if i.attributes.get("severity") == "invalid_input":
            issues.append(f"[minor] réception : {i.attributes['message']} [{i.evidence_id}]")

    period = store.first("policy_period")
    if period and period.attributes.get("incident_in_period") is False:
        issues.append(f"[minor] la date du sinistre est hors de la période de validité du contrat [{period.evidence_id}]")
    elif period and period.attributes.get("incident_in_period") is None:
        issues.append(f"[minor] la période de validité du contrat n'a pas pu être vérifiée [{period.evidence_id}]")

    itype = store.first("incident_type")
    if itype and itype.attributes.get("inferred"):
        issues.append(f"[info] le type de sinistre a été déduit de la description [{itype.evidence_id}]")

    for e in store.evidences:
        if e.kind in KEY_KINDS and e.confidence < AUTO_DECISION_MIN_CONFIDENCE and e.kind != "damage_assessment":
            issues.append(f"[minor] preuve clé peu fiable ({e.confidence:.2f}) : {e.claim} [{e.evidence_id}]")
        if e.kind == "damage_assessment" and e.attributes.get("assessed") and e.confidence < AUTO_DECISION_MIN_CONFIDENCE:
            issues.append(f"[minor] analyse d'image peu fiable ({e.confidence:.2f}) [{e.evidence_id}]")

    for s in store.by_kind("scanned_document"):
        issues.append(f"[info] {s.claim} [{s.evidence_id}]")

    # requested reimbursement vs estimate - deductible (the system computes the right amount itself)
    req, ded = store.first("requested_reimbursement"), store.first("policy_deductible")
    est = next((a for a in store.by_kind("document_amount") if a.attributes.get("doc_type") == "repair_estimate"), None)
    if req and ded and est:
        expected = float(est.attributes["amount_eur"]) - float(ded.attributes["deductible_eur"])
        if abs(float(req.attributes["amount_eur"]) - expected) > 1:
            issues.append(f"[info] le remboursement demandé ({fr.dh(req.attributes['amount_eur'])}) ne correspond pas au devis "
                          f"moins la franchise ({fr.dh(expected)}) ; seul ce dernier montant peut être retenu "
                          f"[{req.evidence_id}, {est.evidence_id}, {ded.evidence_id}]")

    amounts = store.by_kind("document_amount")
    if any(len(set(a.attributes.get("candidates", []))) > 1 for a in amounts):
        issues.append("[info] plusieurs montants trouvés dans un document ; le dernier total a été retenu")

    if any(i.startswith("[material]") for i in issues):
        status = "inconsistent"
    elif any(i.startswith("[minor]") for i in issues):
        status = "ambiguous"
    else:
        status = "consistent"
    return status, issues
