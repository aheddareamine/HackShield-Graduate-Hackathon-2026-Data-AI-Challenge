"""Record the VeriClaim demo video.

Plays docs/demo/slides.html (problem, architecture, guarantees, results), then drives
the real app on http://127.0.0.1:8080 with a visible cursor and French captions:
Accueil -> Dossiers -> a fraud-review claim (issues, documents, review steps,
decision) -> two new claims analysed live by the pipeline -> Fiabilité -> demo
mode and technical view -> project report.

Needs: the server running on :8080 with its 60-claim portfolio loaded, and
`pip install playwright imageio-ffmpeg` (a Chromium from `playwright install`).

    python docs/demo/record_demo.py [out.mp4]
"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import imageio_ffmpeg
from playwright.sync_api import Page, sync_playwright

APP = "http://127.0.0.1:8080/"
HERE = Path(__file__).resolve().parent
SLIDES = (HERE / "slides.html").as_uri()
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "vericlaim-demo.mp4"
W, H = 1600, 900

# Caption bar and a drawn cursor (headless Chromium does not paint the real one).
OVERLAY = r"""
(() => {
  const boot = () => {
    if (document.getElementById('__cap')) return
    const cap = document.createElement('div'); cap.id = '__cap'
    cap.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);max-width:820px;z-index:2147483646;'
      + 'background:rgba(4,23,61,.92);color:#fff;font:600 19px/1.45 Arial,Helvetica,sans-serif;padding:12px 22px;border-radius:12px;'
      + 'box-shadow:0 10px 30px rgba(4,23,61,.35);text-align:center;opacity:0;transition:opacity 300ms ease;pointer-events:none'
    document.body.appendChild(cap)
    const cur = document.createElement('div'); cur.id = '__cur'
    cur.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M4 2l15 9.5-6.6 1.4L16.5 21l-3 1.4-4-8.1L4 19z" fill="#141B2D" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>'
    cur.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transform:translate(-100px,-100px)'
    document.body.appendChild(cur)
    const ring = document.createElement('div')
    ring.style.cssText = 'position:fixed;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;border:3px solid #D70F15;z-index:2147483646;pointer-events:none;opacity:0'
    document.body.appendChild(ring)
    addEventListener('mousemove', e => { cur.style.transform = `translate(${e.clientX - 3}px, ${e.clientY - 2}px)` }, true)
    addEventListener('mousedown', e => {
      ring.style.left = e.clientX + 'px'; ring.style.top = e.clientY + 'px'
      ring.animate([{ opacity: .9, transform: 'scale(.4)' }, { opacity: 0, transform: 'scale(1.4)' }], { duration: 450, easing: 'ease-out' })
    }, true)
    window.__cap = (t) => { cap.textContent = t || ''; cap.style.opacity = t ? 1 : 0 }
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', boot); else boot()
})()
"""


class Demo:
    def __init__(self, page: Page):
        self.p = page
        self.x, self.y = W / 2, H / 2

    def wait(self, s: float):
        self.p.wait_for_timeout(int(s * 1000))

    def cap(self, text: str, hold: float = 0):
        self.p.evaluate("t => window.__cap && window.__cap(t)", text)
        if hold:
            self.wait(hold)

    def move(self, x: float, y: float, steps: int = 28):
        self.p.mouse.move(x, y, steps=steps)
        self.x, self.y = x, y

    def to(self, loc, dx: float = 0.5, dy: float = 0.5):
        loc.scroll_into_view_if_needed()
        b = loc.bounding_box()
        self.move(b["x"] + b["width"] * dx, b["y"] + b["height"] * dy)
        return loc

    def click(self, loc, pause: float = 0.5):
        self.to(loc)
        self.wait(0.25)
        self.p.mouse.down(); self.p.mouse.up()
        self.wait(pause)

    def scroll(self, dy: int, steps: int = 12, scroller=None):
        if scroller is not None:
            self.to(scroller)
        for _ in range(steps):
            self.p.mouse.wheel(0, dy / steps)
            self.wait(0.035)
        self.wait(0.4)


def slides(d: Demo):
    p = d.p
    p.goto(SLIDES)
    p.evaluate("show(0)")
    d.wait(5)
    timings = {1: (1.3, 5), 2: (2.3, 7), 3: (3.2, 4), 4: (2.5, 8), 5: (1.4, 9)}
    for i in range(1, 6):
        p.evaluate(f"show({i}); reveal({i}, 0)")
        d.wait(1.2)
        step, hold = timings[i]
        for k in range(1, p.evaluate(f"count({i})") + 1):
            p.evaluate(f"reveal({i}, {k})")
            d.wait(step)
        d.wait(hold)
    p.evaluate("show(6)")
    d.wait(4)


def app(d: Demo):
    p = d.p
    p.goto(APP + "#/")
    p.wait_for_selector("text=Votre file")
    d.wait(1.5)
    d.cap("Accueil : le point du jour, calculé à partir des 60 dossiers analysés au démarrage.", 4.5)
    d.to(p.locator("a.card").first)
    d.cap("La file de travail : revue fraude, pièces manquantes, à décider. Le plus ancien d’abord.", 4.5)
    d.scroll(520)
    d.cap("Les cinq dossiers les plus urgents, avec leur motif en une ligne.", 4.5)
    d.scroll(-520)

    # Dossiers
    d.cap("Tous les dossiers, groupés et triés.", 0)
    d.click(p.get_by_role("link", name="Dossiers", exact=True), 2.5)
    d.click(p.get_by_role("tab", name="Réglés automatiquement"), 2)
    d.click(p.get_by_role("tab", name="À traiter"), 1)
    search = p.get_by_placeholder("N° de dossier, nom, immatriculation, ville")
    d.click(search, 0.2)
    d.cap("Recherche par numéro, nom, plaque ou ville.", 0)
    search.press_sequentially("Meknès", delay=90)
    d.wait(2.5)
    search.fill("")
    d.wait(0.8)

    # The claim page
    d.click(p.get_by_role("link", name="Accueil", exact=True), 1.5)
    d.cap("« Commencer » ouvre le dossier le plus urgent.", 0)
    d.click(p.get_by_role("button", name="Commencer"), 0)
    p.wait_for_selector("#h-track")
    d.wait(1.5)
    d.cap("Revue fraude : VeriClaim ne tranche pas seul quand les pièces se contredisent.", 5)
    d.to(p.locator("text=Indemnité proposée").first)
    d.cap("Indemnité, fiabilité de l’analyse (seuil automatique à 70 %), risque de fraude.", 5)
    d.to(p.locator("#h-issues"))
    d.scroll(300)
    d.cap("À traiter : chaque contradiction, ce qu’il faut faire, et les pièces qui la prouvent.", 5)
    chip = p.locator("section[aria-labelledby='h-issues'] button", has_text="devis.pdf").first
    d.cap("Un clic sur une source ouvre la pièce à droite.", 0)
    d.click(chip, 3)
    d.cap("La largeur se règle en glissant la barre centrale.", 0)
    bar = p.get_by_role("separator")
    b = bar.bounding_box()
    d.move(b["x"] + b["width"] / 2, H / 2)
    p.mouse.down()
    d.move(b["x"] - 330, H / 2, steps=40)
    p.mouse.up()
    d.wait(2.5)
    p.mouse.down()
    d.move(b["x"] + b["width"] / 2, H / 2, steps=40)
    p.mouse.up()
    d.wait(1)

    # Review steps
    d.to(p.locator("#h-track"))
    d.scroll(380)
    d.cap("Le parcours de vérification : le raisonnement, puis six étapes, chacune reliée à sa pièce.", 5)
    d.click(p.get_by_role("button", name="Commencer la vérification →"), 0)
    captions = [
        "1 · Pièces reçues : les pièces exigées par la clause C-03 sont-elles là ?",
        "2 · Déclaration : ce que l’assuré a déclaré, lu champ par champ.",
        "3 · Contrat : période, garantie, franchise et clauses appliquées.",
        "4 · Photos : la photo ne montre pas la zone déclarée.",
        "5 · Devis : le devis répare une autre zone que celle déclarée.",
        "6 · Cohérence : deux contradictions majeures. Un signal n’est pas une preuve de fraude.",
    ]
    for k, c in enumerate(captions):
        d.cap(c, 3.8)
        if k < len(captions) - 1:
            d.click(p.get_by_role("button", name="Suivante →"), 0.2)

    # Decision
    d.to(p.locator("#h-dec"))
    d.scroll(-500)
    d.cap("La décision reste humaine : ici, transmettre à la cellule fraude.", 3.5)
    d.click(p.get_by_role("button", name="Confirmer la transmission"), 0)
    d.cap("Décision enregistrée et signée : le dossier suivant de la file s’ouvre.", 4.5)

    # Live analyses
    d.cap("Nouveau dossier : déposer des pièces, ou partir d’un exemple.", 0)
    d.click(p.get_by_role("link", name="Nouveau dossier", exact=True), 3)
    d.cap("Un dossier réel : formulaire, 2 vraies photos, devis PDF, déclaration orale. Analyse en direct.", 0)
    d.click(p.locator("button", has_text="CLM-KIT-001"), 0)
    p.wait_for_url("**/#/dossier/**", timeout=60000)
    p.wait_for_selector("#h-track")
    d.wait(1.5)
    d.cap("Tout concorde : couvert, 3 780 DH après franchise, réglé automatiquement.", 5)
    d.to(p.locator("figure img").first)
    d.cap("Sur les vraies photos, les modèles de vision localisent les dommages.", 3)
    d.click(p.get_by_role("button", name="Plein écran", exact=True), 3.5)
    p.keyboard.press("Escape")
    d.wait(1)
    d.to(p.locator("#h-track"))
    d.scroll(380)
    d.cap("Le raisonnement : chaque constat cite ses sources, et le calcul de l’indemnité est visible.", 6)

    d.click(p.get_by_role("link", name="Nouveau dossier", exact=True), 1.5)
    d.cap("Le même dossier, falsifié : devis antérieur, autre plaque, zone arrière, total faux.", 0)
    d.click(p.locator("button", has_text="CLM-KIT-002"), 0)
    p.wait_for_url("**/#/dossier/**", timeout=60000)
    p.wait_for_selector("#h-track")
    d.wait(1.5)
    d.cap("Les contradictions sont repérées et le dossier part en revue fraude.", 4.5)
    d.to(p.locator("#h-issues"))
    d.scroll(320)
    d.cap("Chacune est expliquée, avec l’action attendue du gestionnaire.", 5)

    # Reliability
    d.cap("Fiabilité : les mesures réelles, sur un jeu de test jamais utilisé pour régler les règles.", 0)
    d.click(p.get_by_role("link", name="Fiabilité", exact=True), 6)

    # Demo mode
    d.cap("Le bouton Démo affiche les couches techniques : scores, identifiants de preuves, trace.", 0)
    d.click(p.get_by_role("button", name="Démo", exact=True), 1.5)
    p.goto(APP + "#/dossiers")
    p.wait_for_selector("text=Revue fraude")
    d.wait(1)
    d.click(p.locator("a[role='row']").first, 2)
    d.click(p.get_by_role("link", name="Vue technique").first, 2.5)
    d.cap("La vue technique : la sortie de chaque spécialiste, les preuves et la trace complète.", 0)
    d.scroll(700)
    d.wait(3)
    d.click(p.get_by_role("button", name="Quitter le mode démo"), 1)

    d.cap("Le rapport du projet est intégré à l’application.", 0)
    d.click(p.get_by_role("link", name="Rapport du projet", exact=True), 5)
    d.cap("", 0)


def main():
    tmp = Path(tempfile.mkdtemp())
    with sync_playwright() as pw:
        exe = os.environ.get("CHROME")  # optional: a specific Chromium binary
        browser = pw.chromium.launch(args=["--no-sandbox"], **({"executable_path": exe} if exe else {}))
        ctx = browser.new_context(viewport={"width": W, "height": H}, record_video_dir=str(tmp),
                                  record_video_size={"width": W, "height": H}, locale="fr-FR")
        ctx.add_init_script(OVERLAY)
        page = ctx.new_page()
        d = Demo(page)
        slides(d)
        app(d)
        page.goto(SLIDES)
        page.evaluate("show(0)")
        d.wait(4)
        video = page.video.path()
        ctx.close()
        browser.close()
    ff = imageio_ffmpeg.get_ffmpeg_exe()
    subprocess.run([ff, "-y", "-loglevel", "error", "-i", str(video), "-vf", "scale=1920:1080:flags=lanczos,fps=30",
                    "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(OUT)], check=True)
    shutil.rmtree(tmp, ignore_errors=True)
    print(OUT)


if __name__ == "__main__":
    main()
