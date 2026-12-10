"""Central, versioned configuration. Every threshold used in a decision lives here
so it can be quoted in the report and changed in one place."""
from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
SYNTHETIC_DIR = DATA_DIR / "synthetic-dataset"
DEFAULT_CONTRACT = SYNTHETIC_DIR / "contracts" / "auto-policy-synthetic.md"
SCHEMA_PATH = ROOT / "contracts" / "evidence-store.schema.json"
RESULTS_DIR = ROOT / "results"

# --- Routing thresholds -------------------------------------------------------
AUTO_DECISION_MIN_CONFIDENCE = 0.70   # below this, no automatic decision
FRAUD_REVIEW_THRESHOLD = 0.50         # fraud score >= this -> fraud_review
FRAUD_RISK_BANDS = {"low": 0.30, "medium": 0.50}  # <0.30 low, <0.50 medium, else high
AMOUNT_MISMATCH_RATIO = 1.50          # declared vs. estimate ratio considered material
LATE_DECLARATION_DAYS = 30
EARLY_CLAIM_DAYS = 30                 # incident within N days of policy start

# --- Required evidence per incident type (clause C-03) ------------------------
REQUIRED_EVIDENCE: dict[str, list[str]] = {
    "collision": ["description", "damage_image", "repair_estimate"],
    "glass": ["description", "damage_image", "repair_estimate"],
    "mechanical_failure": ["description"],
    "theft": ["description"],
}
DEFAULT_REQUIRED_EVIDENCE = ["description", "damage_image", "repair_estimate"]

# Incident type -> policy coverage key needed
COVERAGE_FOR_INCIDENT = {
    "collision": "collision_damage",
    "glass": "glass",
    "theft": "theft",
    "mechanical_failure": None,  # never covered by collision_damage (C-02)
}

# --- Supported files ------------------------------------------------------------
IMAGE_EXT = {".svg", ".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"}
DOCUMENT_EXT = {".pdf", ".txt", ".md"}
FORM_EXT = {".json"}
AUDIO_EXT = {".mp3", ".wav", ".m4a"}
MAX_FILE_BYTES = 15 * 1024 * 1024
