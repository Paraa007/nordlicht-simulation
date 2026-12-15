// Ton-Freigabe des Beamers. Browser spielen Ton erst ab, nachdem jemand die Seite einmal bedient hat
// (Klick, Taste). Die Freigabe gilt, solange die Seite offen ist; nach dem Neuladen braucht es sie wieder.
import { useSyncExternalStore } from 'react';

interface TonStand {
  /** Seite wurde bedient, Ton darf laufen */
  frei: boolean;
  /** Ein Medium wollte Ton abspielen und lief deshalb stumm */
  gesperrt: boolean;
}

function schonBedient(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  return !!ua?.hasBeenActive;
}

let stand: TonStand = { frei: schonBedient(), gesperrt: false };
const hoerer = new Set<() => void>();
let kontext: AudioContext | null = null;

function setze(neu: Partial<TonStand>) {
  const n = { ...stand, ...neu };
  if (n.frei === stand.frei && n.gesperrt === stand.gesperrt) return;
  stand = n;
  hoerer.forEach((h) => h());
}

/** Nach einer Bedienung: Ton frei, ein angehaltener Audio-Kontext läuft wieder an */
function freigeben() {
  if (kontext && kontext.state === 'suspended') void kontext.resume().catch(() => undefined);
  setze({ frei: true, gesperrt: false });
}

/** Ein Medium konnte nur stumm starten: Hinweis deutlich zeigen */
export function tonGesperrtMelden(): void {
  setze({ frei: false, gesperrt: true });
}

/** Ein Medium läuft nicht mehr stumm (z. B. angehalten): der deutliche Hinweis darf weg */
export function tonHinweisZurueck(): void {
  setze({ gesperrt: false });
}

if (typeof window !== 'undefined') {
  const beiBedienung = (e: Event) => {
    if (e instanceof KeyboardEvent) {
      const ziel = e.target as HTMLElement | null;
      const imFeld = !!ziel && (ziel.tagName === 'INPUT' || ziel.tagName === 'TEXTAREA' || ziel.isContentEditable);
      // Leertaste schaltet frei, ohne die Seite zu verschieben; andere Tasten zählen für den Browser ohnehin
      if (e.key === ' ' && !imFeld) e.preventDefault();
    }
    freigeben();
  };
  window.addEventListener('pointerdown', beiBedienung, true);
  window.addEventListener('keydown', beiBedienung, true);
}

export function useTon(): TonStand {
  return useSyncExternalStore(
    (h) => {
      hoerer.add(h);
      return () => hoerer.delete(h);
    },
    () => stand,
    () => stand,
  );
}

export function tonIstFrei(): boolean {
  return stand.frei;
}

/**
 * Ergebnis von abspielen():
 * - laeuft: spielt (bei gesperrtem Ton stumm, der Hinweis ist dann an)
 * - gesperrt: der Browser lässt ohne Bedienung gar nichts abspielen, auch nicht stumm (so bei reinem
 *   Ton: stumm darf nur ein Video ohne Bedienung starten). Der Hinweis ist an; nach dem ersten Klick neu starten.
 * - fehlt: Datei fehlt oder Format unbekannt, ersatzweise den Text zeigen
 */
export type Start = 'laeuft' | 'gesperrt' | 'fehlt';

/** Startet ein Audio- oder Video-Element. Gesperrter Ton: stumm starten und den Hinweis zeigen. */
export async function abspielen(el: HTMLMediaElement): Promise<Start> {
  el.muted = !stand.frei;
  try {
    await el.play();
    if (el.muted) tonGesperrtMelden();
    return 'laeuft';
  } catch (err) {
    const name = (err as DOMException)?.name;
    // AbortError: ein neuer Start oder ein Stopp kam dazwischen, das ist kein Fehler der Datei
    if (name === 'AbortError') return 'laeuft';
    if (name !== 'NotAllowedError') return 'fehlt';
    el.muted = true;
    try {
      await el.play();
      tonGesperrtMelden();
      return 'laeuft';
    } catch (err2) {
      if ((err2 as DOMException)?.name === 'AbortError') return 'laeuft';
      if ((err2 as DOMException)?.name !== 'NotAllowedError') return 'fehlt';
      tonGesperrtMelden();
      return 'gesperrt';
    }
  }
}

/**
 * Kurzer, leiser Benachrichtigungston (zwei weiche Töne), nur wenn der Ton frei ist.
 * Eigener kleiner Klang der Medienbühne, damit sie nicht von den Spielklängen abhängt.
 */
export function benachrichtigung(): void {
  if (!stand.frei || typeof window === 'undefined') return;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  try {
    kontext ??= new AC();
    const ctx = kontext;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    const t0 = ctx.currentTime + 0.02;
    [
      { f: 880, ab: 0 },
      { f: 1318.5, ab: 0.11 },
    ].forEach(({ f, ab }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0, t0 + ab);
      gain.gain.linearRampToValueAtTime(0.12, t0 + ab + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + ab + 0.38);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0 + ab);
      osc.stop(t0 + ab + 0.4);
    });
  } catch {
    // Ohne Audio-Kontext eben ohne Ton
  }
}
