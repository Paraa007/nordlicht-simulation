// Texte und kleine Rechnungen für /vote (Handy). Anrede "Sie" (Spezifikation 11.1).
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
  return error === 'rate'
    ? 'Zu viele Versuche. Warten Sie einen Moment.'
    : 'Diesen Code gibt es nicht. Schauen Sie auf die Leinwand.';
}

/** "Proberunde" oder "Runde 2 von 5" */
export function roundLabel(round: RoundView): string {
  if (round.practice || round.number == null) return 'Proberunde';
  return `Runde ${round.number} von ${round.total}`;
}

/** Ganze Zahl mit Tausenderpunkt: 1500 → "1.500" (wie formatNumberDe im Server, ohne dessen Code zu laden) */
export function formatThousands(n: number): string {
  const r = Math.round(n);
  const s = String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return r < 0 ? `-${s}` : s;
}

/** Zeit der Phishing-Welle in Sekunden mit einer Nachkommastelle: 8400 → "8,4 s" */
export function formatSeconds(ms: number): string {
  return `${(Math.round(ms / 100) / 10).toFixed(1).replace('.', ',')} s`;
}

/**
 * Fehler deutet auf einen veralteten Session-Code hin. Der Server meldet dann
 * "Diese Session ist vorbei. Bitte scannen Sie den aktuellen QR-Code."; "Die Session ist voll" gehört nicht dazu.
 */
export function isStaleError(error: string): boolean {
  return /vorbei|stale|expired|veraltet/i.test(error);
}

// Server-Fehler, die schon ein Satz sind, werden unverändert gezeigt
function serverSentence(error: string): string | null {
  return /\s/.test(error.trim()) ? error.trim() : null;
}

export function nameHint(): string {
  return `Geben Sie einen Vornamen mit 1 bis ${NAME_MAX} Zeichen ein.`;
}

export function joinErrorText(error: string): string {
  const e = error.toLowerCase();
  if (e === 'offline') return 'Gerade keine Verbindung. Versuchen Sie es gleich noch einmal.';
  if (e === 'timeout') return 'Der Server antwortet nicht. Versuchen Sie es noch einmal.';
  if (/full|voll|limit/.test(e)) return 'Dieser Durchgang ist schon voll.';
  if (/name/.test(e)) return nameHint();
  return serverSentence(error) ?? 'Das hat nicht geklappt. Versuchen Sie es noch einmal.';
}

export function voteErrorText(error: string): string {
  const e = error.toLowerCase();
  if (e === 'offline') return 'Keine Verbindung. Senden Sie gleich noch einmal.';
  if (e === 'timeout') return 'Keine Antwort vom Server. Senden Sie noch einmal.';
  if (/geschlossen|phase|not-voting/.test(e)) return 'Die Abstimmung ist schon geschlossen.';
  if (/option/.test(e)) return 'Diese Antwort steht gerade nicht zur Wahl.';
  if (/join|player|device/.test(e)) return 'Sie sind nicht mehr angemeldet. Laden Sie die Seite neu.';
  return serverSentence(error) ?? 'Ihre Stimme kam nicht an. Versuchen Sie es noch einmal.';
}
