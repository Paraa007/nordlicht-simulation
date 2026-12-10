// Texte und kleine Rechenhelfer für die Beamer-Ansicht
import type { KpiView, PublicState, ReactionType, RoundView } from '@nordlicht/shared';

export const REACTION_LABEL: Record<ReactionType, string> = {
  social_post: 'Social-Media-Post',
  call: 'Anruf',
  reel: 'Reel',
  newsbreak: 'Eilmeldung',
  headline: 'Schlagzeile',
};

/** "Proberunde" oder "Runde 2 von 5" */
export function roundLabel(r: RoundView): string {
  return r.practice || r.number === null ? 'Proberunde' : `Runde ${r.number} von ${r.total}`;
}

/** Rundentitel ohne doppeltes "Proberunde:" am Anfang */
export function roundTitle(r: RoundView): string {
  return r.practice ? r.title.replace(/^Proberunde\s*:\s*/i, '') : r.title;
}

/** ["A"] → "A", ["A","C"] → "A und C", ["A","B","C"] → "A, B und C" */
export function joinList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} und ${items[items.length - 1]}`;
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
  return s.round?.total ?? s.final?.path.length ?? s.final?.bestPath.length ?? 5;
}

/**
 * Wertebereich der y-Achse nach den Werten im Verlauf: Rand von 15, auf Zehner gerundet,
 * mindestens 40 Punkte Spanne, nie über 0 bis 100 hinaus. Die Achse trägt keine Zahlen,
 * so werden Veränderungen sichtbar, ohne einen Höchstwert zu zeigen.
 */
export function chartDomain(s: PublicState): [number, number] {
  const values = s.history.flatMap((p) => Object.values(p.values));
  for (const k of s.kpis) values.push(k.start);
  if (values.length === 0) return [0, 100];
  let lo = Math.max(0, Math.floor((Math.min(...values) - 15) / 10) * 10);
  let hi = Math.min(100, Math.ceil((Math.max(...values) + 15) / 10) * 10);
  while (hi - lo < 40) {
    if (lo > 0) lo -= 10;
    if (hi - lo < 40 && hi < 100) hi += 10;
  }
  return [lo, hi];
}

export function kpiLabel(kpis: KpiView[], key: string): string {
  return kpis.find((k) => k.key === key)?.label ?? key;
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
