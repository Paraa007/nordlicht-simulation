#!/usr/bin/env python3
"""Kontaktbogen für die Lippen-Sichtprüfung.

Zieht aus einem Video dicht hintereinander Einzelbilder eines Ausschnitts (Mund oder
Gesicht), setzt sie zeilenweise nebeneinander und legt unter jede Zeile die Tonhüllkurve
desselben Zeitraums. Laute Stellen sollten zu offenem Mund passen, Pausen zu geschlossenem.

Aufruf:
  kontaktbogen.py <video> <aus.jpg> --start 0 --dauer 10 --fps 5 --box x,y,w,h
                  [--kachel 240] [--spalten 10] [--titel "..."]
  kontaktbogen.py <video> --mess --box x,y,w,h
      misst je Bild, wie weit der Mund offen ist (Anteil dunkler Bildpunkte im Ausschnitt),
      und vergleicht das mit der Tonhüllkurve: Korrelation und zeitlicher Versatz.
      Grobes Maß. Bewegt die Person den Kopf stark oder ist das Bild dunkel, sagt die Zahl
      wenig; dann zählen die Kontaktbögen. Dass der Mund dem Ton um 80 bis 200 ms
      vorausgeht, ist bei echten Sprechern normal.

Braucht ffmpeg, Pillow und numpy (nichts davon wird hier installiert).
"""
import argparse
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

FF = "/opt/homebrew/bin/ffmpeg"
FP = "/opt/homebrew/bin/ffprobe"
SR = 16000


def dauer(video):
    out = subprocess.run([FP, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", video],
                         capture_output=True, text=True, check=True).stdout
    return float(out.strip())


def ton(video, start, laenge):
    raw = subprocess.run([FF, "-v", "error", "-ss", str(start), "-t", str(laenge), "-i", video, "-vn",
                          "-ac", "1", "-ar", str(SR), "-f", "s16le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0


def bilder(video, start, laenge, fps, box, breite=None, grau=False):
    x, y, w, h = box
    vf = f"fps={fps},crop={w}:{h}:{x}:{y}"
    if breite:
        hoehe = int(round(h * breite / w / 2) * 2)
        vf += f",scale={breite}:{hoehe}:flags=area"
    else:
        breite, hoehe = w, h
    pix = "gray" if grau else "rgb24"
    kan = 1 if grau else 3
    raw = subprocess.run([FF, "-v", "error", "-ss", str(start), "-t", str(laenge), "-i", video, "-an",
                          "-vf", vf, "-pix_fmt", pix, "-f", "rawvideo", "-"], capture_output=True, check=True).stdout
    n = len(raw) // (breite * hoehe * kan)
    form = (n, hoehe, breite) if grau else (n, hoehe, breite, 3)
    return np.frombuffer(raw[: n * breite * hoehe * kan], dtype=np.uint8).reshape(form)


def huelle(sig, fenster):
    n = len(sig) // fenster
    if n == 0:
        return np.zeros(1)
    return np.sqrt((sig[: n * fenster].reshape(n, fenster) ** 2).mean(axis=1))


def schrift(groesse):
    for pfad in ("/System/Library/Fonts/Helvetica.ttc", "/System/Library/Fonts/Supplemental/Arial.ttf"):
        try:
            return ImageFont.truetype(pfad, groesse)
        except OSError:
            continue
    return ImageFont.load_default()


def bogen(a):
    box = [int(v) for v in a.box.split(",")]
    gesamt = dauer(a.video)
    laenge = min(a.dauer, gesamt - a.start)
    fr = bilder(a.video, a.start, laenge, a.fps, box, a.kachel)
    sig = ton(a.video, a.start, laenge)
    n, kh, kw = fr.shape[0], fr.shape[1], fr.shape[2]
    spalten = a.spalten
    zeilen = (n + spalten - 1) // spalten
    wellenh = 46
    kopf = 30
    breite = spalten * kw
    blatt = Image.new("RGB", (breite, kopf + zeilen * (kh + wellenh)), (16, 18, 24))
    z = ImageDraw.Draw(blatt)
    f1, f2 = schrift(18), schrift(15)
    z.text((6, 5), f"{a.titel or a.video.split('/')[-1]}   {a.start:.1f} bis {a.start + laenge:.1f} s   {a.fps} Bilder/s   "
                    f"unten: Lautstärke (hoch = laut)", fill=(235, 235, 235), font=f1)
    spitze = max(float(np.abs(sig).max()) if len(sig) else 0.0, 1e-4)
    px_je_s = kw * a.fps
    for i in range(n):
        r, c = divmod(i, spalten)
        y0 = kopf + r * (kh + wellenh)
        blatt.paste(Image.fromarray(fr[i]), (c * kw, y0))
        t = a.start + i / a.fps
        z.rectangle((c * kw, y0, c * kw + 58, y0 + 19), fill=(0, 0, 0))
        z.text((c * kw + 3, y0 + 1), f"{t:5.2f}", fill=(255, 235, 120), font=f2)
    env = huelle(sig, SR // 200)  # 5 ms
    env = env / max(env.max(), 1e-4)
    for r in range(zeilen):
        y0 = kopf + r * (kh + wellenh) + kh
        z.rectangle((0, y0, breite, y0 + wellenh - 1), fill=(8, 10, 14))
        t0 = r * spalten / a.fps
        for px in range(breite):
            # Kachel i zeigt den Zeitpunkt i/fps; die Welle läuft so, dass der Zeitpunkt
            # der Kachel in ihrer Mitte liegt.
            t = t0 + (px - kw / 2) / px_je_s
            k = int(t * 200)
            if 0 <= k < len(env):
                hh = int(env[k] ** 0.6 * (wellenh - 6))
                z.line((px, y0 + wellenh - 3 - hh, px, y0 + wellenh - 3), fill=(125, 240, 181))
        for c in range(spalten):
            z.line((c * kw + kw // 2, y0, c * kw + kw // 2, y0 + 5), fill=(255, 235, 120))
    blatt.save(a.aus, quality=88)
    print(f"{a.aus}: {n} Bilder, {zeilen} Zeilen, Spitze {20 * np.log10(spitze):.1f} dBFS")


def mess(a):
    box = [int(v) for v in a.box.split(",")]
    gesamt = dauer(a.video)
    fps = 25
    fr = bilder(a.video, 0, gesamt, fps, box, 96, grau=True).astype(np.float32)
    sig = ton(a.video, 0, gesamt)
    env = huelle(sig, SR // fps)
    n = min(len(fr), len(env))
    fr, env = fr[:n], env[:n]
    # Mundöffnung: Anteil der Bildpunkte, die deutlich dunkler sind als die Haut ringsum
    haut = np.median(fr.reshape(n, -1), axis=1)[:, None, None]
    offen = (fr < haut * 0.55).mean(axis=(1, 2))
    # Bewegung: mittlere Änderung zum Vorbild
    beweg = np.concatenate([[0], np.abs(np.diff(fr, axis=0)).mean(axis=(1, 2))])
    laut = env > max(env.max() * 0.08, 1e-3)

    def korr(x, y):
        x = x - x.mean(); y = y - y.mean()
        d = np.sqrt((x ** 2).sum() * (y ** 2).sum())
        return float((x * y).sum() / d) if d > 0 else 0.0

    glatt = np.convolve(env, np.ones(3) / 3, mode="same")
    beste = max(((korr(offen[max(0, v):n + min(0, v)], glatt[max(0, -v):n - max(0, v)]), v) for v in range(-12, 13)))
    print(f"Bilder {n}, Sprechanteil {laut.mean():.0%}")
    print(f"Mund offen (Anteil dunkel): in Sprechphasen {offen[laut].mean():.4f}, in Pausen {offen[~laut].mean():.4f}")
    print(f"Bewegung im Ausschnitt: in Sprechphasen {beweg[laut].mean():.2f}, in Pausen {beweg[~laut].mean():.2f}")
    print(f"Korrelation Mundöffnung/Lautstärke ohne Versatz {korr(offen, glatt):.2f}; "
          f"beste {beste[0]:.2f} bei Versatz {beste[1]} Bildern ({beste[1] * 40} ms, positiv = Bild nach Ton)")
    # Zweiter Blick ohne Helligkeitsschwelle: Bewegung im Ausschnitt gegen Lautstärke.
    # Taugt auch bei dunklem Bild, wo der Anteil dunkler Bildpunkte nichts mehr aussagt.
    bg = np.convolve(beweg, np.ones(5) / 5, mode="same")
    lg = np.convolve(env, np.ones(5) / 5, mode="same")
    beste2 = max(((korr(bg[max(0, v):n + min(0, v)], lg[max(0, -v):n - max(0, v)]), v) for v in range(-12, 13)))
    print(f"Korrelation Bewegung/Lautstärke ohne Versatz {korr(bg, lg):.2f}; "
          f"beste {beste2[0]:.2f} bei Versatz {beste2[1]} Bildern ({beste2[1] * 40} ms)")
    # längster Abschnitt ohne Bewegung (eingefroren?)
    still = beweg < 0.15
    lauf = best = 0
    for s in still[1:]:
        lauf = lauf + 1 if s else 0
        best = max(best, lauf)
    print(f"Längster Abschnitt ohne Bewegung im Ausschnitt: {best / fps:.2f} s")


p = argparse.ArgumentParser()
p.add_argument("video")
p.add_argument("aus", nargs="?")
p.add_argument("--start", type=float, default=0)
p.add_argument("--dauer", type=float, default=10)
p.add_argument("--fps", type=int, default=5)
p.add_argument("--box", required=True)
p.add_argument("--kachel", type=int, default=240)
p.add_argument("--spalten", type=int, default=10)
p.add_argument("--titel")
p.add_argument("--mess", action="store_true")
a = p.parse_args()
if a.mess:
    mess(a)
elif a.aus:
    bogen(a)
else:
    sys.exit("Ausgabedatei fehlt.")
