// Belege-Marathon: eigener Zählerstand außerhalb von React.
// Hängt das Handy die Spielansicht neu ein (Wiederverbindung, Phasenwechsel der Hülle), zählt es am selben
// Stand weiter. Nach dem Neuladen der Seite hilft der Merker im sessionStorage, sonst gilt me.game.taps.
import { lies, schreibe } from './uhr';

export interface TapLauf {
  /** eigene Taps seit Spielstart (Gesamtstand) */
  taps: number;
  /** zuletzt an den Server geschickter Stand, -1: noch nichts */
  gesendet: number;
  /** Schlussmeldung bei endsAt schon raus */
  schlussGesendet: boolean;
}

interface Merker { startsAt: number; taps: number }

const laeufe = new Map<string, TapLauf>();
const speicherKey = (code: string, index: number) => `nordlicht-taps-${code}-${index}`;

/** Lauf eines Spiels holen oder anlegen. Ein neuer Start (anderes startsAt) beginnt bei 0. */
export function tapLauf(code: string, index: number, startsAt: number): TapLauf {
  const key = `${code}|${index}|${startsAt}`;
  let lauf = laeufe.get(key);
  if (!lauf) {
    const m = lies<Merker>(speicherKey(code, index));
    lauf = { taps: m && m.startsAt === startsAt ? m.taps : 0, gesendet: -1, schlussGesendet: false };
    // Andere Läufe derselben Runde sind vorbei (Spiel wurde neu gestartet)
    for (const k of laeufe.keys()) if (k.startsWith(`${code}|${index}|`)) laeufe.delete(k);
    laeufe.set(key, lauf);
  }
  return lauf;
}

/** Stand für ein Neuladen merken (wird mit jeder Sendung geschrieben, nicht bei jedem Tipp) */
export function merkeTaps(code: string, index: number, startsAt: number, taps: number): void {
  schreibe(speicherKey(code, index), { startsAt, taps } satisfies Merker);
}
