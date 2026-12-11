// Texte und kleine Rechenhelfer für die Beamer-Ansicht
import type { PublicState, RoundView } from '@nordlicht/shared';

/** "Proberunde" oder "Runde 2 von 5" */
export function roundLabel(r: RoundView): string {
  return r.practice || r.number === null ? 'Proberunde' : `Runde ${r.number} von ${r.total}`;
}

/**
 * Adresse zum Abtippen aus der Beitritts-Adresse des QR-Codes: Rechner und Port plus "/vote",
 * ohne Protokoll, ohne Session-Code und vor allem ohne das Passwort aus "#k=". null, wenn sie nicht lesbar ist.
 */
export function typedJoinAddress(joinUrl: string | null): string | null {
  if (!joinUrl) return null;
  try {
    const u = new URL(joinUrl);
    return `${u.host}/vote`;
  } catch {
    return null;
  }
}

/**
 * @deprecated Die Proberunde hat im Diagramm keinen Achsenpunkt mehr, die Antwort ist immer false.
 * Bleibt nur für bestehende Aufrufe (Moderation, control/ControlChart.tsx).
 */
export function hasPracticeSlot(_s: PublicState): boolean {
  return false;
}

/** Prozentanzeige der Balken in voting: die Stimmen je Option (ohne Stimmen überall 0 %) */
export function visibleCounts(s: PublicState) {
  return s.votes?.counts ?? {};
}

/** Zahl der gewerteten Runden, auch in lobby und final */
export function totalRounds(s: PublicState): number {
  return s.round?.total ?? s.final?.rounds.length ?? 5;
}

/** Klasse für die Farbe einer Veränderung (Vorzeichen steht immer mit dabei) */
export function deltaClass(n: number): string {
  const r = Math.round(n);
  return r > 0 ? 'ist-plus' : r < 0 ? 'ist-minus' : 'ist-null';
}

/** Farbklasse der Kennzahl an Position i, wie im Diagramm */
export function kpiClass(i: number): string {
  return `kc-k${(i % 3) + 1}`;
}

/** Alles, was die Höhe von Frage und Ergebnis bestimmt; ändert es sich, wird die Schrift neu eingepasst */
export function textKey(s: PublicState): string {
  const r = s.round;
  if (!r) return s.phase;
  return [r.index, r.situation, r.question, ...r.options.map((o) => `${o.key}:${o.label}`)].join('|');
}
