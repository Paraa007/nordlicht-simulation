// Zeit, Bildaufbau und Formate für die Spielbilder auf dem Beamer
import { useEffect, useRef, useState } from 'react';
import { formatNumberDe, type GameLive, type GameView } from '@nordlicht/shared';

/** Liefert die geschätzte Serverzeit in ms. */
export type Uhr = () => number;

/**
 * Serverzeit aus dem Versatz beim Empfang (Spezifikation 11.8): versatz = serverNow − Date.now().
 * Gemessen wird, sobald ein neues serverNow aus state.game oder live ankommt; das jüngste gilt.
 * `jetzt` ersetzt die Uhr ganz (nur für die Vorschau mit Zeitraffer und Standbildern).
 */
export function useServerUhr(game: GameView | null, live: GameLive | null, jetzt?: Uhr): Uhr {
  const r = useRef({ g: NaN, l: NaN, versatz: 0 });
  const g = game?.serverNow;
  const l = live?.serverNow;
  // Bewusst schon beim Rendern: das erste Bild nach dem Empfang rechnet bereits mit dem neuen Versatz
  if (g !== undefined && g !== r.current.g) {
    r.current.g = g;
    r.current.versatz = g - Date.now();
  }
  if (l !== undefined && l !== r.current.l) {
    r.current.l = l;
    r.current.versatz = l - Date.now();
  }
  const extern = useRef(jetzt);
  extern.current = jetzt;
  const uhr = useRef<Uhr>(() => (extern.current ? extern.current() : Date.now() + r.current.versatz));
  return uhr.current;
}

const REDUZIERT = '(prefers-reduced-motion: reduce)';

/** true bei reduzierter Bewegung; folgt Änderungen der Systemeinstellung */
export function useRuhig(): boolean {
  const [ruhig, setRuhig] = useState(() => typeof matchMedia === 'function' && matchMedia(REDUZIERT).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const m = matchMedia(REDUZIERT);
    const f = () => setRuhig(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return ruhig;
}

/**
 * Ruft `bild` bei jedem Bildaufbau mit der Zeit seit dem letzten Bild (ms, höchstens 100) auf.
 * Läuft auch bei reduzierter Bewegung: dann zeichnet `bild` nur Zustände, ohne Übergang.
 * Ohne Bildaufbau (Tab im Hintergrund) hilft ein Takt von 250 ms aus, damit Zahlen trotzdem stimmen.
 */
export function useBildschleife(bild: (dt: number) => void): void {
  const ref = useRef(bild);
  ref.current = bild;
  useEffect(() => {
    let raf = 0;
    let zuletzt = performance.now();
    let aus = false;
    const schritt = () => {
      const t = performance.now();
      const dt = Math.min(100, Math.max(0, t - zuletzt));
      zuletzt = t;
      ref.current(dt);
    };
    const loop = () => {
      if (aus) return;
      schritt();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const takt = window.setInterval(() => {
      if (document.hidden) schritt();
    }, 250);
    return () => {
      aus = true;
      cancelAnimationFrame(raf);
      window.clearInterval(takt);
    };
  }, []);
}

/**
 * Weicher Nachlauf auf einen Zielwert, der nie zurückgeht.
 * tau ist die Zeitkonstante in ms: nach tau ist etwa 63 % der Lücke geschlossen.
 */
export function nachlauf(aktuell: number, ziel: number, dt: number, tau = 220): number {
  if (ziel <= aktuell) return aktuell;
  const neu = aktuell + (ziel - aktuell) * (1 - Math.exp(-dt / tau));
  return ziel - neu < 0.35 ? ziel : neu;
}

/** Zahl mit Tausenderpunkt: 1.500 */
export const zahl = (n: number) => formatNumberDe(n);

/** Millisekunden als Sekunden mit einer Nachkommastelle: "8,4 s" */
export function sekunden(ms: number): string {
  // Erst auf Zehntel runden: toFixed allein rundet 4,55 wegen der Binärdarstellung mal ab, mal auf
  return `${(Math.round(Math.max(0, ms) / 100) / 10).toFixed(1).replace('.', ',')} s`;
}

/** Text nur schreiben, wenn er sich ändert (spart Layout im Bildaufbau) */
export function setzeText(el: HTMLElement | SVGElement | null, text: string): void {
  if (el && el.textContent !== text) el.textContent = text;
}

/** Transform nur schreiben, wenn er sich ändert */
export function setzeTransform(el: HTMLElement | SVGElement | null, t: string): void {
  if (el && el.style.transform !== t) el.style.transform = t;
}

/** Klasse an- oder ausschalten */
export function setzeKlasse(el: Element | null, klasse: string, an: boolean): void {
  if (el && el.classList.contains(klasse) !== an) el.classList.toggle(klasse, an);
}

/** Ohne jede Bewegung zeichnen: bei reduzierter Bewegung und für Standbilder der Vorschau (data-ohne-bewegung an <html>) */
export function ohneBewegung(ruhig: boolean): boolean {
  return ruhig || document.documentElement.hasAttribute('data-ohne-bewegung');
}

/** Kurze Bewegung per Web Animations (nur transform und opacity); bei reduzierter Bewegung nichts */
export function puls(el: Element | null, frames: Keyframe[], ms: number, ruhig: boolean, easing = 'cubic-bezier(.22, 1, .36, 1)'): void {
  if (!el || ohneBewegung(ruhig) || typeof (el as HTMLElement).animate !== 'function') return;
  (el as HTMLElement).animate(frames, { duration: ms, easing });
}

/** Deterministischer Zufall (für Risse und Partikel, damit jedes Bild gleich aussieht) */
export function zufall(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Teilt eine Ankündigung wie "⚠️ SICHERHEITSALARM: Nordlicht …" in die Marke ("SICHERHEITSALARM") und den Rest.
 * Ohne solche Marke in Großbuchstaben bleibt der Text ganz.
 */
export function teileAnsage(text: string): { marke: string | null; rest: string } {
  const m = /^\s*(?:[\p{Extended_Pictographic}☀-➿]️?\s*)?([A-ZÄÖÜ0-9][A-ZÄÖÜß0-9 \-–]{3,}):\s*([\s\S]+)$/u.exec(text);
  if (!m) return { marke: null, rest: text.trim() };
  return { marke: m[1]!.trim(), rest: m[2]!.trim() };
}

/** Sätze eines Texts weglassen, die mit denselben ersten zwei Wörtern beginnen wie ein Satz der Regel (sonst stünde sie doppelt da) */
export function ohneRegel(text: string, regel: string | undefined): string {
  if (!regel) return text;
  const anfang = (s: string) => s.trim().toLocaleLowerCase('de-DE').split(/\s+/).slice(0, 2).join(' ');
  const teile = (s: string) => s.split(/(?<=[.!?])\s+/);
  const r = new Set(teile(regel).map(anfang));
  const saetze = teile(text);
  const rest = saetze.filter((s) => !r.has(anfang(s)));
  return rest.length > 0 && rest.length < saetze.length ? rest.join(' ') : text;
}

/** Vergleicht zwei Bezeichnungen ohne Groß- und Kleinschreibung, Bindestriche und Leerzeichen */
export function gleicheBezeichnung(a: string, b: string): boolean {
  const n = (s: string) => s.toLocaleLowerCase('de-DE').replace(/[^a-zäöüß0-9]/g, '');
  return n(a) === n(b);
}

/** Erste große Zahl im Text (mit Tausenderpunkt oder ab 4 Stellen), z. B. 48.000 aus der Pointe */
export function groessteZahl(text: string | undefined): number | null {
  if (!text) return null;
  let best: number | null = null;
  for (const m of text.matchAll(/\d{1,3}(?:\.\d{3})+|\d{4,}/g)) {
    const n = Number(m[0].replace(/\./g, ''));
    if (Number.isFinite(n) && (best === null || n > best)) best = n;
  }
  return best;
}
