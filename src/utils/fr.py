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


def dh(amount: float | None, sign: bool = False) -> str:
    """Amount in dirhams for people to read: 1550 -> "1 550 DH", 1550.5 -> "1 550,50 DH"."""
    if amount is None:
        return "—"
    whole = abs(amount - round(amount)) < 0.005
    txt = f"{abs(amount):,.0f}" if whole else f"{abs(amount):,.2f}"
    txt = txt.replace(",", " ").replace(".", ",")
    prefix = ("+" if amount >= 0 else "-") if sign else ("-" if amount < 0 else "")
    return f"{prefix}{txt} DH"
