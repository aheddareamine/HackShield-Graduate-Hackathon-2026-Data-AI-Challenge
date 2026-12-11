"""Generate `data/portfolio/`: 60 fictional claims that fill the claim handler's screens.

    python scripts/build_portfolio.py

The portfolio is demo data only. It is not part of any evaluation split and was never used to
set rules or thresholds. Everything is fictional: people, plates, garages and amounts (in DH).
The same seed always produces the same files.
"""
from __future__ import annotations

import json
import random
import shutil
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from build_eval_split import svg_vehicle, write_pdf  # noqa: E402

OUT = ROOT / "data" / "portfolio"
# Real damage photos (MIT, see data/photos-real/SOURCES.md), handed out by zone, each used once.
PHOTOS = ROOT / "data" / "photos-real"
N = 60
TODAY = date(2026, 12, 10)

CITIES = ["Casablanca", "Rabat", "Marrakech", "Tanger", "Fès", "Agadir", "Meknès", "Oujda", "Kénitra", "Tétouan"]
STREETS = ["boulevard Zerktouni", "avenue Mohammed V", "boulevard Anfa", "avenue Hassan II", "route de Rabat",
           "boulevard Abdelmoumen", "avenue des FAR", "rocade sud", "avenue Allal El Fassi", "boulevard Ghandi"]
FIRST = ["Youssef", "Salma", "Omar", "Imane", "Mehdi", "Kawtar", "Anas", "Nadia", "Hamza", "Sara", "Karim",
         "Laila", "Reda", "Ghita", "Ayoub", "Hiba", "Ilyas", "Meryem", "Othmane", "Zineb"]
LAST = ["Benali", "El Idrissi", "Alaoui", "Bennani", "Tazi", "Chraibi", "Lahlou", "Berrada", "Fassi",
        "Ouazzani", "Kettani", "Sebti", "Amrani", "Naciri", "Benjelloun"]
MODELS = ["Dacia Logan", "Dacia Sandero", "Renault Clio", "Peugeot 208", "Hyundai Accent", "Toyota Yaris",
          "Volkswagen Golf", "Kia Picanto", "Fiat Tipo", "Skoda Octavia"]
GARAGES = ["Garage Atlas Auto", "Carrosserie Al Amal", "Garage du Centre", "Auto Service Anfa",
           "Carrosserie Moderne", "Garage Ennour", "Atelier Saiss Auto", "Garage Oasis"]
CHANNELS = ["agence", "application mobile", "courtier", "centre d'appels"]
HANDLERS = ["S. Bennani", "K. Alaoui", "M. Tazi"]

# zone -> (drawing view, label shown on the drawing, overlay rectangle, quote lines)
ZONES = {
    "front": ("front", "front bumper and hood", (420, 330, 360, 120),
              [("Pare-chocs avant", 2600), ("Calandre", 900), ("Peinture avant", 1400)], "pare-chocs avant, calandre"),
    "rear": ("rear", "rear bumper and tailgate", (430, 320, 340, 130),
             [("Pare-chocs arriere", 2400), ("Hayon", 3100), ("Peinture arriere", 1300)], "pare-chocs arriere, hayon"),
    "side": ("side", "left front door", (430, 280, 260, 150),
             [("Porte avant gauche", 3200), ("Retroviseur gauche", 700), ("Peinture porte", 1100)], "porte avant gauche"),
}
ZONE_FR = {"front": "avant", "rear": "arrière", "side": "côté gauche"}
DESCRIPTIONS = {
    "front": "Choc avant en heurtant le véhicule qui me précédait au feu, {street}, {city}. Pare-chocs avant enfoncé.",
    "rear": "Percuté par l'arrière à l'arrêt, {street}, {city}. Pare-chocs arrière et hayon abîmés.",
    "side": "Accrochage latéral en stationnement, {street}, {city}. Portière avant gauche enfoncée.",
}

# scenario -> share of the portfolio
SCENARIOS = [
    ("clean", 26), ("clean_minor", 6), ("missing_quote", 6), ("missing_photo", 3), ("inflated", 4),
    ("quote_before", 3), ("zone_mismatch", 3), ("plate_mismatch", 3), ("glass", 2), ("theft", 1),
    ("late", 1), ("corrupted_photo", 1), ("out_of_period", 1),
]


def plate(rnd: random.Random) -> str:
    return f"{rnd.randint(10000, 99999)}-{rnd.choice('ABDHW')}-{rnd.randint(1, 78)}"


def quote_pdf(path: Path, garage: str, city: str, number: str, qdate: date, model: str, plate_txt: str,
              zone_txt: str, lines: list[tuple[str, int]], total_ttc: float | None = None) -> None:
    ht = sum(p for _, p in lines)
    ttc = round(ht * 1.2, 2) if total_ttc is None else total_ttc
    rows = [f"{garage.upper()} - Carrosserie Peinture", f"{city} - document fictif",
            f"DEVIS DE REPARATION N {number}", f"Date du devis : {qdate.strftime('%d/%m/%Y')}",
            f"Vehicule : {model}   Immatriculation : {plate_txt}", f"Zone : {zone_txt}",
            "Designation | Qte | P.U. (DH) | Montant (DH)"]
    rows += [f"{n} | 1 | {p:.2f} | {p:.2f}" for n, p in lines]
    rows += [f"Total HT : {ht:.2f}", f"TVA 20 % : {ht * 0.2:.2f}", f"Montant total TTC : {ttc:.2f} DH"]
    write_pdf(path, rows)


def photo_pools() -> dict[str, list[str]]:
    """zone -> photo files, in a fixed order. A separate generator keeps the claims themselves
    (people, amounts, scenarios) identical to the drawings-only version."""
    manifest = PHOTOS / "manifest.json"
    if not manifest.exists():
        return {}
    pools: dict[str, list[str]] = {}
    for name, info in sorted(json.loads(manifest.read_text("utf-8")).items()):
        pools.setdefault(info["zone"], []).append(name)
    prnd = random.Random(7)
    for names in pools.values():
        prnd.shuffle(names)
    return pools


def build() -> list[dict]:
    rnd = random.Random(2026)
    pools = photo_pools()
    plan = [s for s, n in SCENARIOS for _ in range(n)]
    assert len(plan) == N, len(plan)
    rnd.shuffle(plan)
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)
    index = []
    for i, scenario in enumerate(plan, 1):
        cid = f"SIN-2026-{4100 + i:05d}"
        folder = OUT / cid.lower()
        folder.mkdir()
        city, street = rnd.choice(CITIES), rnd.choice(STREETS)
        name = f"{rnd.choice(FIRST)} {rnd.choice(LAST)}"
        model, plate_txt, garage = rnd.choice(MODELS), plate(rnd), rnd.choice(GARAGES)
        zone = rnd.choice(list(ZONES))
        view, label, overlay, lines, zone_txt = ZONES[zone]
        if scenario == "clean_minor":
            lines = lines[:1]
        received = TODAY - timedelta(days=rnd.randint(0, 34), hours=rnd.randint(0, 9))
        incident = received - timedelta(days=rnd.randint(1, 6))
        if scenario == "late":
            incident = received - timedelta(days=rnd.randint(45, 70))
        if scenario == "out_of_period":
            incident = date(2025, 12, rnd.randint(5, 28))
        qdate = incident + timedelta(days=rnd.randint(1, 4))
        if scenario == "quote_before":
            qdate = incident - timedelta(days=rnd.randint(3, 9))
        ht = sum(p for _, p in lines)
        ttc = round(ht * 1.2, 2)
        declared = ttc
        if scenario == "inflated":
            declared = round(ttc * rnd.choice([2.2, 2.6, 3.1]), -1)
        deductible = rnd.choice([500, 1000, 1500])
        attachments = []
        incident_type = "collision"
        description = DESCRIPTIONS[zone].format(street=street, city=city)

        if scenario == "glass":
            incident_type, description = "glass", f"Pare-brise fissuré par un projectile sur la {street}, {city}."
            view, label, overlay, zone_txt = "front", "windshield crack", (470, 200, 260, 70), "pare-brise"
            lines, ht = [("Pare-brise", 2800), ("Pose et joint", 600)], 3400
            ttc = declared = round(ht * 1.2, 2)
        if scenario == "theft":
            incident_type, description = "theft", f"Véhicule volé pendant la nuit, {street}, {city}. Plainte déposée."

        photo_zone = zone
        if scenario == "zone_mismatch":  # declares one side, photo and quote show another
            photo_zone = "rear" if zone == "front" else "front"
            view, label, overlay, lines, zone_txt = ZONES[photo_zone]
            ht = sum(p for _, p in lines)
            ttc = declared = round(ht * 1.2, 2)

        if scenario not in ("theft", "missing_photo"):
            photo = folder / f"photo_{view}.svg"
            if scenario == "corrupted_photo":
                photo = folder / "photo_avant.jpg"
                photo.write_bytes(b"\xff\xd8\xff\xe0" + bytes(rnd.randrange(256) for _ in range(900)))
            elif scenario != "glass" and pools.get(photo_zone):
                photo = folder / f"photo_{'avant' if photo_zone == 'front' else 'arriere'}.jpg"
                shutil.copyfile(PHOTOS / pools[photo_zone].pop(0), photo)
            else:  # no real photo for this zone (side, glass) or none left: a drawing
                title = f"Synthetic vehicle photo - {label} damage"
                photo.write_text(svg_vehicle(view, title, f"Damage zone: {label}", overlay), "utf-8")
            attachments.append({"type": "image", "path": photo.name})
        if scenario not in ("theft", "missing_quote"):
            quote_plate = plate(rnd) if scenario == "plate_mismatch" else plate_txt
            quote_pdf(folder / "devis.pdf", garage, city, f"DV-{rnd.randint(1000, 9999)}", qdate, model,
                      quote_plate, zone_txt, lines)
            attachments.append({"type": "pdf", "path": "devis.pdf"})

        handled = None
        if scenario in ("missing_quote", "clean_minor") and rnd.random() < 0.5:
            handled = {"action": "request_documents", "reviewer": rnd.choice(HANDLERS),
                       "comment": "Devis demandé à l'assuré par téléphone." if scenario == "missing_quote"
                       else "Photo complémentaire demandée."}
        elif scenario == "clean" and rnd.random() < 0.15:
            handled = {"action": "approve", "reviewer": rnd.choice(HANDLERS), "comment": "Pièces vérifiées."}

        data = {
            "claim_id": cid, "domain": "auto",
            "policy": {"policy_id": f"POL-AUTO-{rnd.randint(200000, 899999)}",
                       "coverage": ["collision_damage"] if scenario != "glass" else ["collision_damage"],
                       "deductible_eur": deductible, "effective_from": "2026-01-01", "effective_to": "2026-12-31"},
            "vehicle": {"plate": plate_txt, "model": model},
            "incident": {"date": incident.isoformat(), "type": incident_type, "location": f"{street}, {city}",
                         "description": description, "damaged_area": zone_txt if scenario != "zone_mismatch"
                         else ZONES[zone][4], "estimated_amount_eur": declared},
            "attachments": attachments,
            "declared_at": datetime(received.year, received.month, received.day, 9 + rnd.randint(0, 8),
                                    rnd.randint(0, 59), tzinfo=timezone.utc).isoformat().replace("+00:00", "Z"),
            "meta": {"policyholder": name, "city": city, "garage": garage, "channel": rnd.choice(CHANNELS),
                     "fictional": True},
        }
        if scenario == "zone_mismatch":
            data["incident"]["description"] = DESCRIPTIONS[zone].format(street=street, city=city)
        (folder / "claim.json").write_text(json.dumps(data, ensure_ascii=False, indent=2), "utf-8")
        index.append({"claim_id": cid, "folder": folder.name, "scenario": scenario, "received_at": data["declared_at"],
                      "handled": handled})
    (OUT / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=2), "utf-8")
    (OUT / "README.md").write_text(
        "# Portefeuille de démonstration (60 dossiers fictifs)\n\n"
        "Généré par `python scripts/build_portfolio.py` (graine fixe). Sert à remplir la file de revue et le tableau "
        "de bord. Ces dossiers ne font partie d'aucun jeu d'évaluation et n'ont servi à régler aucune règle. Personnes, "
        "immatriculations, garages et montants (en DH) sont fictifs. Les photos de choc avant ou arrière sont de "
        "vraies photos de véhicules endommagés (plaques floutées, licence MIT, voir `data/photos-real/SOURCES.md`) ; "
        "les chocs latéraux et les bris de glace gardent un schéma, faute de photo réelle de ce type.\n", "utf-8")
    return index


if __name__ == "__main__":
    idx = build()
    print(f"{len(idx)} dossiers dans {OUT.relative_to(ROOT)}")
