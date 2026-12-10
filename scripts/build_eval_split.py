"""Generate the held-out evaluation split `data/eval-split/` (deterministic).

Rules of the split (see docs/evaluation.md):
  * cases and labels were written BEFORE running the pipeline on them;
  * they are never used to tune rules or thresholds (the 4 CLM-SYN cases are the dev split);
  * wording, languages (FR/EN), amounts formats, file formats (PDF, PNG, JPG) differ
    from the dev cases on purpose.
All content is fictional.

    python scripts/build_eval_split.py
"""
from __future__ import annotations

import json
import random
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "eval-split"


# ----------------------------------------------------------------------------- file builders
def svg_vehicle(view: str, title: str, label: str, damage: tuple[int, int, int, int] | None) -> str:
    """Simple synthetic vehicle drawing; `damage` = red overlay rect (x, y, w, h)."""
    body = {
        "side": "M170 460 L260 300 Q290 250 370 245 L790 245 Q875 250 935 325 L1030 460 Z",
        "front": "M250 470 L305 260 Q330 205 390 180 L810 180 Q870 205 895 260 L950 470 Z",
        "rear": "M245 470 L300 250 Q320 195 385 175 L815 175 Q880 195 900 250 L955 470 Z",
    }[view]
    overlay = ""
    if damage:
        x, y, w, h = damage
        overlay = (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="#d9363e" fill-opacity=".7" '
                   f'stroke="#9b1c1c" stroke-width="8" stroke-dasharray="14 10"/>')
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="700" viewBox="0 0 1200 700">
  <title>{title}</title>
  <rect width="1200" height="700" fill="#f1f4f6"/>
  <path d="{body}" fill="#ffffff" stroke="#22313f" stroke-width="12"/>
  <circle cx="380" cy="470" r="60" fill="#22313f"/><circle cx="830" cy="470" r="60" fill="#22313f"/>
  {overlay}
  <text x="50" y="80" font-family="sans-serif" font-size="32" fill="#22313f">SYNTHETIC DATA</text>
  <text x="50" y="125" font-family="sans-serif" font-size="24" fill="#22313f">{label}</text>
</svg>
"""


def write_pdf(path: Path, lines: list[str]) -> None:
    """Minimal single-page text PDF (ASCII only), readable by pypdf."""
    def esc(s: str) -> str:
        return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    stream = "BT /F1 12 Tf 50 790 Td 16 TL " + " ".join(f"({esc(l)}) Tj T*" for l in lines) + " ET"
    objs = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R "
        "/Resources << /Font << /F1 5 0 R >> >> >>",
        f"<< /Length {len(stream)} >>\nstream\n{stream}\nendstream",
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out, offsets = b"%PDF-1.4\n", []
    for i, o in enumerate(objs, 1):
        offsets.append(len(out))
        out += f"{i} 0 obj\n{o}\nendobj\n".encode("latin-1")
    xref = len(out)
    out += f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode()
    out += b"".join(f"{off:010d} 00000 n \n".encode() for off in offsets)
    out += f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    path.write_bytes(out)


def write_png(path: Path) -> None:
    from PIL import Image, ImageDraw
    rnd = random.Random(7)
    img = Image.new("RGB", (640, 400), (205, 210, 215))
    d = ImageDraw.Draw(img)
    d.rectangle([0, 300, 640, 400], fill=(120, 120, 125))
    d.polygon([(90, 290), (150, 190), (480, 185), (560, 290)], fill=(40, 70, 140))
    d.ellipse([130, 260, 210, 340], fill=(20, 20, 20)); d.ellipse([430, 260, 510, 340], fill=(20, 20, 20))
    for _ in range(3000):  # sensor-like noise
        x, y = rnd.randrange(640), rnd.randrange(400)
        img.putpixel((x, y), tuple(min(255, c + rnd.randint(-30, 30)) for c in img.getpixel((x, y))))
    img.save(path)


POLICY_STD = {"effective_from": "2026-01-01", "effective_to": "2026-12-31"}


def claim(cid, policy, incident, attachments, declared_at=None, **extra):
    d = {"claim_id": cid, "domain": "auto", "incident": incident, "policy": policy,
         "attachments": attachments, **extra}
    if declared_at:
        d["declared_at"] = declared_at
    return d


# ----------------------------------------------------------------------------- cases
def build() -> list[dict]:
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)
    labels = []

    def case(cid, claim_json, files: dict, label: dict):
        folder = OUT / cid.lower()
        folder.mkdir()
        (folder / "claim.json").write_text(json.dumps(claim_json, indent=2, ensure_ascii=False), encoding="utf-8")
        for name, content in files.items():
            p = folder / name
            if callable(content):
                content(p)
            elif isinstance(content, bytes):
                p.write_bytes(content)
            else:
                p.write_text(content, encoding="utf-8")
        labels.append({"claim_id": cid, "folder": f"data/eval-split/{cid.lower()}", **label})

    rear_dmg = svg_vehicle("rear", "Synthetic rear view with damage", "Rear bumper dented", (360, 380, 480, 80))
    side_dmg = svg_vehicle("side", "Synthetic side view with damage", "Left door dented", (470, 285, 150, 110))
    front_dmg = svg_vehicle("front", "Synthetic front view with damage", "Front bumper and headlight damaged", (280, 430, 300, 70))

    case("TST-001",
         claim("TST-001", {"policy_id": "POL-TST-001", "coverage": ["collision_damage"], "deductible_eur": 400, **POLICY_STD},
               {"date": "2026-10-05", "type": "collision", "description": "Rear-ended at a red light, rear bumper pushed in.",
                "estimated_amount_eur": 2400},
               [{"type": "image", "path": "rear.svg"}, {"type": "pdf", "path": "estimate.pdf"}], "2026-10-06T08:00:00Z"),
         {"rear.svg": rear_dmg,
          "estimate.pdf": lambda p: write_pdf(p, ["SYNTHETIC REPAIR ESTIMATE", "Quote No: Q-7781",
                                                  "Parts: rear bumper, tailgate", "Estimate date: 2026-10-07",
                                                  "Labour: 6 h", "TOTAL INCL. VAT: 2,400.00 EUR"])},
         {"coverage_decision": "covered", "route": "automatic", "fraud_flag": False, "eligible_amount_eur": 2000,
          "required_citations": ["C-01", "C-05"], "scenario": "clean rear collision, PDF estimate"})

    case("TST-002",
         claim("TST-002", {"policy_id": "POL-TST-002", "coverage": ["collision_damage", "glass"], "deductible_eur": 0, **POLICY_STD},
               {"date": "2026-09-14", "type": "glass", "description": "Stone chip cracked the windshield on the motorway.",
                "estimated_amount_eur": 650},
               [{"type": "image", "path": "windshield.svg"}, {"type": "pdf", "path": "quote.txt"}]),
         {"windshield.svg": svg_vehicle("front", "Synthetic windshield crack", "Windshield cracked", (420, 200, 200, 60)),
          "quote.txt": "SYNTHETIC QUOTE - windshield replacement\nParts: windshield\nQuote date: 2026-09-15\nTotal: 650 EUR\n"},
         {"coverage_decision": "undetermined", "route": "human_review", "fraud_flag": False,
          "required_citations": [], "scenario": "glass claim: contract has no glass clause -> no invented coverage"})

    case("TST-003",
         claim("TST-003", {"policy_id": "POL-TST-003", "coverage": ["collision_damage"], "deductible_eur": 300, **POLICY_STD},
               {"date": "2026-11-02", "type": "collision", "description": "Scraped the left door against a pillar.",
                "estimated_amount_eur": 900},
               [{"type": "pdf", "path": "devis.txt"}]),
         {"devis.txt": "DEVIS SYNTHETIQUE\nReference: DV-3301\nZone: portiere avant gauche\nDate du devis: 2026-11-03\nMontant total TTC: 900 EUR\n"},
         {"coverage_decision": "undetermined", "route": "human_review", "fraud_flag": None,
          "required_citations": ["C-03"], "scenario": "no damage photo"})

    case("TST-004",
         claim("TST-004", {"policy_id": "POL-TST-004", "coverage": ["collision_damage"], "deductible_eur": 300, **POLICY_STD},
               {"date": "2026-10-20", "type": "collision", "description": "Side collision at a roundabout, left door dented.",
                "estimated_amount_eur": 7500},
               [{"type": "image", "path": "side.svg"}, {"type": "pdf", "path": "estimate.txt"}]),
         {"side.svg": side_dmg,
          "estimate.txt": "SYNTHETIC REPAIR ESTIMATE\nRef: RE-4410\nParts: left front door\nEstimate date: 2026-10-22\nTOTAL: 2100 EUR\n"},
         {"coverage_decision": "undetermined", "route": "fraud_review", "fraud_flag": True,
          "required_citations": ["C-04"], "scenario": "declared amount 3.6x the estimate"})

    case("TST-005",
         claim("TST-005", {"policy_id": "POL-TST-005", "coverage": ["collision_damage"], "deductible_eur": 250, **POLICY_STD},
               {"date": "2026-08-30", "description": "Gearbox failure on the highway, no accident.",
                "estimated_amount_eur": 2950},
               [{"type": "pdf", "path": "devis.txt"}]),
         {"devis.txt": "DEVIS SYNTHETIQUE\nTravaux: remplacement boite de vitesses\nDate du devis: 2026-09-01\nMontant total TTC : 2 950,00 EUR\n"},
         {"coverage_decision": "not_covered", "route": "automatic", "fraud_flag": False,
          "required_citations": ["C-02"], "scenario": "mechanical failure, type not declared (must be inferred)"})

    case("TST-006",
         claim("TST-006", {"policy_id": "POL-TST-006", "coverage": ["collision_damage"], "deductible_eur": 300,
                           "effective_from": "2026-09-01", "effective_to": "2027-08-31"},
               {"date": "2026-08-20", "type": "collision", "description": "Rear collision in a traffic jam.",
                "estimated_amount_eur": 1700},
               [{"type": "image", "path": "rear.svg"}, {"type": "pdf", "path": "estimate.txt"}]),
         {"rear.svg": rear_dmg,
          "estimate.txt": "SYNTHETIC REPAIR ESTIMATE\nParts: rear bumper\nEstimate date: 2026-08-22\nTOTAL: 1700 EUR\n"},
         {"coverage_decision": "undetermined", "route": "human_review", "fraud_flag": False,
          "required_citations": ["C-01"], "scenario": "incident before policy start"})

    case("TST-007",
         claim("TST-007", {"policy_id": "POL-TST-007", "coverage": ["collision_damage"], "deductible_eur": 300, **POLICY_STD},
               {"date": "2026-10-11", "type": "collision", "description": "Hit a bollard while reversing, rear bumper cracked.",
                "estimated_amount_eur": 1200},
               [{"type": "image", "path": "photo.jpg"}, {"type": "pdf", "path": "estimate.txt"}]),
         {"photo.jpg": random.Random(11).randbytes(4096),
          "estimate.txt": "SYNTHETIC REPAIR ESTIMATE\nParts: rear bumper\nEstimate date: 2026-10-12\nTOTAL: 1200 EUR\n"},
         {"coverage_decision": "undetermined", "route": "human_review", "fraud_flag": None,
          "required_citations": ["C-03"], "scenario": "corrupted JPEG"})

    case("TST-008",
         claim("TST-008", {"policy_id": "POL-TST-008", "coverage": ["collision_damage"], "deductible_eur": 300, **POLICY_STD},
               {"date": "2026-07-03", "type": "collision", "description": "Minor collision in a car park, right side scratched.",
                "estimated_amount_eur": 800},
               [{"type": "image", "path": "photo.png"}, {"type": "pdf", "path": "estimate.txt"}]),
         {"photo.png": write_png,
          "estimate.txt": "SYNTHETIC REPAIR ESTIMATE\nParts: right rear door\nEstimate date: 2026-07-04\nTOTAL: 800 EUR\n"},
         {"coverage_decision": "undetermined", "route": "human_review", "fraud_flag": None,
          "required_citations": ["C-03"], "scenario": "raster photo, offline mode cannot assess damage"})

    case("TST-009",
         claim("TST-009", {"policy_id": "POL-TST-009", "coverage": ["dommages collision"], "deductible_eur": 300, **POLICY_STD},
               {"date": "2026-11-08", "location": "Parking d'un supermarche",
                "description": "Accrochage avec un poteau en sortant du parking, portiere arriere droite enfoncee.",
                "estimated_amount_eur": 1500},
               [{"type": "image", "path": "cote-droit.svg"}, {"type": "pdf", "path": "devis.txt"}], "2026-11-09T10:00:00Z"),
         {"cote-droit.svg": svg_vehicle("side", "Vue laterale synthetique", "Portiere arriere droite enfoncee", (640, 285, 150, 110)),
          "devis.txt": "DEVIS DE REPARATION SYNTHETIQUE\nReference: DV-9090\nZone: portiere arriere droite\n"
                       "Date du devis: 10/11/2026\nSous-total HT: 1 316,67 EUR\nMontant total TTC : 1 580,00 EUR\n"},
         {"coverage_decision": "covered", "route": "automatic", "fraud_flag": False, "eligible_amount_eur": 1280,
          "required_citations": ["C-01", "C-05"], "scenario": "French wording, dd/mm/yyyy date, sub-total + total"})

    case("TST-010",
         claim("TST-010", {"policy_id": "POL-TST-010", "coverage": ["collision_damage", "theft"], "deductible_eur": 500, **POLICY_STD},
               {"date": "2026-10-12", "type": "theft", "description": "Vehicle stolen from the street overnight.",
                "estimated_amount_eur": 14000},
               [{"type": "pdf", "path": "pv.txt"}]),
         {"pv.txt": "PROCES-VERBAL DE PLAINTE (SYNTHETIQUE)\nObjet: vol de vehicule\nDate: 2026-10-12\n"},
         {"coverage_decision": "undetermined", "route": "human_review", "fraud_flag": False,
          "required_citations": [], "scenario": "theft: no theft clause in the contract"})

    case("TST-011",
         claim("TST-011", {"policy_id": "POL-TST-011", "coverage": ["collision_damage"], "deductible_eur": 300, **POLICY_STD},
               {"date": "2026-09-25", "type": "collision", "description": "Door hit by another car in a car park, left door dented.",
                "estimated_amount_eur": 1300},
               [{"type": "image", "path": "side.svg"}, {"type": "pdf", "path": "estimate.txt"}]),
         {"side.svg": side_dmg,
          "estimate.txt": "SYNTHETIC REPAIR ESTIMATE\nParts: left front door\nEstimate date: 2026-09-20\nTOTAL: 1300 EUR\n"},
         {"coverage_decision": "undetermined", "route": "fraud_review", "fraud_flag": True,
          "required_citations": ["C-04"], "scenario": "estimate dated 5 days before the incident"})

    case("TST-012",
         claim("TST-012", {"policy_id": "POL-TST-012", "coverage": ["collision_damage"], "deductible_eur": 300, **POLICY_STD},
               {"date": "2026-10-28", "type": "collision", "description": "Front collision with a low wall, front bumper damaged.",
                "estimated_amount_eur": 1900},
               [{"type": "image", "path": "rear.svg"}, {"type": "pdf", "path": "estimate.txt"}]),
         {"rear.svg": rear_dmg,
          "estimate.txt": "SYNTHETIC REPAIR ESTIMATE\nParts: rear bumper, boot lid\nEstimate date: 2026-10-29\nTOTAL: 1900 EUR\n"},
         {"coverage_decision": "undetermined", "route": "fraud_review", "fraud_flag": True,
          "required_citations": ["C-04"], "scenario": "declared front damage, photo and estimate show rear"})

    case("TST-013",
         claim("TST-013", {"policy_id": "POL-TST-013", "coverage": ["collision_damage"], "deductible_eur": 300, **POLICY_STD},
               {"date": "2026-10-02", "type": "collision", "description": "Side collision at low speed, left door dented.",
                "estimated_amount_eur": 1100},
               [{"type": "image", "path": "side.svg"}, {"type": "pdf", "path": "estimate.txt"},
                {"type": "document", "path": "statement.docx"}]),
         {"side.svg": side_dmg,
          "estimate.txt": "SYNTHETIC REPAIR ESTIMATE\nParts: left front door\nEstimate date: 2026-10-03\nTOTAL: 1100 EUR\n",
          "statement.docx": b"PK\x03\x04 synthetic placeholder"},
         {"coverage_decision": "undetermined", "route": "human_review", "fraud_flag": None,
          "required_citations": ["C-03"], "scenario": "unsupported .docx attachment"})

    case("TST-014",
         claim("TST-014", {"policy_id": "POL-TST-014", "coverage": ["collision_damage"], "deductible_eur": 300, **POLICY_STD},
               {"type": "collision", "description": "Front collision, bumper damaged.", "estimated_amount_eur": 1000},
               [{"type": "image", "path": "front.svg"}, {"type": "pdf", "path": "estimate.txt"}]),
         {"front.svg": front_dmg,
          "estimate.txt": "SYNTHETIC REPAIR ESTIMATE\nParts: front bumper\nEstimate date: 2026-10-03\nTOTAL: 1000 EUR\n"},
         {"coverage_decision": "undetermined", "route": "human_review", "fraud_flag": None,
          "required_citations": [], "scenario": "incident date missing in the form"})

    case("TST-015",
         claim("TST-015", {"policy_id": "POL-TST-015", "coverage": ["collision_damage", "glass"], "deductible_eur": 500, **POLICY_STD},
               {"date": "2026-06-18", "type": "collision",
                "description": "Low-speed front collision in traffic, front bumper and headlight damaged.",
                "estimated_amount_eur": 3120},
               [{"type": "image", "path": "front.svg"}, {"type": "pdf", "path": "estimate.txt"}], "2026-06-18T19:00:00Z"),
         {"front.svg": front_dmg,
          "estimate.txt": "SYNTHETIC REPAIR ESTIMATE\nReference: RE-1515\nParts: front bumper, left headlight\n"
                          "Estimate date: 2026-06-20\nTotal TTC: 3 120 EUR\n"},
         {"coverage_decision": "covered", "route": "automatic", "fraud_flag": False, "eligible_amount_eur": 2620,
          "required_citations": ["C-01", "C-05"], "scenario": "clean front collision"})

    # Extraction ground truth (field level), also written before any run.
    fields = {
        "TST-001": {"doc_amount_eur": 2400, "doc_date": "2026-10-07", "incident_type": "collision", "image_region": "rear"},
        "TST-002": {"doc_amount_eur": 650, "doc_date": "2026-09-15", "incident_type": "glass", "image_region": "glass"},
        "TST-003": {"doc_amount_eur": 900, "doc_date": "2026-11-03", "incident_type": "collision"},
        "TST-004": {"doc_amount_eur": 2100, "doc_date": "2026-10-22", "incident_type": "collision", "image_region": "side"},
        "TST-005": {"doc_amount_eur": 2950, "doc_date": "2026-09-01", "incident_type": "mechanical_failure"},
        "TST-006": {"doc_amount_eur": 1700, "doc_date": "2026-08-22", "incident_type": "collision", "image_region": "rear"},
        "TST-007": {"doc_amount_eur": 1200, "doc_date": "2026-10-12", "incident_type": "collision"},
        "TST-008": {"doc_amount_eur": 800, "doc_date": "2026-07-04", "incident_type": "collision"},
        "TST-009": {"doc_amount_eur": 1580, "doc_date": "2026-11-10", "incident_type": "collision", "image_region": "side"},
        "TST-010": {"doc_date": "2026-10-12", "incident_type": "theft"},
        "TST-011": {"doc_amount_eur": 1300, "doc_date": "2026-09-20", "incident_type": "collision", "image_region": "side"},
        "TST-012": {"doc_amount_eur": 1900, "doc_date": "2026-10-29", "incident_type": "collision", "image_region": "rear"},
        "TST-013": {"doc_amount_eur": 1100, "doc_date": "2026-10-03", "incident_type": "collision", "image_region": "side"},
        "TST-014": {"doc_amount_eur": 1000, "doc_date": "2026-10-03", "incident_type": "collision", "image_region": "front"},
        "TST-015": {"doc_amount_eur": 3120, "doc_date": "2026-06-20", "incident_type": "collision", "image_region": "front"},
    }
    for lab in labels:
        lab["expected_fields"] = fields.get(lab["claim_id"], {})
    (OUT / "labels.json").write_text(json.dumps(labels, indent=2), encoding="utf-8")
    (OUT / "README.md").write_text(
        "# Held-out evaluation split (synthetic)\n\nGenerated by `scripts/build_eval_split.py`. Labels in "
        "`labels.json` were written before the pipeline was run on these cases and are not used for tuning. "
        "All data is fictional.\n", encoding="utf-8")
    return labels


if __name__ == "__main__":
    labels = build()
    print(f"wrote {len(labels)} cases to {OUT}", file=sys.stderr)
