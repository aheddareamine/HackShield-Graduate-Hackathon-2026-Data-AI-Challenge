"""Shared bilingual (FR/EN) vocabulary used to compare modalities on a common scale.

Every modality is projected onto the same small vocabulary:
  * vehicle regions: front / rear / side / glass / mechanical
  * severity: none < minor < moderate < severe
The cross-modal contradiction checks compare values on this scale.
"""
from __future__ import annotations

import re

REGION_PATTERNS: dict[str, str] = {
    "front": r"pare-?chocs? avant|vue avant|front|capot|hood|bonnet|calandre|grille|phare|headlight",
    "rear": r"arri[eè]re|rear|coffre|trunk|boot\b|tailgate|hayon|feu arri|back\b",
    "side": r"lat[ée]ral|lateral|side|porti[eè]re|door|aile|fender|wing\b|r[ée]troviseur|mirror|bas de caisse|sill",
    "glass": r"pare-?brise|windshield|windscreen|vitre|window|glass",
    "mechanical": r"moteur|engine|bo[iî]te de vitesse|gearbox|transmission|embrayage|clutch|turbo|courroie|belt|injection",
}

SEVERITY_ORDER = {"none": 0, "minor": 1, "moderate": 2, "severe": 3}
SEVERITY_PATTERNS: list[tuple[str, str]] = [
    ("none", r"(no (notable |visible )?damage|aucun dommage|sans dommage|intact)"),
    ("severe", r"\b(major|severe|heavy|total loss|totaled|destroyed|important|grave|majeur|lourd|perte totale|d[ée]truit|[ée]pave)"),
    ("minor", r"\b(minor|light|small|scratch|scuff|l[ée]ger|rayure|petit|[ée]raflure)"),
    ("moderate", r"\b(moderate|medium|dent|mod[ée]r[ée]|bosse|enfonc)"),
]


def regions_in(text: str | None) -> set[str]:
    t = (text or "").lower()
    return {r for r, pat in REGION_PATTERNS.items() if re.search(pat, t)}


def severity_in(text: str | None) -> str | None:
    t = (text or "").lower()
    for sev, pat in SEVERITY_PATTERNS:
        if re.search(pat, t):
            return sev
    return None


# Which regions a document must mention to be relevant to an incident type.
RELEVANT_REGIONS = {
    "collision": {"front", "rear", "side", "glass"},
    "glass": {"glass"},
    "mechanical_failure": {"mechanical"},
    "theft": {"front", "rear", "side", "glass", "mechanical"},
}
