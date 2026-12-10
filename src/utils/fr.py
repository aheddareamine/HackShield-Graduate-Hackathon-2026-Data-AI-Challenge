"""French labels for user-facing text (machine values stay in English)."""
from __future__ import annotations

SEVERITY = {"none": "aucun", "minor": "léger", "moderate": "modéré", "severe": "important", "unknown": "inconnu"}
REGION = {"front": "avant", "rear": "arrière", "side": "côté", "glass": "vitrage", "mechanical": "mécanique"}
INCIDENT = {"collision": "collision", "glass": "bris de glace", "theft": "vol",
            "mechanical_failure": "panne mécanique"}
DOC_TYPE = {"repair_estimate": "devis de réparation", "police_report": "procès-verbal", "other": "document"}
COVERAGE = {"collision_damage": "dommages collision", "glass": "bris de glace", "theft": "vol",
            "third_party_liability": "responsabilité civile"}


def regions(items) -> str:
    return ", ".join(REGION.get(r, r) for r in sorted(items)) or "zone non précisée"


def incident(t: str | None) -> str:
    return INCIDENT.get(t or "", t or "inconnu")


def coverage(items) -> str:
    return ", ".join(COVERAGE.get(c, c) for c in items) or "aucune garantie"
