// Texte und kleine Rechenhelfer für die Beamer-Ansicht
import type { PublicState, RoundView } from '@nordlicht/shared';

/** "Proberunde" oder "Runde 2 von 5" */
export function roundLabel(r: RoundView): string {
  return r.practice || r.number === null ? 'Proberunde' : `Runde ${r.number} von ${r.total}`;
}

/** Kurzer Status rechts in der Kopfzeile einer Runde; null, wenn es nichts zu sagen gibt */
export function roundStatus(s: PublicState): string | null {
  if (s.phase === 'voting') return 'Stimmt jetzt auf dem Handy ab';
  // closed gibt es nur bei Gleichstand oder ohne Stimme
  if (s.phase === 'closed' && !s.votes?.winner) return 'Die Moderation entscheidet';
  return null;
}

/**
 * @deprecated Die Proberunde hat im Diagramm keinen Achsenpunkt mehr, die Antwort ist immer false.
 * Bleibt nur für bestehende Aufrufe (Moderation, control/ControlChart.tsx).
 */
export function hasPracticeSlot(_s: PublicState): boolean {
  return false;
}

/** Prozentanzeige der Balken: ab voting die Stimmen je Option, im intro noch keine */
export function visibleCounts(s: PublicState) {
  return s.phase === 'intro' ? null : (s.votes?.counts ?? null);
}

/** Zahl der gewerteten Runden, auch in lobby und final */
export function totalRounds(s: PublicState): number {
  return s.round?.total ?? s.final?.path.length ?? 5;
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
  return [r.index, r.situation, r.question, ...r.options.map((o) => `${o.key}:${o.label}`), s.votes?.winner ?? ''].join('|');
}
