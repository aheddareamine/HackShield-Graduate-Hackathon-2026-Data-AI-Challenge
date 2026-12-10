"""Document agent (PDF / text): repair estimates and other supporting documents.

Extraction is rule-based (regex over FR/EN labels) and every extracted field is
reported with a confidence. A field that cannot be extracted is reported as
missing, never guessed.
"""
from __future__ import annotations

import re
from datetime import datetime

from pypdf import PdfReader
from pypdf.errors import PdfReadError

from src.evidence_store.store import EvidenceStoreManager, slug
from src.utils import fr
from src.models.claim import Attachment
from src.utils.vocab import regions_in

COMPONENT = "pdf_agent"


class DocumentUnreadable(Exception):
    pass


def extract_text(path) -> tuple[str, str]:
    """Return (text, method). Raises DocumentUnreadable."""
    if path.suffix.lower() == ".pdf":
        try:
            reader = PdfReader(str(path))
            if reader.is_encrypted:
                raise DocumentUnreadable("PDF chiffré")
            text = "\n".join((page.extract_text() or "") for page in reader.pages)
        except (PdfReadError, ValueError, KeyError, OSError) as exc:
            raise DocumentUnreadable(f"PDF illisible : {exc}") from exc
        if len(text.strip()) < 10:
            raise DocumentUnreadable("PDF sans texte lisible (document scanné ?) : à lire à l'écran")
        return text, "pypdf"
    raw = path.read_bytes()
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        try:
            text = raw.decode("latin-1")
        except UnicodeDecodeError as exc:  # pragma: no cover
            raise DocumentUnreadable("encodage du texte non reconnu") from exc
    printable = sum(ch.isprintable() or ch in "\r\n\t" for ch in text)
    if not text.strip() or printable / max(1, len(text)) < 0.9:
        raise DocumentUnreadable("document vide ou binaire/illisible")
    return text, "plain-text"


# ----------------------------------------------------------------------------- field extraction
AMOUNT_LABELS = r"(?:montant\s+total(?:\s+ttc)?|total\s+ttc|total(?:\s+amount)?(?:\s+incl\.?\s*vat)?|grand\s+total|amount\s+due|net\s+[àa]\s+payer)"
AMOUNT_RE = re.compile(AMOUNT_LABELS + r"\s*[:=]?\s*(?:EUR|€|DH|MAD|dhs?)?\s*([0-9][0-9\s.,']*[0-9]|[0-9])\s*(?:EUR|€|euros?|DH|MAD|dirhams?|dhs?)?", re.I)
DATE_LABEL_RE = re.compile(
    r"(?:date\s+du\s+devis|date\s+de\s+l'?estimation|estimate\s+date|date\s+of\s+estimate|quote\s+date|date)\s*[:=]?\s*"
    r"(\d{4}-\d{2}-\d{2}|\d{1,2}/\d{1,2}/\d{4})", re.I)
ZONE_RE = re.compile(r"(?:zone|parts?|pi[eè]ces?|damaged\s+area|area|travaux|repairs?)\s*[:=]\s*(.+)", re.I)
REF_RE = re.compile(r"(?:r[ée]f[ée]rence|reference|ref\.?|quote\s+no\.?|n°\s*devis)\s*[:=]?\s*([A-Z0-9][A-Z0-9-]{2,})", re.I)
PLATE_RE = re.compile(r"(?:immatriculation|immat\.?|plaque|registration|plate)\s*(?:n°)?\s*[:=]?\s*([0-9A-Z]{1,6}(?:[- ][0-9A-Z]{1,6}){1,3})", re.I)
TOTAL_HT_RE = re.compile(r"total\s+(?:ht|hors\s+taxes?|excl\.?\s*vat|net)\s*[:=]?\s*(?:EUR|€|DH|MAD|dhs?)?\s*([0-9][0-9\s.,']*[0-9])", re.I)
# "Designation | Qte | P.U. | Montant" rows; the header row has no numbers and is skipped
LINE_RE = re.compile(r"^\s*([^|\n]*[A-Za-zÀ-ÿ][^|\n]*?)\s*\|\s*(\d+(?:[.,]\d+)?)\s*\|\s*([0-9][0-9\s.,']*)\|\s*([0-9][0-9\s.,']*[0-9])\s*$", re.M)
DOC_TYPES = [
    ("repair_estimate", r"devis|estimate|quote|quotation|facture|invoice|r[ée]paration|repair"),
    ("police_report", r"proc[eè]s-verbal|police|plainte|constat"),
]


def parse_amount(s: str) -> float | None:
    s = s.replace(" ", " ").replace("'", "").strip()
    s = re.sub(r"\s+", "", s)
    if re.fullmatch(r"\d{1,3}(\.\d{3})+(,\d{1,2})?", s):        # 2.340,50
        s = s.replace(".", "").replace(",", ".")
    elif re.fullmatch(r"\d{1,3}(,\d{3})+(\.\d{1,2})?", s):      # 2,340.50
        s = s.replace(",", "")
    else:
        s = s.replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


def parse_doc_date(s: str):
    for fmt in ("%Y-%m-%d", "%d/%m/%Y"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            pass
    return None


def extract_fields(text: str) -> dict:
    low = text.lower()
    doc_type = next((t for t, pat in DOC_TYPES if re.search(pat, low)), "other")
    amounts = [a for m in AMOUNT_RE.finditer(text) if (a := parse_amount(m.group(1))) is not None]
    dates = [d for m in DATE_LABEL_RE.finditer(text) if (d := parse_doc_date(m.group(1)))]
    zone_m = ZONE_RE.search(text)
    zone = zone_m.group(1).strip() if zone_m else None
    ref_m = REF_RE.search(text)
    plate_m = PLATE_RE.search(text)
    lines = []
    for m in LINE_RE.finditer(text):
        amount = parse_amount(m.group(4))
        if amount is not None:
            lines.append({"label": m.group(1).strip(), "qty": parse_amount(m.group(2)), "amount_eur": amount})
    ht_m = TOTAL_HT_RE.search(text)
    return {
        "plate": plate_m.group(1).upper().replace(" ", "-") if plate_m else None,
        "lines": lines,
        "total_ht": parse_amount(ht_m.group(1)) if ht_m else None,
        "doc_type": doc_type,
        "amount_eur": amounts[-1] if amounts else None,          # last "total" wins (sub-totals come first)
        "amount_candidates": amounts,
        "date": dates[0] if dates else None,
        "zone_text": zone,
        "regions": sorted(regions_in(zone or text)),
        "reference": ref_m.group(1) if ref_m else None,
        "synthetic_marker": "synthetique" in low or "synthetic" in low,
    }


def run_pdf_agent(documents: list[Attachment], esm: EvidenceStoreManager) -> dict:
    written, errors = [], []

    def add(**kw):
        ev = esm.add(COMPONENT, source_type="pdf", **kw)
        if ev:
            written.append(ev.evidence_id)

    for att in documents:
        sid = slug(att.path.stem)
        try:
            text, method = extract_text(att.path)
        except DocumentUnreadable as exc:
            errors.append(f"low_quality: {att.name}: {exc}")
            add(evidence_id=f"ev-pdf-{sid}-unreadable", source_ref=att.name,
                claim=f"Le document « {att.name} » est inutilisable : {exc}", confidence=1.0,
                attributes={"kind": "unreadable_file", "file": att.name, "modality": "document",
                            "error_state": "low_quality", "reason": str(exc)})
            continue
        f = extract_fields(text)
        add(evidence_id=f"ev-pdf-{sid}-doctype", source_ref=f"{att.name}#{method}",
            claim=f"Le document « {att.name} » est un {fr.DOC_TYPE.get(f['doc_type'], f['doc_type'])}"
                  + (f" (réf. {f['reference']})." if f["reference"] else "."),
            confidence=0.9 if f["doc_type"] != "other" else 0.5,
            attributes={"kind": "document_type", "file": att.name, "doc_type": f["doc_type"],
                        "reference": f["reference"], "regions": f["regions"], "zone_text": f["zone_text"],
                        "extraction_method": method})
        if f["amount_eur"] is not None:
            several = len(set(f["amount_candidates"])) > 1
            add(evidence_id=f"ev-pdf-{sid}-amount", source_ref=f"{att.name}#total",
                claim=f"Le document « {att.name} » indique un total de {fr.dh(f['amount_eur'])}.",
                confidence=0.85 if several else 0.97,
                attributes={"kind": "document_amount", "file": att.name, "doc_type": f["doc_type"],
                            "amount_eur": f["amount_eur"], "candidates": f["amount_candidates"]})
        elif f["doc_type"] == "repair_estimate":
            errors.append(f"extraction_failed: {att.name}: total amount not found")
            add(evidence_id=f"ev-pdf-{sid}-amount-missing", source_ref=att.name,
                claim=f"Aucun montant total n'a pu être extrait de « {att.name} ».", confidence=0.9,
                attributes={"kind": "extraction_failed", "file": att.name, "field": "amount_eur",
                            "error_state": "extraction_failed"})
        if f["date"] is not None:
            add(evidence_id=f"ev-pdf-{sid}-date", source_ref=f"{att.name}#date",
                claim=f"Le document « {att.name} » est daté du {f['date'].isoformat()}.", confidence=0.95,
                attributes={"kind": "document_date", "file": att.name, "doc_type": f["doc_type"],
                            "date": f["date"].isoformat()})
        if f["plate"]:
            add(evidence_id=f"ev-pdf-{sid}-plate", source_ref=f"{att.name}#immatriculation",
                claim=f"Le document « {att.name} » mentionne l'immatriculation {f['plate']}.", confidence=0.9,
                attributes={"kind": "document_plate", "file": att.name, "doc_type": f["doc_type"], "plate": f["plate"]})
        if f["lines"] and f["total_ht"] is not None:
            lines_sum = round(sum(l["amount_eur"] for l in f["lines"]), 2)
            ok = abs(lines_sum - f["total_ht"]) <= 0.01 * max(1.0, f["total_ht"])
            add(evidence_id=f"ev-pdf-{sid}-lines", source_ref=f"{att.name}#lignes",
                claim=(f"Le document « {att.name} » détaille {len(f['lines'])} ligne(s) pour {fr.dh(lines_sum)} ; "
                       f"total hors taxes indiqué : {fr.dh(f['total_ht'])}"
                       + (" (cohérent)." if ok else f" (écart de {fr.dh(f['total_ht'] - lines_sum, sign=True)}).")),
                confidence=0.9,
                attributes={"kind": "document_lines", "file": att.name, "doc_type": f["doc_type"], "lines": f["lines"],
                            "lines_sum_eur": lines_sum, "total_ht_eur": f["total_ht"], "consistent": ok})
        if f["zone_text"] or f["regions"]:
            add(evidence_id=f"ev-pdf-{sid}-zone", source_ref=f"{att.name}#zone",
                claim=f"Le document « {att.name} » concerne : {f['zone_text'] or fr.regions(f['regions'])}.",
                confidence=0.9 if f["zone_text"] else 0.6,
                attributes={"kind": "document_zone", "file": att.name, "doc_type": f["doc_type"],
                            "regions": f["regions"], "zone_text": f["zone_text"]})
    return {"evidence_ids": written, "errors": errors}
