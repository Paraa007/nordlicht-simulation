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

/** Hat das Diagramm einen Achsenpunkt "Probe"? */
export function hasPracticeSlot(s: PublicState): boolean {
  if (s.history.some((p) => p.practice)) return true;
  const r = s.round;
  if (!r) return false;
  // Gibt es eine Proberunde, liegt jede gewertete Runde eine Position hinter ihrer Nummer
  return r.practice || (r.number !== null && r.index === r.number);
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
