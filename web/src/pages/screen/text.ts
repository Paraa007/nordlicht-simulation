// Texte und kleine Rechenhelfer für die Beamer-Ansicht
import type { GameKind, GameResultView, GameView, PublicState, RoundView, TopEntry } from '@nordlicht/shared';

/** "Proberunde" oder "Runde 2 von 5" */
export function roundLabel(r: RoundView): string {
  return r.practice || r.number === null ? 'Proberunde' : `Runde ${r.number} von ${r.total}`;
}

/** "Spiel 1 von 2" */
export function gameLabel(g: GameView): string {
  return `Spiel ${g.number} von ${g.total}`;
}

/** Zeile in intro und voting, wenn die Runde Rollenhinweise hat */
export const HINT_LINE = 'Auf Ihrem Handy steht ein Hinweis für Ihre Rolle.';

/** Überschrift über den Ständen in Auflösung und Spielergebnis */
export const STANDS_TITLE = 'Passende Stände am Karrieremarkt';

/** Erfolg eines Spiels in Worten: "Ziel erreicht" / "Ziel verfehlt" bzw. "Schild gehalten" / "Schild gebrochen" */
export function gameOutcome(kind: GameKind, result: GameResultView): string {
  if (kind === 'phishing') return result.success ? 'Schild gehalten' : 'Schild gebrochen';
  return result.success ? 'Ziel erreicht' : 'Ziel verfehlt';
}

/** Wert eines Platzes: Belege-Marathon "214 Haken", Phishing-Welle die Zeit "8,4 s" */
export function topValue(kind: GameKind, e: TopEntry): string {
  // Gleiche Rundung wie überall (Handy, Moderation, Spiel-Ergebnis): auf Zehntelsekunden, ab ,05 aufwärts
  if (kind === 'phishing') return `${(Math.round(Math.max(0, e.value) / 100) / 10).toFixed(1).replace('.', ',')} s`;
  return `${e.value.toLocaleString('de-DE')} Haken`;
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

/**
 * Beschriftungen der x-Achse: "Start", "Runde 1" … "Runde n", dazu jeder Spielpunkt aus dem Verlauf
 * ("Spiel 1") direkt hinter dem Punkt, der im Verlauf vor ihm steht. Spiele, die noch nicht gelaufen sind,
 * kennt der Beamer nicht; sie kommen dazu, sobald ihr Punkt da ist.
 */
export function chartSlots(s: PublicState): string[] {
  const slots = ['Start', ...Array.from({ length: totalRounds(s) }, (_, i) => `Runde ${i + 1}`)];
  const labels = s.history.filter((p) => !p.practice).map((p) => p.label);
  labels.forEach((label, i) => {
    if (slots.includes(label)) return;
    const prev = i > 0 ? slots.indexOf(labels[i - 1]!) : 0;
    slots.splice(prev >= 0 ? prev + 1 : slots.length, 0, label);
  });
  return slots;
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
  return [r.index, r.situation, r.question, r.hasHints, ...r.options.map((o) => `${o.key}:${o.label}`)].join('|');
}
