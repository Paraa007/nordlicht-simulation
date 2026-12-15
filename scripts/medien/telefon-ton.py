#!/usr/bin/env python3
"""Erzeugt die künstlichen Telefon- und Flughafenklänge für den Anruf in R4.

Nur Standardbibliothek. Aufruf:  python3 telefon-ton.py <zielordner>
Schreibt WAV-Dateien (44,1 kHz, mono, 16 Bit):
  klingeln-roh.wav   7,0 s, zwei Doppelrufe, beginnt und endet in Stille (schleifbar)
  abheben.wav        Klick beim Annehmen auf dem Lautsprecher
  auflegen.wav       Klick und drei Besetzttöne
  gong.wav           Dreiklang-Gong einer fernen Durchsage
  halle.wav          40 s Hallenrauschen (tiefes Rauschen mit langsamer Bewegung)
"""
import math
import random
import struct
import sys
import wave

SR = 44100


def schreiben(pfad, werte):
    spitze = max(1e-9, max(abs(v) for v in werte))
    faktor = min(1.0, 0.89 / spitze)
    with wave.open(pfad, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(b"".join(struct.pack("<h", int(v * faktor * 32767)) for v in werte))


def stille(sek):
    return [0.0] * int(sek * SR)


def ruf(dauer=0.50, f1=740.0, f2=932.33, wechsel=0.0625):
    """Ein Ruf: zwei Töne (große Terz) im schnellen Wechsel, jeder Anschlag klingt
    wie eine kleine Glocke leicht ab. Wenig Obertöne, damit es klar und nicht schrill ist."""
    n = int(dauer * SR)
    out = []
    phase = 0.0
    teil = [1.0, 0.20, 0.06, 0.02]
    for i in range(n):
        t = i / SR
        seg = int(t / wechsel)
        f = f1 if seg % 2 == 0 else f2
        phase += 2 * math.pi * f / SR
        v = sum(a * math.sin((k + 1) * phase) for k, a in enumerate(teil))
        im_seg = (t - seg * wechsel) / wechsel
        anschlag = min(1.0, im_seg / 0.10) * (0.62 + 0.38 * math.exp(-im_seg * 2.4))
        huelle = min(1.0, t / 0.010, (dauer - t) / 0.070)
        out.append(v * anschlag * max(0.0, huelle))
    return out


def klingeln():
    periode = []
    periode += stille(0.10)
    periode += ruf()
    periode += stille(0.20)
    periode += ruf()
    periode += stille(3.5 - 0.10 - 0.50 * 2 - 0.20)
    return periode + periode


def klick(staerke=1.0, sek=0.012, seed=1):
    rnd = random.Random(seed)
    n = int(sek * SR)
    out = []
    y = 0.0
    for i in range(n):
        x = rnd.uniform(-1, 1)
        y = 0.6 * y + 0.4 * x
        out.append(staerke * y * math.exp(-i / (n * 0.25)))
    return out


def ton(f, sek, pegel=1.0, ein=0.01, aus=0.01):
    n = int(sek * SR)
    return [
        pegel * math.sin(2 * math.pi * f * i / SR) * max(0.0, min(1.0, (i / SR) / ein, (sek - i / SR) / aus))
        for i in range(n)
    ]


def abheben():
    return stille(0.05) + klick(1.0, 0.014, 3) + stille(0.07) + klick(0.6, 0.010, 4) + stille(0.25)


def auflegen():
    out = stille(0.04) + klick(1.0, 0.016, 5) + stille(0.05) + klick(0.5, 0.010, 6) + stille(0.45)
    for _ in range(3):
        out += ton(425.0, 0.33, 0.55) + stille(0.33)
    return out + stille(0.25)


def glocke(f, sek, pegel=1.0):
    n = int(sek * SR)
    out = []
    for i in range(n):
        t = i / SR
        v = (math.sin(2 * math.pi * f * t) + 0.35 * math.sin(2 * math.pi * 2.01 * f * t) * math.exp(-t * 3)
             + 0.15 * math.sin(2 * math.pi * 3.02 * f * t) * math.exp(-t * 6))
        out.append(pegel * v * math.exp(-t * 2.2) * min(1.0, t / 0.004))
    return out


def gong():
    laenge = int(3.2 * SR)
    out = [0.0] * laenge
    for start, f in ((0.0, 659.3), (0.55, 523.3), (1.1, 392.0)):
        g = glocke(f, 2.0)
        s = int(start * SR)
        for i, v in enumerate(g):
            if s + i < laenge:
                out[s + i] += v
    return out


def halle(sek=40.0, seed=11):
    rnd = random.Random(seed)
    n = int(sek * SR)
    out = []
    tief = 0.0
    mitte = 0.0
    for i in range(n):
        x = rnd.uniform(-1, 1)
        tief += 0.012 * (x - tief)        # tiefes Grollen der Halle
        mitte += 0.12 * (x - mitte)       # Luft und Lüftung
        t = i / SR
        bewegung = 1.0 + 0.25 * math.sin(2 * math.pi * 0.07 * t) + 0.15 * math.sin(2 * math.pi * 0.19 * t + 1.3)
        out.append((3.2 * tief + 0.35 * (mitte - tief)) * bewegung)
    return out


def main():
    ziel = sys.argv[1] if len(sys.argv) > 1 else "."
    schreiben(f"{ziel}/klingeln-roh.wav", klingeln())
    schreiben(f"{ziel}/abheben.wav", abheben())
    schreiben(f"{ziel}/auflegen.wav", auflegen())
    schreiben(f"{ziel}/gong.wav", gong())
    schreiben(f"{ziel}/halle.wav", halle())


if __name__ == "__main__":
    main()
