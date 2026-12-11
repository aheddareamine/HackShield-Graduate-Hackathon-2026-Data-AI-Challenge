"""Record the VeriClaim demo video.

Plays docs/demo/slides.html (problem, architecture, guarantees, results), then drives
the real app on http://127.0.0.1:8080 with a visible cursor and French captions:
Accueil -> Dossiers -> a fraud-review claim (issues, documents, review steps,
decision) -> a falsified claim analysed live by the pipeline -> Dossiers -> Fiabilité
-> demo mode and technical view. About two minutes in all.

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

    def move(self, x: float, y: float, steps: int = 18):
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
    """About 45 seconds: problem, pipeline, guarantees, routing, results."""
    p = d.p
    p.goto(SLIDES)
    p.evaluate("show(0)")
    d.wait(3)
    timings = {1: (0.7, 3), 2: (1.1, 4.5), 3: (1.0, 4), 4: (1.0, 4), 5: (0.6, 5)}
    for i in range(1, 6):
        p.evaluate(f"show({i}); reveal({i}, 0)")
        d.wait(0.7)
        step, hold = timings[i]
        for k in range(1, p.evaluate(f"count({i})") + 1):
            p.evaluate(f"reveal({i}, {k})")
            d.wait(step)
        d.wait(hold)
    p.evaluate("show(6)")
    d.wait(2)


def app(d: Demo):
    """About 75 seconds of the normal workflow, at a human pace."""
    p = d.p
    p.goto(APP + "#/")
    p.wait_for_selector("text=Votre file")
    d.cap("Accueil : la file du jour, le plus urgent d’abord.", 2.5)

    # A fraud-review claim, end to end
    d.click(p.get_by_role("button", name="Commencer"), 0)
    p.wait_for_selector("#h-track")
    d.cap("Revue fraude : les pièces se contredisent, VeriClaim ne tranche pas seul.", 3)
    d.to(p.locator("#h-issues"))
    d.scroll(320)
    d.cap("Chaque contradiction, l’action à faire et ses sources.", 2)
    d.click(p.locator("section[aria-labelledby='h-issues'] button", has_text="devis.pdf").first, 0)
    d.cap("Un clic ouvre la pièce : le devis réel, à côté.", 3)
    d.to(p.locator("#h-track"))
    d.scroll(380)
    d.cap("Six étapes de vérification, chacune reliée à sa pièce.", 0)
    d.click(p.get_by_role("button", name="Commencer la vérification →"), 1.2)
    for _ in range(5):
        d.click(p.get_by_role("button", name="Suivante →"), 1.1)
    d.to(p.locator("#h-dec"))
    d.scroll(-450)
    d.cap("La décision reste humaine.", 0)
    d.click(p.get_by_role("button", name="Confirmer la transmission"), 0)
    d.cap("Enregistrée et signée : le dossier suivant s’ouvre.", 2.5)

    # A new claim analysed live
    d.click(p.locator("header").get_by_role("link", name="Nouveau dossier", exact=True), 1)
    d.cap("Nouveau dossier falsifié : vraies photos, devis PDF, déclaration orale. Analyse en direct.", 0)
    d.click(p.locator("button", has_text="CLM-KIT-002"), 0)
    p.wait_for_url("**/#/dossier/**", timeout=60000)
    p.wait_for_selector("#h-track")
    d.cap("Contradictions repérées, dossier envoyé en revue fraude.", 3)
    d.to(p.locator("#h-issues"))
    d.scroll(320)
    d.wait(2)
    d.cap("Sur les photos, les modèles de vision localisent les dommages.", 0)
    d.click(p.get_by_role("button", name="Plein écran", exact=True), 2.2)
    p.keyboard.press("Escape")
    d.wait(0.5)

    # Queue, reliability, technical layer
    d.cap("Tous les dossiers, groupés et cherchables.", 0)
    d.click(p.locator("header").get_by_role("link", name="Dossiers", exact=True), 1.5)
    d.click(p.get_by_role("tab", name="Réglés automatiquement"), 1.5)
    d.cap("Fiabilité : les mesures réelles du jeu de test.", 0)
    d.click(p.locator("header").get_by_role("link", name="Fiabilité", exact=True), 3)
    d.cap("Le mode Démo montre la trace technique de chaque dossier.", 0)
    d.click(p.get_by_role("button", name="Démo", exact=True), 0.5)
    p.goto(APP + "#/dossiers")
    p.wait_for_selector("a[role='row']")
    d.click(p.locator("a[role='row']").first, 1)
    d.click(p.get_by_role("link", name="Vue technique").first, 1.5)
    d.scroll(600)
    d.wait(1.5)
    d.click(p.get_by_role("button", name="Quitter le mode démo"), 0.5)
    d.cap("", 0)


def main():
    tmp = Path(tempfile.mkdtemp())
    with sync_playwright() as pw:
        exe = os.environ.get("CHROME")  # optional: a specific Chromium binary
        # Headed when a display exists: headless Chromium has no PDF viewer, so the estimate would show blank.
        headed = bool(os.environ.get("DISPLAY"))
        browser = pw.chromium.launch(headless=not headed, args=["--no-sandbox", f"--window-size={W},{H + 140}"],
                                     **({"executable_path": exe} if exe else {}))
        ctx = browser.new_context(viewport={"width": W, "height": H}, record_video_dir=str(tmp),
                                  record_video_size={"width": W, "height": H}, locale="fr-FR")
        ctx.add_init_script(OVERLAY)
        page = ctx.new_page()
        d = Demo(page)
        slides(d)
        app(d)
        page.goto(SLIDES)
        page.evaluate("show(0)")
        d.wait(2.5)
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
