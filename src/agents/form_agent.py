"""Form agent + policy agent (deterministic parsing of structured inputs)."""
from __future__ import annotations

from configs.config import COVERAGE_FOR_INCIDENT
from src.evidence_store.store import EvidenceStoreManager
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
            claim=f"The declared incident date is {form.incident_date.isoformat()}.", confidence=1.0,
            attributes={"kind": "incident_date", "incident_date": form.incident_date.isoformat()})
    else:
        add(evidence_id="ev-form-incident-date-missing", source_ref=f"{ref}#/incident/date",
            claim="The incident date is missing or unreadable in the claim form.", confidence=1.0,
            attributes={"kind": "missing_evidence", "requirement": "incident_date"})

    if form.incident_type:
        add(evidence_id="ev-form-incident-type", source_ref=f"{ref}#/incident/type",
            claim=(f"The incident type is '{form.incident_type}'"
                   + (" (inferred from the description)." if form.incident_type_inferred else " (declared).")),
            confidence=0.75 if form.incident_type_inferred else 1.0,
            attributes={"kind": "incident_type", "incident_type": form.incident_type,
                        "inferred": form.incident_type_inferred,
                        "required_coverage": COVERAGE_FOR_INCIDENT.get(form.incident_type, "unknown")})
    else:
        add(evidence_id="ev-form-incident-type-missing", source_ref=f"{ref}#/incident/type",
            claim="The incident type is neither declared nor inferable from the description.", confidence=1.0,
            attributes={"kind": "missing_evidence", "requirement": "incident_type"})

    if form.description:
        regions, sev = sorted(regions_in(form.description)), severity_in(form.description)
        add(evidence_id="ev-form-description", source_ref=f"{ref}#/incident/description",
            claim=f"The claimant describes the incident as: \"{form.description}\"", confidence=1.0,
            attributes={"kind": "description", "text": form.description, "regions": regions,
                        "declared_severity": sev})

    if form.estimated_amount_eur is not None:
        add(evidence_id="ev-form-estimated-amount", source_ref=f"{ref}#/estimated_amount_eur",
            claim=f"The claimant estimates the loss at {form.estimated_amount_eur:.0f} EUR.", confidence=1.0,
            attributes={"kind": "estimated_amount", "amount_eur": form.estimated_amount_eur})

    if form.declared_at:
        delay = (form.declared_at.date() - form.incident_date).days if form.incident_date else None
        add(evidence_id="ev-form-declared-at", source_ref=f"{ref}#/declared_at",
            claim=f"The claim was declared on {form.declared_at.date().isoformat()}"
                  + (f", {delay} day(s) after the incident." if delay is not None else "."),
            confidence=1.0, attributes={"kind": "declared_at", "declared_at": form.declared_at.isoformat(),
                                        "delay_days": delay})

    if form.location:
        add(evidence_id="ev-form-location", source_ref=f"{ref}#/incident/location",
            claim=f"The declared location is '{form.location}'.", confidence=1.0,
            attributes={"kind": "location", "location": form.location})

    for i, err in enumerate(bundle.intake_errors, 1):
        add(evidence_id=f"ev-intake-issue-{i}", source_ref=ref,
            claim=f"Intake validation issue: {err}", confidence=1.0,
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
            claim="No policy could be found for this claim; coverage cannot be checked.", confidence=1.0,
            attributes={"kind": "missing_evidence", "requirement": "policy"})
        return {"evidence_ids": written}

    ref = f"policy:{pol.policy_id}"
    in_period = None
    if pol.effective_from and pol.effective_to and form and form.incident_date:
        in_period = pol.effective_from <= form.incident_date <= pol.effective_to
    period_txt = (f"from {pol.effective_from} to {pol.effective_to}" if pol.effective_from and pol.effective_to
                  else "with unknown effective dates")
    days_since_start = ((form.incident_date - pol.effective_from).days
                        if form and form.incident_date and pol.effective_from else None)
    add(evidence_id="ev-policy-period", source_ref=f"{ref}#effective_dates",
        claim=f"Policy {pol.policy_id} is effective {period_txt}; incident within period: "
              f"{'unknown' if in_period is None else 'yes' if in_period else 'NO'}.",
        confidence=1.0 if in_period is not None else 0.5,
        attributes={"kind": "policy_period",
                    "effective_from": pol.effective_from.isoformat() if pol.effective_from else None,
                    "effective_to": pol.effective_to.isoformat() if pol.effective_to else None,
                    "incident_in_period": in_period, "days_since_policy_start": days_since_start})

    required = COVERAGE_FOR_INCIDENT.get(form.incident_type) if form and form.incident_type else "unknown"
    covered = None if required == "unknown" else (required in pol.coverage if required else False)
    add(evidence_id="ev-policy-coverage", source_ref=f"{ref}#coverage",
        claim=f"Policy {pol.policy_id} covers {', '.join(pol.coverage) or 'nothing'}; "
              f"the declared incident needs '{required}': "
              f"{'unknown' if covered is None else 'covered' if covered else 'NOT covered'}.",
        confidence=1.0 if covered is not None else 0.5,
        attributes={"kind": "policy_coverage", "coverage": pol.coverage, "required_coverage": required,
                    "incident_type_covered": covered, "product": pol.product})

    if pol.deductible_eur is not None:
        add(evidence_id="ev-policy-deductible", source_ref=f"{ref}#deductible",
            claim=f"The policy deductible is {pol.deductible_eur:.0f} EUR.", confidence=1.0,
            attributes={"kind": "policy_deductible", "deductible_eur": pol.deductible_eur})
    return {"evidence_ids": written}
