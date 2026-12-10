// Texte und kleine Rechnungen für die Moderation (/control)
import type { ControlState, OptionKey, PublicState } from '@nordlicht/shared';

/** "A und C", "A, B und D" */
export function listKeys(keys: readonly string[]): string {
  if (keys.length <= 1) return keys.join('');
  return `${keys.slice(0, -1).join(', ')} und ${keys[keys.length - 1]}`;
}

/** Rundenangabe: "Lobby", "Proberunde", "Runde 3 von 5", "Bilanz" */
export function roundLabel(s: PublicState): string {
  if (s.phase === 'lobby') return 'Lobby';
  if (s.phase === 'final') return 'Bilanz';
  const r = s.round;
  if (!r) return '';
  if (r.practice || r.number === null) return 'Proberunde';
  return `Runde ${r.number} von ${r.total}`;
}

/** Phase in Klartext */
export function phaseLabel(s: PublicState): string {
  switch (s.phase) {
    case 'lobby':
      return 'Teilnehmende treten bei';
    case 'intro':
      return 'Frage wird gezeigt';
    case 'voting':
      return s.votes?.runoff ? 'Stichwahl läuft' : 'Abstimmung läuft';
    case 'closed':
      return 'Abstimmung geschlossen';
    case 'revealed':
      return 'Auflösung';
    case 'reaction':
      return 'Reaktion';
    case 'final':
      return 'Endstand wird gezeigt';
  }
}

/** Fehler aus einem Ack in einen Satz für die Moderation übersetzen */
export function ackMessage(error: string): string {
  if (error === 'offline') return 'Keine Verbindung zum Server. Die Aktion wurde nicht ausgeführt.';
  if (error === 'timeout') return 'Der Server hat nicht geantwortet. Prüft den Stand und versucht es noch einmal.';
  return error || 'Die Aktion hat nicht geklappt.';
}

/** Fehler bei der PIN-Anmeldung */
export function pinMessage(error: string): string {
  if (error === 'offline') return 'Keine Verbindung zum Server. Versucht es gleich noch einmal.';
  if (error === 'timeout') return 'Der Server antwortet nicht. Versucht es gleich noch einmal.';
  return 'Die PIN stimmt nicht.';
}

/** Abgegebene Stimmen: aus dem öffentlichen Stand, sonst aus den Zahlen der Moderation */
export function castVotes(s: PublicState, c: ControlState): number {
  if (s.votes) return s.votes.total;
  return Object.values(c.counts).reduce((sum, n) => sum + (n ?? 0), 0);
}

/** "1 von 12 hat abgestimmt", "7 von 12 haben abgestimmt" */
export function castLabel(cast: number, players: number): string {
  return `${cast} von ${players} ${cast === 1 ? 'hat' : 'haben'} abgestimmt`;
}

/** Gleichstand an der Spitze nach dem Schließen, sonst null */
export function openTie(s: PublicState): OptionKey[] | null {
  if (s.phase !== 'closed' || !s.votes || s.votes.winner) return null;
  return s.votes.tie && s.votes.tie.length > 1 ? s.votes.tie : null;
}

const ORDINALS = ['Erstes', 'Zweites', 'Drittes', 'Viertes', 'Fünftes', 'Sechstes'];

/** "Viertes" für 4 */
export function ordinal(n: number): string {
  return ORDINALS[n - 1] ?? `${n}.`;
}
