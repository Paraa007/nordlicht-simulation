// Töne für Beamer und andere Seiten, erzeugt mit WebAudio. Keine Dateien, kein Paket.
//
//   import { klang } from '../lib/klang';
//   klang.spiele('alarm');              // einmal abspielen
//   klang.spiele('puls', { hoehe: .6 }); // Tonhöhe 0 bis 1, wo es passt
//   klang.stumm(true);                  // alles stumm; klang.stumm() fragt nur ab
//   klang.lautstaerke(.5);              // Gesamtregler 0 bis 1; klang.lautstaerke() fragt nur ab
//   klang.bereit();                     // true, sobald der Browser Ton erlaubt
//
// Browser spielen erst Ton, nachdem jemand auf der Seite geklickt oder eine Taste gedrückt hat. Diese Datei
// hängt dafür beim Laden einmal einen Listener an das Dokument (pointerdown, keydown), legt beim ersten
// Ereignis den AudioContext an und bleibt bis dahin stumm: spiele() tut dann einfach nichts.
//
// Jeder Ton hat eine Hüllkurve (weicher Anfang, weiches Ende), damit nichts knackt. Alles läuft über einen
// gemeinsamen Regler und einen sanften Begrenzer, damit viele Töne gleichzeitig nicht übersteuern.

export type KlangName =
  | 'tick' // Countdown 3, 2, 1
  | 'start' // Startsignal am Ende des Countdowns
  | 'puls' // dezenter Puls beim Tippen, { hoehe } steigt mit dem Fortschritt
  | 'meilenstein' // 25, 50, 75 Prozent
  | 'zielErreicht' // Ziel im laufenden Spiel erreicht
  | 'zeitUm' // Spielzeit vorbei
  | 'fanfare' // Ergebnis: geschafft
  | 'verfehlt' // Ergebnis: knapp verfehlt
  | 'alarm' // Phishing-Welle beginnt, höchstens 3 s
  | 'treffer' // eine rote Meldung abgewehrt, das Schild nimmt den Treffer
  | 'riss' // eine Meldung ist durchgekommen
  | 'schildHaelt' // Ergebnis: Schild gehalten
  | 'schildBricht' // Ergebnis: Schild gebrochen
  | 'ki'; // KI-Moment im Ergebnis

export interface KlangOptionen {
  /** 0 bis 1: Tonhöhe bzw. Stufe, wo der Ton das nutzt (puls, tick, meilenstein) */
  hoehe?: number;
  /** 0 bis 1: Lautstärke dieses einen Tons, Standard 1 */
  pegel?: number;
}

export interface Klang {
  spiele(name: KlangName, opt?: KlangOptionen): void;
  /** Ohne Wert: nur abfragen. Mit Wert: stumm schalten bzw. wieder laut. Gibt den neuen Zustand zurück. */
  stumm(an?: boolean): boolean;
  /** Gesamtregler 0 bis 1. Ohne Wert: nur abfragen. */
  lautstaerke(wert?: number): number;
  /** true, sobald der Browser Ton erlaubt (nach dem ersten Klick oder Tastendruck) */
  bereit(): boolean;
}

const GRUND_PEGEL = 0.55; // moderate Grundlautstärke vor dem Gesamtregler
const SPEICHER_STUMM = 'nordlicht-klang-stumm';

// Kürzester Abstand zwischen zwei gleichen Tönen in ms: schnelle Folgen werden ausgedünnt statt gestapelt
const MIN_ABSTAND: Partial<Record<KlangName, number>> = {
  puls: 110,
  treffer: 70,
  riss: 120,
  tick: 250,
  meilenstein: 300,
  alarm: 2500,
};

let ctx: AudioContext | null = null;
let regler: GainNode | null = null;
let rauschen: AudioBuffer | null = null;
let istStumm = lesStumm();
let pegel = 0.8;
const zuletzt = new Map<KlangName, number>();

function lesStumm(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(SPEICHER_STUMM) === '1';
  } catch {
    return false;
  }
}

function zielPegel(): number {
  return istStumm ? 0 : GRUND_PEGEL * pegel;
}

/** Legt den AudioContext beim ersten Klick oder Tastendruck an (Browser-Regel) und weckt ihn wieder auf. */
function freischalten(): void {
  const AC: typeof AudioContext | undefined =
    typeof window === 'undefined'
      ? undefined
      : (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
  if (!AC) return;
  if (!ctx) {
    try {
      ctx = new AC();
    } catch {
      ctx = null;
      return;
    }
    // Begrenzer gegen Übersteuern, dann der Gesamtregler
    const begrenzer = ctx.createDynamicsCompressor();
    begrenzer.threshold.value = -14;
    begrenzer.knee.value = 12;
    begrenzer.ratio.value = 6;
    begrenzer.attack.value = 0.004;
    begrenzer.release.value = 0.2;
    regler = ctx.createGain();
    regler.gain.value = zielPegel();
    regler.connect(begrenzer);
    begrenzer.connect(ctx.destination);
    // Weißes Rauschen, 1 s, für Risse, Brechen und Klicks
    rauschen = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = rauschen.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
}

// Einmal pro Seite registrieren, auch wenn das Modul (z. B. beim Neuladen im Entwicklungsserver) mehrfach lädt
if (typeof document !== 'undefined') {
  const w = window as unknown as { __nordlichtKlang?: boolean };
  if (!w.__nordlichtKlang) {
    w.__nordlichtKlang = true;
    const opt: AddEventListenerOptions = { capture: true, passive: true };
    document.addEventListener('pointerdown', freischalten, opt);
    document.addEventListener('keydown', freischalten, opt);
  }
}

// ---------- Bausteine ----------

type Welle = OscillatorType;

/**
 * Ein Ton mit Hüllkurve: in `an` Sekunden auf `spitze`, dann exponentiell auf fast 0 in `aus` Sekunden.
 * `bis` gleitet die Frequenz bis zum Ende dorthin. `filter` setzt einen Tiefpass davor.
 */
function ton(
  c: AudioContext,
  ziel: AudioNode,
  t: number,
  p: { f: number; bis?: number; welle?: Welle; spitze: number; an?: number; halt?: number; aus: number; filter?: number; filterBis?: number; verstimmt?: number },
): void {
  const o = c.createOscillator();
  o.type = p.welle ?? 'sine';
  o.frequency.setValueAtTime(p.f, t);
  if (p.verstimmt) o.detune.setValueAtTime(p.verstimmt, t);
  const an = p.an ?? 0.008;
  const halt = p.halt ?? 0;
  const ende = t + an + halt + p.aus;
  if (p.bis) o.frequency.exponentialRampToValueAtTime(Math.max(20, p.bis), ende);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(p.spitze, t + an);
  if (halt > 0) g.gain.setValueAtTime(p.spitze, t + an + halt);
  g.gain.exponentialRampToValueAtTime(0.0001, ende);
  let kette: AudioNode = o;
  if (p.filter) {
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(p.filter, t);
    if (p.filterBis) f.frequency.exponentialRampToValueAtTime(p.filterBis, ende);
    f.Q.value = 0.7;
    o.connect(f);
    kette = f;
  }
  kette.connect(g);
  g.connect(ziel);
  o.start(t);
  o.stop(ende + 0.05);
}

/** Gefiltertes Rauschen mit Hüllkurve, z. B. für Risse und Brechen */
function rausch(
  c: AudioContext,
  ziel: AudioNode,
  t: number,
  p: { typ: BiquadFilterType; f: number; bis?: number; q?: number; spitze: number; an?: number; aus: number },
): void {
  if (!rauschen) return;
  const s = c.createBufferSource();
  s.buffer = rauschen;
  s.loop = true;
  const f = c.createBiquadFilter();
  f.type = p.typ;
  f.frequency.setValueAtTime(p.f, t);
  f.Q.value = p.q ?? 1;
  const an = p.an ?? 0.004;
  const ende = t + an + p.aus;
  if (p.bis) f.frequency.exponentialRampToValueAtTime(p.bis, ende);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(p.spitze, t + an);
  g.gain.exponentialRampToValueAtTime(0.0001, ende);
  s.connect(f);
  f.connect(g);
  g.connect(ziel);
  s.start(t, Math.random() * 0.5);
  s.stop(ende + 0.05);
}

/** Glockenton: Grundton plus unharmonische Teiltöne, klingt aus */
function glocke(c: AudioContext, ziel: AudioNode, t: number, f: number, spitze: number, aus = 0.9): void {
  ton(c, ziel, t, { f, spitze, aus });
  ton(c, ziel, t, { f: f * 2.01, spitze: spitze * 0.35, aus: aus * 0.6 });
  ton(c, ziel, t, { f: f * 3.0, spitze: spitze * 0.12, aus: aus * 0.35 });
}

/** Blechbläser-artiger Ton: Sägezahn durch einen Tiefpass, der sich kurz öffnet */
function blech(c: AudioContext, ziel: AudioNode, t: number, f: number, dauer: number, spitze: number): void {
  for (const v of [-6, 6]) {
    ton(c, ziel, t, { f, welle: 'sawtooth', spitze: spitze * 0.5, an: 0.03, halt: dauer, aus: 0.35, filter: 900, filterBis: 2600, verstimmt: v });
  }
  ton(c, ziel, t, { f, welle: 'triangle', spitze: spitze * 0.4, an: 0.02, halt: dauer, aus: 0.4 });
}

const HALBTON = (n: number) => 2 ** (n / 12);

// ---------- Die Töne ----------

const KLAENGE: Record<KlangName, (c: AudioContext, z: AudioNode, t: number, o: Required<KlangOptionen>) => void> = {
  tick(c, z, t, o) {
    // Kurzer, runder Holzton; der letzte (hoehe 1) eine Stufe höher
    const f = 660 * HALBTON(o.hoehe >= 1 ? 7 : 0);
    ton(c, z, t, { f, spitze: 0.5 * o.pegel, aus: 0.16 });
    ton(c, z, t, { f: f * 2, spitze: 0.12 * o.pegel, aus: 0.08 });
    rausch(c, z, t, { typ: 'bandpass', f: 3000, q: 2, spitze: 0.06 * o.pegel, aus: 0.03 });
  },
  start(c, z, t, o) {
    // Heller Aufstieg: Dur-Dreiklang schnell nacheinander, dann der Oktavton breit
    const g = 523.25;
    [0, 4, 7].forEach((n, i) => ton(c, z, t + i * 0.055, { f: g * HALBTON(n), welle: 'triangle', spitze: 0.32 * o.pegel, aus: 0.35 }));
    ton(c, z, t + 0.17, { f: g * 2, welle: 'triangle', spitze: 0.4 * o.pegel, an: 0.01, halt: 0.18, aus: 0.7 });
    ton(c, z, t + 0.17, { f: g * 4, spitze: 0.08 * o.pegel, an: 0.01, halt: 0.1, aus: 0.5 });
    rausch(c, z, t, { typ: 'highpass', f: 2500, bis: 8000, spitze: 0.05 * o.pegel, an: 0.05, aus: 0.4 });
  },
  puls(c, z, t, o) {
    // Weicher, kurzer Puls; zwei Oktaven Spielraum, höher mit dem Fortschritt
    const h = Math.min(1, Math.max(0, o.hoehe));
    const f = 196 * HALBTON(Math.round(h * 24));
    ton(c, z, t, { f, welle: 'triangle', spitze: 0.18 * o.pegel, an: 0.006, aus: 0.12, filter: 1600 });
    ton(c, z, t, { f: f * 2, spitze: 0.05 * o.pegel, aus: 0.07 });
  },
  meilenstein(c, z, t, o) {
    // Zwei Glockentöne aufwärts, die Stufe (hoehe) hebt beide an
    const f = 784 * HALBTON(Math.round(Math.min(1, Math.max(0, o.hoehe)) * 5));
    glocke(c, z, t, f, 0.28 * o.pegel, 0.8);
    glocke(c, z, t + 0.11, f * HALBTON(5), 0.26 * o.pegel, 1.1);
  },
  zielErreicht(c, z, t, o) {
    const g = 659.25;
    [0, 4, 7, 12].forEach((n, i) => glocke(c, z, t + i * 0.07, g * HALBTON(n), 0.22 * o.pegel, 1.3));
  },
  zeitUm(c, z, t, o) {
    // Weicher Doppelton nach unten, wie eine Pausenglocke
    glocke(c, z, t, 880, 0.3 * o.pegel, 0.9);
    glocke(c, z, t + 0.22, 659.25, 0.3 * o.pegel, 1.4);
  },
  fanfare(c, z, t, o) {
    // C-E-G, dann C breit; darunter ein tiefer Grundton
    const g = 392;
    blech(c, z, t, g, 0.08, 0.22 * o.pegel);
    blech(c, z, t + 0.14, g * HALBTON(4), 0.08, 0.22 * o.pegel);
    blech(c, z, t + 0.28, g * HALBTON(7), 0.08, 0.24 * o.pegel);
    blech(c, z, t + 0.46, g * 2, 0.7, 0.28 * o.pegel);
    blech(c, z, t + 0.46, g * HALBTON(16), 0.7, 0.16 * o.pegel);
    ton(c, z, t + 0.46, { f: g / 2, welle: 'triangle', spitze: 0.25 * o.pegel, an: 0.04, halt: 0.6, aus: 0.6 });
    glocke(c, z, t + 0.46, g * 4, 0.08 * o.pegel, 1.2);
  },
  verfehlt(c, z, t, o) {
    // Zwei weiche Töne nach unten, leicht schwebend: schade, aber nicht hämisch
    const a = 392;
    ton(c, z, t, { f: a, bis: a * HALBTON(-1), welle: 'triangle', spitze: 0.28 * o.pegel, an: 0.03, halt: 0.25, aus: 0.3, filter: 1400 });
    ton(c, z, t + 0.42, { f: a * HALBTON(-4), bis: a * HALBTON(-6), welle: 'triangle', spitze: 0.28 * o.pegel, an: 0.03, halt: 0.45, aus: 0.6, filter: 1200 });
    ton(c, z, t + 0.42, { f: a * HALBTON(-16), welle: 'sine', spitze: 0.14 * o.pegel, an: 0.05, halt: 0.4, aus: 0.6 });
  },
  alarm(c, z, t, o) {
    // Zwei Wechseltöne wie eine Sirene, gefiltert statt schrill, 2,6 s mit weichem Ein- und Ausblenden
    const dauer = 2.6;
    const ende = t + dauer;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32 * o.pegel, t + 0.08);
    g.gain.setValueAtTime(0.32 * o.pegel, ende - 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, ende);
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 2200;
    f.Q.value = 0.8;
    f.connect(g);
    g.connect(z);
    for (const [welle, teil, pegelTeil] of [['square', 1, 0.35], ['sawtooth', 1.003, 0.35], ['sine', 0.5, 0.6]] as const) {
      const osz = c.createOscillator();
      osz.type = welle;
      // Wechsel alle 0,32 s zwischen zwei Tönen, mit kurzem Gleiten
      let s = t;
      let hoch = true;
      osz.frequency.setValueAtTime(880 * teil, t);
      while (s < ende) {
        const fq = (hoch ? 880 : 660) * teil;
        osz.frequency.setTargetAtTime(fq, s, 0.02);
        s += 0.32;
        hoch = !hoch;
      }
      const tg = c.createGain();
      tg.gain.value = pegelTeil;
      osz.connect(tg);
      tg.connect(f);
      osz.start(t);
      osz.stop(ende + 0.05);
    }
  },
  treffer(c, z, t, o) {
    // Kurzes, helles "Ping" am Schild
    ton(c, z, t, { f: 1500, bis: 1100, spitze: 0.16 * o.pegel, aus: 0.12 });
    ton(c, z, t, { f: 3020, spitze: 0.04 * o.pegel, aus: 0.06 });
    rausch(c, z, t, { typ: 'bandpass', f: 5000, q: 3, spitze: 0.04 * o.pegel, aus: 0.025 });
  },
  riss(c, z, t, o) {
    // Knacken: Rauschstoß mit fallendem Band, dazu ein dumpfer Schlag
    rausch(c, z, t, { typ: 'bandpass', f: 2600, bis: 700, q: 1.5, spitze: 0.4 * o.pegel, aus: 0.22 });
    rausch(c, z, t + 0.03, { typ: 'highpass', f: 4000, spitze: 0.08 * o.pegel, aus: 0.08 });
    ton(c, z, t, { f: 140, bis: 60, spitze: 0.35 * o.pegel, aus: 0.22 });
  },
  schildHaelt(c, z, t, o) {
    // Warmer Dur-Akkord, der aufblüht, mit hellem Glanz darüber
    const g = 261.63;
    [0, 7, 12, 16, 19].forEach((n, i) =>
      ton(c, z, t + i * 0.04, { f: g * HALBTON(n), welle: i < 2 ? 'triangle' : 'sine', spitze: 0.14 * o.pegel, an: 0.25, halt: 0.5, aus: 1.2, filter: 2400 }),
    );
    glocke(c, z, t + 0.3, g * 4, 0.1 * o.pegel, 1.6);
    glocke(c, z, t + 0.45, g * HALBTON(31), 0.07 * o.pegel, 1.6);
  },
  schildBricht(c, z, t, o) {
    // Splittern, dann ein tiefer Fall in Moll
    rausch(c, z, t, { typ: 'bandpass', f: 3200, bis: 400, q: 1.2, spitze: 0.45 * o.pegel, aus: 0.6 });
    rausch(c, z, t + 0.08, { typ: 'highpass', f: 5000, spitze: 0.1 * o.pegel, aus: 0.3 });
    ton(c, z, t, { f: 180, bis: 50, spitze: 0.4 * o.pegel, aus: 0.9 });
    const g = 220;
    [0, 3, 7].forEach((n) =>
      ton(c, z, t + 0.35, { f: g * HALBTON(n), bis: g * HALBTON(n - 2), welle: 'triangle', spitze: 0.12 * o.pegel, an: 0.08, halt: 0.4, aus: 0.9, filter: 1200 }),
    );
  },
  ki(c, z, t, o) {
    // Aufsteigender, gläserner Bogen in einem Zug, am Ende ein heller Punkt
    ton(c, z, t, { f: 220, bis: 1760, spitze: 0.14 * o.pegel, an: 0.3, halt: 0.5, aus: 0.4, filter: 3000 });
    ton(c, z, t, { f: 330, bis: 2640, welle: 'triangle', spitze: 0.06 * o.pegel, an: 0.3, halt: 0.5, aus: 0.4, filter: 3000 });
    rausch(c, z, t, { typ: 'bandpass', f: 400, bis: 6000, q: 2, spitze: 0.05 * o.pegel, an: 0.6, aus: 0.6 });
    glocke(c, z, t + 1.15, 1318.5, 0.16 * o.pegel, 1.4);
    glocke(c, z, t + 1.15, 1975.5, 0.08 * o.pegel, 1.4);
  },
};

export const klang: Klang = {
  spiele(name, opt = {}) {
    if (!ctx || !regler || ctx.state !== 'running' || istStumm || pegel <= 0) return;
    const jetzt = performance.now();
    const min = MIN_ABSTAND[name] ?? 40;
    const vorher = zuletzt.get(name);
    if (vorher !== undefined && jetzt - vorher < min) return;
    zuletzt.set(name, jetzt);
    try {
      KLAENGE[name](ctx, regler, ctx.currentTime + 0.01, { hoehe: opt.hoehe ?? 0, pegel: Math.min(1, Math.max(0, opt.pegel ?? 1)) });
    } catch {
      // Ein Ton darf nie die Seite stören
    }
  },
  stumm(an) {
    if (an !== undefined) {
      istStumm = an;
      try {
        localStorage.setItem(SPEICHER_STUMM, an ? '1' : '0');
      } catch {
        // ohne Speicher gilt der Wert nur bis zum Neuladen
      }
      if (ctx && regler) regler.gain.setTargetAtTime(zielPegel(), ctx.currentTime, 0.05);
    }
    return istStumm;
  },
  lautstaerke(wert) {
    if (wert !== undefined && Number.isFinite(wert)) {
      pegel = Math.min(1, Math.max(0, wert));
      if (ctx && regler) regler.gain.setTargetAtTime(zielPegel(), ctx.currentTime, 0.05);
    }
    return pegel;
  },
  bereit() {
    return !!ctx && ctx.state === 'running';
  },
};

/** Spielt einen Ton nur einmal je Schlüssel, auch wenn eine Ansicht doppelt eingehängt wird (StrictMode, Übergänge). */
const gespielt = new Set<string>();
export function klangEinmal(schluessel: string, name: KlangName, opt?: KlangOptionen): void {
  if (gespielt.has(schluessel)) return;
  gespielt.add(schluessel);
  if (gespielt.size > 200) gespielt.delete(gespielt.values().next().value as string);
  klang.spiele(name, opt);
}
