"""Transcript agent: the written transcript of an oral declaration.

There is no speech recognition in this prototype: the claim provides the transcript
as a .txt file declared as `audio_transcript`. The agent extracts what can be compared
with the claim form (date of the incident, damaged areas) using the shared vocabulary,
so the fraud aggregator can check the oral version against the written one.
"""
from __future__ import annotations

import re
from datetime import date

from src.evidence_store.store import EvidenceStoreManager, slug
from src.models.claim import Attachment
from src.utils import fr
from src.utils.vocab import regions_in

COMPONENT = "transcript_agent"

MONTHS = {"janvier": 1, "fevrier": 2, "février": 2, "mars": 3, "avril": 4, "mai": 5, "juin": 6, "juillet": 7,
          "aout": 8, "août": 8, "septembre": 9, "octobre": 10, "novembre": 11, "decembre": 12, "décembre": 12}
FR_DATE_RE = re.compile(r"\b(1er|\d{1,2})\s+(" + "|".join(MONTHS) + r")(?:\s+(\d{4}))?\b", re.I)
NUM_DATE_RE = re.compile(r"\b(\d{1,2})/(\d{1,2})/(\d{4})\b")


def extract_date(text: str, default_year: int | None) -> tuple[date | None, str | None]:
    """First date mentioned in the transcript; a date without a year takes the incident's year."""
    m = FR_DATE_RE.search(text)
    if m:
        day = 1 if m.group(1).lower() == "1er" else int(m.group(1))
        year = int(m.group(3)) if m.group(3) else default_year
        if year:
            try:
                return date(year, MONTHS[m.group(2).lower()], day), m.group(0)
            except ValueError:
                return None, m.group(0)
    m = NUM_DATE_RE.search(text)
    if m:
        try:
            return date(int(m.group(3)), int(m.group(2)), int(m.group(1))), m.group(0)
        except ValueError:
            return None, m.group(0)
    return None, None


def run_transcript_agent(transcripts: list[Attachment], esm: EvidenceStoreManager,
                         incident_year: int | None = None) -> dict:
    written, errors = [], []

    def add(**kw):
        ev = esm.add(COMPONENT, source_type="audio", **kw)
        if ev:
            written.append(ev.evidence_id)

    for att in transcripts:
        sid = slug(att.path.stem)
        try:
            text = att.path.read_text(encoding="utf-8").strip()
        except (OSError, UnicodeDecodeError) as exc:
            errors.append(f"low_quality: {att.name}: {exc}")
            add(evidence_id=f"ev-audio-{sid}-unreadable", source_ref=att.name,
                claim=f"La transcription « {att.name} » est illisible : {exc}", confidence=1.0,
                attributes={"kind": "unreadable_file", "file": att.name, "modality": "audio",
                            "error_state": "low_quality", "reason": str(exc)})
            continue
        if not text:
            errors.append(f"low_quality: {att.name}: empty transcript")
            add(evidence_id=f"ev-audio-{sid}-unreadable", source_ref=att.name,
                claim=f"La transcription « {att.name} » est vide.", confidence=1.0,
                attributes={"kind": "unreadable_file", "file": att.name, "modality": "audio",
                            "error_state": "low_quality", "reason": "empty"})
            continue
        add(evidence_id=f"ev-audio-{sid}-text", source_ref=f"{att.name}#texte",
            claim=f"Déclaration orale (transcription) : « {text} »", confidence=0.9,
            attributes={"kind": "transcript_text", "file": att.name, "text": text})
        d, raw = extract_date(text, incident_year)
        if d:
            add(evidence_id=f"ev-audio-{sid}-date", source_ref=f"{att.name}#date",
                claim=f"Dans sa déclaration orale, l'assuré situe le sinistre le {d.isoformat()} (« {raw} »).",
                confidence=0.8 if raw and not re.search(r"\d{4}", raw) else 0.9,
                attributes={"kind": "transcript_date", "file": att.name, "date": d.isoformat(), "quote": raw})
        regions = sorted(regions_in(text) - {"mechanical"})
        if regions:
            add(evidence_id=f"ev-audio-{sid}-zone", source_ref=f"{att.name}#zone",
                claim=f"Dans sa déclaration orale, l'assuré décrit des dommages à : {fr.regions(regions)}.",
                confidence=0.8, attributes={"kind": "transcript_zone", "file": att.name, "regions": regions})
    return {"evidence_ids": written, "errors": errors}
