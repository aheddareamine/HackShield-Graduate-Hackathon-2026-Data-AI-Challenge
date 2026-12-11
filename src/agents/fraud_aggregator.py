"""Fraud aggregator: explainable, rule-based risk score.

Each signal = (name, weight, confidence, evidence_ids, material?).
  * weight      prior strength of the signal (hand-set, listed in docs/architecture.md)
  * confidence  confidence of the evidence the signal is computed from
Score = noisy-OR of contributions: 1 - prod(1 - weight_i * confidence_i).
This keeps every point of the score attributable to a named signal and to
evidence ids, and a single weak signal can never push a claim over the review
threshold on its own.

A high score routes to a human fraud review. It is never presented as proof.
"""
from __future__ import annotations

from datetime import date

from configs.config import AUTO_DECISION_MIN_CONFIDENCE
from configs.config import (
    AMOUNT_MISMATCH_RATIO, EARLY_CLAIM_DAYS, FRAUD_RISK_BANDS, FRAUD_REVIEW_THRESHOLD, LATE_DECLARATION_DAYS,
)
from src.models.decision import FraudReport, FraudSignal
from src.utils import fr
from src.models.evidence import EvidenceStore
from src.utils.vocab import RELEVANT_REGIONS, SEVERITY_ORDER


def _relevant_docs(store: EvidenceStore, itype: str | None) -> tuple[set[str], list[str]]:
    """Return (files relevant to the declared incident, evidence ids of unrelated documents)."""
    relevant, unrelated = set(), []
    wanted = RELEVANT_REGIONS.get(itype or "", set())
    for d in store.by_kind("document_type"):
        regions = set(d.attributes.get("regions") or [])
        if not wanted or not regions or regions & wanted:
            relevant.add(d.attributes["file"])
        else:
            unrelated.append(d.evidence_id)
    return relevant, unrelated


def _norm_plate(p: str | None) -> str | None:
    return "".join(ch for ch in p.upper() if ch.isalnum()) if p else None


def compute_fraud(store: EvidenceStore) -> FraudReport:
    sig: list[FraudSignal] = []
    itype_ev = store.first("incident_type")
    itype = itype_ev.attributes["incident_type"] if itype_ev else None
    inc_ev = store.first("incident_date")
    inc_date = date.fromisoformat(inc_ev.attributes["incident_date"]) if inc_ev else None
    est_ev = store.first("estimated_amount")
    desc = store.first("description")
    relevant_files, unrelated = _relevant_docs(store, itype)

    for uid in unrelated:
        d = store.get(uid)
        sig.append(FraudSignal(
            name="unrelated_attachment",
            description=f"le document « {d.attributes['file']} » concerne {fr.regions(d.attributes['regions'])}, "
                        f"ce qui ne correspond pas à un sinistre « {fr.incident(itype)} » ; il est exclu des contrôles de montant et de date",
            weight=0.05, confidence=d.confidence, evidence_ids=[uid] + ([itype_ev.evidence_id] if itype_ev else [])))

    amounts = [e for e in store.by_kind("document_amount")
               if e.attributes.get("doc_type") == "repair_estimate" and e.attributes["file"] in relevant_files]
    # 1. declared amount vs repair estimate
    if est_ev and amounts:
        a_doc = amounts[0]
        declared, doc_amt = float(est_ev.attributes["amount_eur"]), float(a_doc.attributes["amount_eur"])
        if declared > 0 and doc_amt > 0:
            ratio = max(declared, doc_amt) / min(declared, doc_amt)
            if ratio >= AMOUNT_MISMATCH_RATIO:
                sig.append(FraudSignal(
                    name="amount_mismatch",
                    description=f"montant déclaré {fr.dh(declared)} contre {fr.dh(doc_amt)} au devis (x{ratio:.1f})",
                    weight=0.35 if ratio >= 2 else 0.25, confidence=a_doc.confidence,
                    evidence_ids=[est_ev.evidence_id, a_doc.evidence_id], material=True))

    # 2. supporting document dated before the incident
    if inc_date:
        for d in store.by_kind("document_date"):
            if d.attributes["file"] not in relevant_files:
                continue
            ddate = date.fromisoformat(d.attributes["date"])
            if ddate < inc_date:
                sig.append(FraudSignal(
                    name="document_predates_incident",
                    description=f"{fr.DOC_TYPE.get(d.attributes['doc_type'], 'document')} daté du {ddate}, soit "
                                f"{(inc_date - ddate).days} jour(s) avant le sinistre déclaré ({inc_date})",
                    weight=0.30, confidence=d.confidence, evidence_ids=[inc_ev.evidence_id, d.evidence_id],
                    material=True))

    # 3. declared severity vs photos
    images = [e for e in store.by_kind("damage_assessment") if e.attributes.get("assessed")]
    declared_sev = desc.attributes.get("declared_severity") if desc else None
    if declared_sev and declared_sev != "none" and images:
        worst = max(images, key=lambda e: SEVERITY_ORDER.get(e.attributes["severity"], 0))
        gap = SEVERITY_ORDER[declared_sev] - SEVERITY_ORDER.get(worst.attributes["severity"], 0)
        if gap >= 1:
            sig.append(FraudSignal(
                name="severity_mismatch",
                description=f"la description évoque un dommage {fr.SEVERITY[declared_sev]} mais la photo la plus endommagée "
                            f"montre un dommage {fr.SEVERITY.get(worst.attributes['severity'], '?')}",
                weight=0.20 if gap >= 2 else 0.08, confidence=worst.confidence,
                evidence_ids=[desc.evidence_id, worst.evidence_id],
                # A photo result the system itself does not trust (below the 0.70 automatic threshold,
                # e.g. a model that saw no damage) cannot by itself send a claim to fraud review. It still
                # counts in the score, and the low confidence sends the claim to a human anyway.
                material=gap >= 2 and worst.confidence >= AUTO_DECISION_MIN_CONFIDENCE))

    # 4. declared damage area vs photos / estimate
    area = store.first("declared_area")
    decl_evs = [e for e in (desc, area) if e is not None and e.attributes.get("regions")]
    declared_regions = {r for e in decl_evs for r in e.attributes["regions"]} - {"mechanical"}
    decl_ids = [e.evidence_id for e in decl_evs]
    damaged = {r for e in images if e.attributes.get("damage_visible") for r in e.attributes.get("regions", [])}
    damaged_evs = [e for e in images if e.attributes.get("damage_visible")]
    if declared_regions and damaged and not (declared_regions & damaged):
        sig.append(FraudSignal(
            name="damage_location_contradiction",
            description=f"dommage déclaré à l'{fr.regions(declared_regions)} mais les photos montrent un dommage à : {fr.regions(damaged)}",
            weight=0.25, confidence=min(e.confidence for e in damaged_evs),
            evidence_ids=decl_ids + [e.evidence_id for e in damaged_evs], material=True))
    elif declared_regions and not (declared_regions & damaged):
        clean = [e for e in images if e.attributes.get("damage_visible") is False
                 and set(e.attributes.get("regions", [])) & declared_regions]
        if clean:
            sig.append(FraudSignal(
                name="declared_area_undamaged_in_photo",
                description=f"la ou les photos de la zone déclarée ({fr.regions(declared_regions)}) ne montrent aucun dommage notable",
                weight=0.20, confidence=min(e.confidence for e in clean),
                evidence_ids=decl_ids + [e.evidence_id for e in clean]))

    doc_zones = [z for z in store.by_kind("document_zone") if z.attributes["file"] in relevant_files and z.attributes.get("regions")]
    for z in doc_zones:
        zr = set(z.attributes["regions"]) - {"mechanical"}
        if zr and damaged and not (zr & damaged):
            sig.append(FraudSignal(
                name="estimate_photo_location_mismatch",
                description=f"le devis porte sur : {fr.regions(zr)}, mais les photos montrent un dommage à : {fr.regions(damaged)}",
                weight=0.20, confidence=min([z.confidence] + [e.confidence for e in damaged_evs]),
                evidence_ids=[z.evidence_id] + [e.evidence_id for e in damaged_evs], material=True))

    # 4b. estimate zone vs declared zone (no photo needed)
    for z in doc_zones:
        zr = set(z.attributes["regions"]) - {"mechanical"}
        if zr and declared_regions and not (zr & declared_regions):
            sig.append(FraudSignal(
                name="estimate_declaration_location_mismatch",
                description=f"le devis répare : {fr.regions(zr)}, alors que le dommage déclaré concerne : {fr.regions(declared_regions)}",
                weight=0.25, confidence=z.confidence, evidence_ids=decl_ids + [z.evidence_id], material=True))

    # 4c. vehicle identity: plate on the documents vs declared plate
    vehicle = store.first("vehicle")
    plate = _norm_plate(vehicle.attributes.get("plate")) if vehicle else None
    if plate:
        for p in store.by_kind("document_plate"):
            if p.attributes["file"] in relevant_files and _norm_plate(p.attributes["plate"]) != plate:
                sig.append(FraudSignal(
                    name="plate_mismatch",
                    description=f"le document « {p.attributes['file']} » concerne l'immatriculation {p.attributes['plate']}, "
                                f"et non le véhicule déclaré ({vehicle.attributes['plate']})",
                    weight=0.30, confidence=p.confidence, evidence_ids=[vehicle.evidence_id, p.evidence_id], material=True))

    # 4d. estimate arithmetic: sum of the lines vs the stated total
    for l in store.by_kind("document_lines"):
        if l.attributes["file"] in relevant_files and not l.attributes.get("consistent", True):
            sig.append(FraudSignal(
                name="estimate_arithmetic_error",
                description=f"dans « {l.attributes['file']} », la somme des lignes ({fr.dh(l.attributes['lines_sum_eur'])}) "
                            f"diffère du total hors taxes indiqué ({fr.dh(l.attributes['total_ht_eur'])})",
                weight=0.15, confidence=l.confidence, evidence_ids=[l.evidence_id]))

    # 4e. declared amount above the estimate, below the strong-mismatch ratio (weak)
    if est_ev and amounts:
        declared, doc_amt = float(est_ev.attributes["amount_eur"]), float(amounts[0].attributes["amount_eur"])
        if doc_amt > 0 and 1.05 <= declared / doc_amt < AMOUNT_MISMATCH_RATIO:
            sig.append(FraudSignal(
                name="amount_above_estimate",
                description=f"montant déclaré {fr.dh(declared)} supérieur au devis ({fr.dh(doc_amt)}, x{declared / doc_amt:.2f})",
                weight=0.08, confidence=amounts[0].confidence,
                evidence_ids=[est_ev.evidence_id, amounts[0].evidence_id]))

    # 4f. oral declaration (transcript) vs written form
    for t in store.by_kind("transcript_date"):
        if inc_date and date.fromisoformat(t.attributes["date"]) != inc_date:
            sig.append(FraudSignal(
                name="oral_date_contradiction",
                description=f"à l'oral, l'assuré situe le sinistre le {t.attributes['date']} ; la déclaration écrite indique le {inc_date}",
                weight=0.25, confidence=t.confidence, evidence_ids=[inc_ev.evidence_id, t.evidence_id], material=True))
    for t in store.by_kind("transcript_zone"):
        tr_regions = set(t.attributes["regions"])
        if declared_regions and tr_regions and not (tr_regions & declared_regions):
            sig.append(FraudSignal(
                name="oral_zone_contradiction",
                description=f"à l'oral, les dommages concernent : {fr.regions(tr_regions)} ; la déclaration écrite indique : "
                            f"{fr.regions(declared_regions)}",
                weight=0.20, confidence=t.confidence, evidence_ids=decl_ids + [t.evidence_id], material=True))

    # 5. timing patterns (weak, non-material)
    decl = store.first("declared_at")
    if decl and decl.attributes.get("delay_days") is not None:
        delay = decl.attributes["delay_days"]
        if delay < 0:
            sig.append(FraudSignal(name="declared_before_incident",
                                   description=f"sinistre déclaré {-delay} jour(s) avant la date des faits",
                                   weight=0.30, confidence=1.0, material=True,
                                   evidence_ids=[decl.evidence_id] + ([inc_ev.evidence_id] if inc_ev else [])))
        elif delay > LATE_DECLARATION_DAYS:
            sig.append(FraudSignal(name="late_declaration", description=f"déclaré {delay} jours après les faits",
                                   weight=0.10, confidence=1.0, evidence_ids=[decl.evidence_id]))
    period = store.first("policy_period")
    days = period.attributes.get("days_since_policy_start") if period else None
    if days is not None and 0 <= days <= EARLY_CLAIM_DAYS:
        sig.append(FraudSignal(name="early_claim", description=f"sinistre survenu {days} jour(s) après le début du contrat",
                               weight=0.10, confidence=1.0, evidence_ids=[period.evidence_id]))
    score = 1.0
    for s in sig:
        score *= 1 - s.contribution
    score = round(1 - score, 4)

    gaps = store.by_kind("missing_evidence") + store.by_kind("unreadable_file") + store.by_kind("extraction_failed")
    complete = not gaps
    material = any(s.material for s in sig)
    if not complete and score < FRAUD_REVIEW_THRESHOLD and not material:
        risk = "unknown"
    elif material and score < FRAUD_RISK_BANDS["low"]:
        risk = "medium"  # a material contradiction is never reported as low risk
    elif score < FRAUD_RISK_BANDS["low"]:
        risk = "low"
    elif score < FRAUD_RISK_BANDS["medium"]:
        risk = "medium"
    else:
        risk = "high"
    return FraudReport(score=score, risk=risk, signals=sig, evidence_complete=complete,
                       review_threshold=FRAUD_REVIEW_THRESHOLD)


def signal_strings(report: FraudReport) -> list[str]:
    return [("[material] " if s.material else "[weak] ") + s.as_text() for s in report.signals]
