"""Form agent + policy agent (deterministic parsing of structured inputs)."""
from __future__ import annotations

from configs.config import COVERAGE_FOR_INCIDENT
from src.evidence_store.store import EvidenceStoreManager
from src.utils import fr
from src.models.claim import ClaimBundle
from src.utils.vocab import regions_in, severity_in

COMPONENT = "form_agent"


def run_form_agent(bundle: ClaimBundle, esm: EvidenceStoreManager) -> dict:
    form = bundle.form
    assert form is not None, "form agent requires a parsed form"
    ref = form.form_ref
    written = []

    def add(**kw):
        ev = esm.add(COMPONENT, source_type="form", **kw)
        if ev:
            written.append(ev.evidence_id)

    if form.incident_date:
        add(evidence_id="ev-form-incident-date", source_ref=f"{ref}#/incident/date",
            claim=f"La date du sinistre déclarée est le {form.incident_date.isoformat()}.", confidence=1.0,
            attributes={"kind": "incident_date", "incident_date": form.incident_date.isoformat()})
    else:
        add(evidence_id="ev-form-incident-date-missing", source_ref=f"{ref}#/incident/date",
            claim="La date du sinistre est absente ou illisible dans la déclaration.", confidence=1.0,
            attributes={"kind": "missing_evidence", "requirement": "incident_date"})

    if form.incident_type:
        add(evidence_id="ev-form-incident-type", source_ref=f"{ref}#/incident/type",
            claim=(f"Le type de sinistre est « {fr.incident(form.incident_type)} »"
                   + (" (déduit de la description)." if form.incident_type_inferred else " (déclaré).")),
            confidence=0.75 if form.incident_type_inferred else 1.0,
            attributes={"kind": "incident_type", "incident_type": form.incident_type,
                        "inferred": form.incident_type_inferred,
                        "required_coverage": COVERAGE_FOR_INCIDENT.get(form.incident_type, "unknown")})
    else:
        add(evidence_id="ev-form-incident-type-missing", source_ref=f"{ref}#/incident/type",
            claim="Le type de sinistre n'est ni déclaré ni déductible de la description.", confidence=1.0,
            attributes={"kind": "missing_evidence", "requirement": "incident_type"})

    if form.description:
        regions, sev = sorted(regions_in(form.description)), severity_in(form.description)
        add(evidence_id="ev-form-description", source_ref=f"{ref}#/incident/description",
            claim=f"L'assuré décrit le sinistre ainsi : « {form.description} »", confidence=1.0,
            attributes={"kind": "description", "text": form.description, "regions": regions,
                        "declared_severity": sev})

    if form.estimated_amount_eur is not None:
        add(evidence_id="ev-form-estimated-amount", source_ref=f"{ref}#/estimated_amount_eur",
            claim=f"L'assuré estime le préjudice à {form.estimated_amount_eur:.0f} EUR.", confidence=1.0,
            attributes={"kind": "estimated_amount", "amount_eur": form.estimated_amount_eur})

    if form.damaged_area:
        add(evidence_id="ev-form-damaged-area", source_ref=f"{ref}#/incident/damaged_area",
            claim=f"Zone endommagée déclarée : « {form.damaged_area} » ({fr.regions(regions_in(form.damaged_area))}).",
            confidence=1.0, attributes={"kind": "declared_area", "text": form.damaged_area,
                                        "regions": sorted(regions_in(form.damaged_area))})

    if form.requested_reimbursement_eur is not None:
        add(evidence_id="ev-form-requested-reimbursement", source_ref=f"{ref}#/incident/requested_reimbursement_eur",
            claim=f"L'assuré demande un remboursement de {form.requested_reimbursement_eur:.0f} EUR.", confidence=1.0,
            attributes={"kind": "requested_reimbursement", "amount_eur": form.requested_reimbursement_eur})

    if form.vehicle_plate or form.vehicle_model:
        add(evidence_id="ev-form-vehicle", source_ref=f"{ref}#/vehicle",
            claim="Véhicule déclaré : " + " · ".join(x for x in [form.vehicle_model,
                                                                  f"immatriculation {form.vehicle_plate}" if form.vehicle_plate else None] if x) + ".",
            confidence=1.0, attributes={"kind": "vehicle", "plate": form.vehicle_plate, "model": form.vehicle_model})

    if form.declared_at:
        delay = (form.declared_at.date() - form.incident_date).days if form.incident_date else None
        add(evidence_id="ev-form-declared-at", source_ref=f"{ref}#/declared_at",
            claim=f"Le sinistre a été déclaré le {form.declared_at.date().isoformat()}"
                  + (f", {delay} jour(s) après les faits." if delay is not None else "."),
            confidence=1.0, attributes={"kind": "declared_at", "declared_at": form.declared_at.isoformat(),
                                        "delay_days": delay})

    if form.location:
        add(evidence_id="ev-form-location", source_ref=f"{ref}#/incident/location",
            claim=f"Le lieu déclaré est « {form.location} ».", confidence=1.0,
            attributes={"kind": "location", "location": form.location})

    for i, err in enumerate(bundle.intake_errors, 1):
        add(evidence_id=f"ev-intake-issue-{i}", source_ref=ref,
            claim=f"Anomalie détectée à la réception du dossier : {err}", confidence=1.0,
            attributes={"kind": "intake_issue", "message": err,
                        "severity": err.split(":", 1)[0]})
    return {"evidence_ids": written}


def run_policy_agent(bundle: ClaimBundle, esm: EvidenceStoreManager) -> dict:
    """Policy facts are contract-side evidence (source_type='contract')."""
    pol, form = bundle.policy, bundle.form
    written = []

    def add(**kw):
        ev = esm.add("policy_agent", source_type="contract", **kw)
        if ev:
            written.append(ev.evidence_id)

    if pol is None:
        add(evidence_id="ev-policy-missing", source_ref=f"policies#{form.policy_id if form else '?'}",
            claim="Aucun contrat n'a été trouvé pour ce dossier ; la garantie ne peut pas être vérifiée.", confidence=1.0,
            attributes={"kind": "missing_evidence", "requirement": "policy"})
        return {"evidence_ids": written}

    ref = f"policy:{pol.policy_id}"
    in_period = None
    if pol.effective_from and pol.effective_to and form and form.incident_date:
        in_period = pol.effective_from <= form.incident_date <= pol.effective_to
    period_txt = (f"du {pol.effective_from} au {pol.effective_to}" if pol.effective_from and pol.effective_to
                  else "à des dates inconnues")
    days_since_start = ((form.incident_date - pol.effective_from).days
                        if form and form.incident_date and pol.effective_from else None)
    add(evidence_id="ev-policy-period", source_ref=f"{ref}#effective_dates",
        claim=f"Le contrat {pol.policy_id} est en vigueur {period_txt} ; sinistre dans la période : "
              f"{'inconnu' if in_period is None else 'oui' if in_period else 'NON'}.",
        confidence=1.0 if in_period is not None else 0.5,
        attributes={"kind": "policy_period",
                    "effective_from": pol.effective_from.isoformat() if pol.effective_from else None,
                    "effective_to": pol.effective_to.isoformat() if pol.effective_to else None,
                    "incident_in_period": in_period, "days_since_policy_start": days_since_start})

    required = COVERAGE_FOR_INCIDENT.get(form.incident_type) if form and form.incident_type else "unknown"
    covered = None if required == "unknown" else (required in pol.coverage if required else False)
    add(evidence_id="ev-policy-coverage", source_ref=f"{ref}#coverage",
        claim=f"Le contrat {pol.policy_id} couvre : {fr.coverage(pol.coverage)} ; "
              f"le sinistre déclaré relève de « {fr.COVERAGE.get(required, required) if required else 'aucune garantie'} » : "
              f"{'inconnu' if covered is None else 'couvert' if covered else 'NON couvert'}.",
        confidence=1.0 if covered is not None else 0.5,
        attributes={"kind": "policy_coverage", "coverage": pol.coverage, "required_coverage": required,
                    "incident_type_covered": covered, "product": pol.product})

    if pol.deductible_eur is not None:
        add(evidence_id="ev-policy-deductible", source_ref=f"{ref}#deductible",
            claim=f"La franchise du contrat est de {pol.deductible_eur:.0f} EUR.", confidence=1.0,
            attributes={"kind": "policy_deductible", "deductible_eur": pol.deductible_eur})
    return {"evidence_ids": written}
