// Texte und kleine Rechnungen für /vote (Handy)
import type { RoundView } from '@nordlicht/shared';

export const NAME_MAX = 20;

/** Länge des Session-Codes, den der Server vergibt */
export const CODE_LEN = 4;

/** Antwort des Servers auf einen abgetippten Code: unbekannt oder zu viele Versuche */
export type CodeError = 'code' | 'rate';

/** Großbuchstaben, nur Buchstaben und Ziffern, höchstens CODE_LEN Zeichen */
export function normalizeCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, CODE_LEN);
}

export function codeErrorText(error: CodeError): string {
  return error === 'rate' ? 'Zu viele Versuche. Warte einen Moment.' : 'Diesen Code gibt es nicht. Schau auf die Leinwand.';
}

/** "Proberunde" oder "Runde 2 von 5" */
export function roundLabel(round: RoundView): string {
  if (round.practice || round.number == null) return 'Proberunde';
  return `Runde ${round.number} von ${round.total}`;
}

/**
 * Fehler deutet auf einen veralteten Session-Code hin. Der Server meldet dann
 * "Diese Session ist vorbei. Bitte scannt den aktuellen QR-Code."; "Die Session ist voll" gehört nicht dazu.
 */
export function isStaleError(error: string): boolean {
  return /vorbei|stale|expired|veraltet/i.test(error);
}

// Server-Fehler, die schon ein Satz sind, werden unverändert gezeigt
function serverSentence(error: string): string | null {
  return /\s/.test(error.trim()) ? error.trim() : null;
}

export function joinErrorText(error: string): string {
  const e = error.toLowerCase();
  if (e === 'offline') return 'Gerade keine Verbindung. Versuch es gleich noch einmal.';
  if (e === 'timeout') return 'Der Server antwortet nicht. Versuch es noch einmal.';
  if (/full|voll|limit/.test(e)) return 'Dieser Durchgang ist schon voll.';
  if (/name/.test(e)) return `Gib einen Vornamen mit 1 bis ${NAME_MAX} Zeichen ein.`;
  return serverSentence(error) ?? 'Das hat nicht geklappt. Versuch es noch einmal.';
}

export function voteErrorText(error: string): string {
  const e = error.toLowerCase();
  if (e === 'offline') return 'Keine Verbindung. Sende gleich noch einmal.';
  if (e === 'timeout') return 'Keine Antwort vom Server. Sende noch einmal.';
  if (/geschlossen|phase|not-voting/.test(e)) return 'Die Abstimmung ist schon geschlossen.';
  if (/option/.test(e)) return 'Diese Option steht gerade nicht zur Wahl.';
  if (/join|player|device/.test(e)) return 'Du bist nicht mehr angemeldet. Lade die Seite neu.';
  return serverSentence(error) ?? 'Deine Stimme kam nicht an. Versuch es noch einmal.';
}
