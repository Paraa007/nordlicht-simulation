// Phishing-Welle (Spezifikation 11.7): Zeitplan eines Laufs und Flugbahnen der Meldungen.
//
// Reine Funktionen ohne Abhängigkeiten (auch kein zod), damit das Handy diese Datei direkt einbinden kann.
// Der Server und die Rechenlogik in engine.ts nutzen dieselben Formeln für ihre Grenzwerte.
import type { PhishingConfig } from './protocol.js';

export type WelleArt = 'rot' | 'gruen';
/** Rand, von dem eine Meldung hereinfliegt; sie verlässt das Feld am gegenüberliegenden Rand */
export type WelleRand = 'oben' | 'unten' | 'links' | 'rechts';

export interface WelleMeldung {
  nr: number;            // Startreihenfolge 0..n−1
  art: WelleArt;
  textNr: number;        // Index in red bzw. green
  startMs: number;       // ab Beginn der Welle
  flugMs: number;        // so lange ist die Meldung im Bild
  von: WelleRand;
  a: number;             // Lage auf dem Eintrittsrand 0..1
  b: number;             // Lage auf dem Austrittsrand 0..1
  bogen: number;         // −1..1: seitliche Ausbuchtung der Bahn
  dreh: number;          // −1..1: Grundneigung
  drehZu: number;        // −1..1: Drehung während des Flugs
  ruhigX: number;        // Lage ohne Bewegung (prefers-reduced-motion), 0..1 im Feld
  ruhigY: number;
}

/** Fester Zufall (mulberry32): gleicher Startwert, gleiche Welle */
export function zufallAus(startwert: number): () => number {
  let a = startwert >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Faktor für den Abstand vor Meldung i von n: sinkt linear von 1 auf gapEndFactor (gegen Ende dichter) */
export function welleAbstandsFaktor(cfg: Pick<PhishingConfig, 'gapEndFactor'>, i: number, n: number): number {
  if (n <= 1) return 1;
  return 1 + (cfg.gapEndFactor - 1) * (Math.min(i, n - 1) / (n - 1));
}

/** Meldungen je Lauf */
export function welleAnzahl(cfg: Pick<PhishingConfig, 'redCount' | 'greenCount'>): number {
  return cfg.redCount + cfg.greenCount;
}

/** Kürzester möglicher Abstand zwischen zwei Starts (auch vor der ersten Meldung) */
export function welleMinAbstand(cfg: Pick<PhishingConfig, 'gapMinMs' | 'gapEndFactor'>): number {
  return cfg.gapMinMs * Math.min(1, cfg.gapEndFactor);
}

/**
 * Längere Wege dauern länger: Eine Meldung bleibt flugMs × Dehnung im Bild, Dehnung = Weg / (Feldbreite + Kartenbreite),
 * zwischen 1 und WELLE_DEHNUNG_MAX. So fliegen alle Meldungen gleich schnell, egal in welchem Winkel und auf welchem
 * Seitenverhältnis; die Geschwindigkeit hängt an der Feldbreite (flugMs ist die Zeit für eine waagerechte Überquerung).
 */
export const WELLE_DEHNUNG_MAX = 1.6;

/** Längste mögliche Dauer eines Laufs ab Beginn der Welle: alle Abstände am oberen Rand plus der längste Flug */
export function welleMaxMs(cfg: PhishingConfig): number {
  const n = welleAnzahl(cfg);
  let t = 0;
  for (let i = 0; i < n; i++) t += cfg.gapMaxMs * welleAbstandsFaktor(cfg, i, n);
  const flug = Math.max(cfg.redCount > 0 ? cfg.redFlightMaxMs : 0, cfg.greenCount > 0 ? cfg.greenFlightMs : 0);
  return Math.round(t + flug * WELLE_DEHNUNG_MAX);
}

/** Spätestes Ende des Laufs nach Plan (letzte Meldung verlässt das Bild, mit größter Dehnung) */
export function welleEndeMs(plan: WelleMeldung[]): number {
  return plan.reduce((m, x) => Math.max(m, x.startMs + x.flugMs * WELLE_DEHNUNG_MAX), 0);
}

/** Texte reihum aus einem gemischten Stapel, nie zweimal direkt hintereinander derselbe */
function stapel(anzahl: number, r: () => number): () => number {
  let rest: number[] = [];
  let letzt = -1;
  return () => {
    if (anzahl <= 0) return 0;
    if (!rest.length) {
      rest = Array.from({ length: anzahl }, (_, i) => i);
      for (let i = rest.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [rest[i], rest[j]] = [rest[j]!, rest[i]!];
      }
      if (rest.length > 1 && rest[rest.length - 1] === letzt) [rest[0], rest[rest.length - 1]] = [rest[rest.length - 1]!, rest[0]!];
    }
    letzt = rest.pop()!;
    return letzt;
  };
}

/** Stellen der grünen Nachrichten: nicht unter den ersten zwei, möglichst nie zwei direkt hintereinander */
function gruenStellen(n: number, gruen: number, r: () => number): Set<number> {
  const kandidaten = Array.from({ length: Math.max(0, n - 2) }, (_, i) => i + 2);
  for (let i = kandidaten.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [kandidaten[i], kandidaten[j]] = [kandidaten[j]!, kandidaten[i]!];
  }
  const stellen = new Set<number>();
  for (const k of kandidaten) {
    if (stellen.size >= gruen) break;
    if (!stellen.has(k - 1) && !stellen.has(k + 1)) stellen.add(k);
  }
  // Zu wenig Platz (sehr viele grüne): dann eben auch nebeneinander bzw. ganz vorn
  for (let k = n - 1; stellen.size < gruen && k >= 0; k--) stellen.add(k);
  return stellen;
}

const RAENDER: [WelleRand, number][] = [['oben', 0.3], ['unten', 0.3], ['links', 0.2], ['rechts', 0.2]];

/**
 * Zeitplan eines ganzen Laufs aus einem Startwert. Reihenfolge, Texte, Startzeiten, Flugzeiten und Bahnen
 * stehen damit vorab fest; gleicher Startwert, gleicher Lauf (Tests, Fotos).
 */
export function planeWelle(cfg: PhishingConfig, startwert: number): WelleMeldung[] {
  const r = zufallAus(startwert);
  const n = welleAnzahl(cfg);
  const gruen = gruenStellen(n, cfg.greenCount, r);
  const rotText = stapel(cfg.red.length, r);
  const gruenText = stapel(cfg.green.length, r);
  // Ohne Bewegung: 6 Zeilen untereinander, waagerecht frei. Die Karten sind breiter als das halbe Feld, nebeneinander
  // würden sie sich überdecken. Nie eine der zuletzt vier benutzten Zeilen, so liegen gleichzeitig sichtbare Karten
  // nicht übereinander (ab etwa 400 px Feldhöhe).
  const plaetze = 6;
  const zuletzt: number[] = [];
  const plan: WelleMeldung[] = [];
  let t = 0;
  for (let i = 0; i < n; i++) {
    t += (cfg.gapMinMs + r() * Math.max(0, cfg.gapMaxMs - cfg.gapMinMs)) * welleAbstandsFaktor(cfg, i, n);
    const art: WelleArt = gruen.has(i) ? 'gruen' : 'rot';
    let wahl = r();
    let von: WelleRand = 'oben';
    for (const [rand, anteil] of RAENDER) {
      von = rand;
      if ((wahl -= anteil) < 0) break;
    }
    const frei = Array.from({ length: plaetze }, (_, k) => k).filter((k) => !zuletzt.includes(k));
    const platz = frei[Math.floor(r() * frei.length)]!;
    zuletzt.push(platz);
    if (zuletzt.length > 4) zuletzt.shift();
    plan.push({
      nr: i,
      art,
      textNr: art === 'rot' ? rotText() : gruenText(),
      startMs: Math.round(t),
      flugMs: art === 'rot' ? Math.round(cfg.redFlightMinMs + r() * Math.max(0, cfg.redFlightMaxMs - cfg.redFlightMinMs)) : cfg.greenFlightMs,
      von,
      a: 0.06 + r() * 0.88,
      b: 0.06 + r() * 0.88,
      bogen: r() * 2 - 1,
      dreh: r() * 2 - 1,
      drehZu: r() * 2 - 1,
      ruhigX: r(),
      ruhigY: platz / (plaetze - 1),
    });
  }
  return plan;
}

/** So viele Pixel einer Meldung sind schon im Bild, wenn ihre Zeit beginnt */
export const WELLE_EINTRITT_PX = 18;
/** Größte Neigung in Grad */
export const WELLE_DREHUNG_GRAD = 9;

export interface WellePunkt { x: number; y: number; grad: number }

/**
 * Mittelpunkt und Neigung einer fliegenden Meldung. t: Anteil der Flugzeit 0..1; feld und karte in px.
 * Die Bahn läuft von einem Rand zum gegenüberliegenden, leicht gebogen. Quer zur Flugrichtung bleibt die
 * Karte ganz im Feld, damit sie immer gut zu treffen ist. Die Geschwindigkeit ergibt sich aus Bahnlänge und
 * Flugzeit und wächst damit mit der Feldgröße.
 */
export function welleBahn(
  m: Pick<WelleMeldung, 'von' | 'a' | 'b' | 'bogen' | 'dreh' | 'drehZu'>,
  t: number,
  feld: { w: number; h: number },
  karte: { w: number; h: number },
): WellePunkt {
  const { w: W, h: H } = feld;
  const { w, h } = karte;
  const senkrecht = m.von === 'oben' || m.von === 'unten';
  const quer = (anteil: number) => (senkrecht ? w / 2 + anteil * Math.max(0, W - w) : h / 2 + anteil * Math.max(0, H - h));
  const aussen = senkrecht ? h / 2 : w / 2;
  const ein = Math.min(WELLE_EINTRITT_PX, aussen);
  const lang = senkrecht ? H : W;
  const vorn = (m.von === 'oben' || m.von === 'links');
  const s0 = vorn ? -aussen + ein : lang + aussen - ein;
  const s1 = vorn ? lang + aussen : -aussen;
  const q0 = quer(m.a);
  const q1 = quer(m.b);
  // Bogen: quadratische Kurve, Kontrollpunkt seitlich der Mitte
  const ds = s1 - s0;
  const dq = q1 - q0;
  const laenge = Math.hypot(ds, dq) || 1;
  const aus = m.bogen * 0.16 * laenge;
  const sk = (s0 + s1) / 2 + (-dq / laenge) * aus;
  const qk = (q0 + q1) / 2 + (ds / laenge) * aus;
  const u = Math.min(1, Math.max(0, t));
  const k0 = (1 - u) * (1 - u);
  const k1 = 2 * (1 - u) * u;
  const k2 = u * u;
  const s = k0 * s0 + k1 * sk + k2 * s1;
  let q = k0 * q0 + k1 * qk + k2 * q1;
  q = senkrecht ? Math.min(Math.max(q, w / 2), Math.max(w / 2, W - w / 2)) : Math.min(Math.max(q, h / 2), Math.max(h / 2, H - h / 2));
  const grad = WELLE_DREHUNG_GRAD * (0.6 * m.dreh + 0.4 * m.drehZu * (2 * u - 1));
  return senkrecht ? { x: q, y: s, grad } : { x: s, y: q, grad };
}

/** Lage ohne Bewegung: Mittelpunkt im Feld, Karte ganz sichtbar */
export function welleRuhig(m: Pick<WelleMeldung, 'ruhigX' | 'ruhigY'>, feld: { w: number; h: number }, karte: { w: number; h: number }): WellePunkt {
  return {
    x: karte.w / 2 + m.ruhigX * Math.max(0, feld.w - karte.w),
    y: karte.h / 2 + m.ruhigY * Math.max(0, feld.h - karte.h),
    grad: 0,
  };
}

/** Kartengröße in px bei cardScale 1 */
export const WELLE_KARTE = { w: 176, h: 58 } as const;
export function welleKarte(cfg: Pick<PhishingConfig, 'cardScale'>): { w: number; h: number } {
  return { w: Math.round(WELLE_KARTE.w * cfg.cardScale), h: Math.round(WELLE_KARTE.h * cfg.cardScale) };
}

/** Länge der Bahn in px (Näherung über 12 Teilstücke) */
export function welleWeg(
  m: Pick<WelleMeldung, 'von' | 'a' | 'b' | 'bogen' | 'dreh' | 'drehZu'>,
  feld: { w: number; h: number },
  karte: { w: number; h: number },
): number {
  let weg = 0;
  let p = welleBahn(m, 0, feld, karte);
  for (let i = 1; i <= 12; i++) {
    const q = welleBahn(m, i / 12, feld, karte);
    weg += Math.hypot(q.x - p.x, q.y - p.y);
    p = q;
  }
  return weg;
}

/** Dehnung der Flugzeit für diese Bahn in diesem Feld (siehe WELLE_DEHNUNG_MAX) */
export function welleDehnung(
  m: Pick<WelleMeldung, 'von' | 'a' | 'b' | 'bogen' | 'dreh' | 'drehZu'>,
  feld: { w: number; h: number },
  karte: { w: number; h: number },
): number {
  const bezug = feld.w + karte.w - WELLE_EINTRITT_PX;
  if (!(bezug > 0)) return 1;
  return Math.min(WELLE_DEHNUNG_MAX, Math.max(1, welleWeg(m, feld, karte) / bezug));
}
