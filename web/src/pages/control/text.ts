// Texte und kleine Rechnungen für die Moderation (/control)
import type { ControlMediaView, ControlState, GameKind, MediaView, PublicState, RoundPhase } from '@nordlicht/shared';

/** Rundenangabe: "Lobby", "Proberunde", "Runde 3 von 5", "Spiel 1 von 2", "Bilanz" */
export function roundLabel(s: PublicState): string {
  if (s.phase === 'lobby') return 'Lobby';
  if (s.phase === 'final') return 'Bilanz';
  if (s.game) return `Spiel ${s.game.number} von ${s.game.total}`;
  const r = s.round;
  if (!r) return '';
  if (r.practice || r.number === null) return 'Proberunde';
  return `Runde ${r.number} von ${r.total}`;
}

/** Monat in der Geschichte, z. B. "Mai"; null außerhalb einer Runde */
export function monthLabel(s: PublicState): string | null {
  return s.round?.month ?? s.game?.month ?? null;
}

/** Phase in Klartext */
export function phaseLabel(s: PublicState, media: ControlMediaView | null = null): string {
  switch (s.phase) {
    case 'lobby':
      return 'Teilnehmende treten bei';
    case 'media':
      if (!media) return 'Medium';
      if (!isPlayable(media.kind)) return `${media.label} wird gezeigt`;
      return media.playing ? `${media.label} läuft` : `${media.label} bereit`;
    case 'intro':
      return 'Szenario wird gezeigt';
    case 'voting':
      return 'Abstimmung läuft';
    case 'revealed':
      return 'Verlauf';
    case 'reaction':
      return 'Reaktion';
    case 'resolution':
      return 'Auflösung';
    case 'game_intro':
      return 'Ankündigung';
    case 'game_live':
      return 'Spiel läuft';
    case 'game_result':
      return 'Ergebnis';
    case 'final':
      return media?.playing ? 'Abschluss-Video läuft' : 'Endstand wird gezeigt';
  }
}

/** Teilschritte der laufenden Runde für die Fortschrittsanzeige, in ihrer Reihenfolge */
export function roundSteps(s: PublicState, media: ControlMediaView | null): { phase: RoundPhase; label: string }[] {
  if (s.game) {
    return [
      { phase: 'game_intro', label: 'Ankündigung' },
      { phase: 'game_live', label: 'Spiel' },
      { phase: 'game_result', label: 'Ergebnis' },
    ];
  }
  const r = s.round;
  if (!r) return [];
  const list: { phase: RoundPhase; label: string }[] = [];
  if (r.hasMedia) list.push({ phase: 'media', label: media?.label ?? 'Medium' });
  if (r.situation) list.push({ phase: 'intro', label: 'Szenario' });
  list.push({ phase: 'voting', label: 'Frage' }, { phase: 'revealed', label: 'Verlauf' });
  if (s.phase === 'reaction') list.push({ phase: 'reaction', label: 'Reaktion' });
  if (r.hasResolution) list.push({ phase: 'resolution', label: 'Auflösung' });
  return list;
}

/** Was das Medium zeigt, z. B. "Freya Lindqvist, CEO"; null, wenn der Stand das Medium nicht mitliefert */
export function mediaSubject(m: MediaView | null): string | null {
  if (!m) return null;
  const mit = (name: string, role?: string) => (role ? `${name}, ${role}` : name);
  switch (m.kind) {
    case 'video':
      return mit(m.person, m.role);
    case 'teams':
      return `${mit(m.sender, m.role)}, Chat „${m.chat}“`;
    case 'call':
      // "Eingehender Anruf: Henrik Dahl, CFO" → "Henrik Dahl, CFO"
      return m.caller.replace(/^[^:]*:\s*/, '');
    case 'news':
      return `${m.paper}: ${m.headline}`;
    case 'board':
      return m.headline;
  }
}

/** "Video: Freya Lindqvist, CEO" oder nur "Video" */
export function mediaTitle(c: ControlMediaView, m: MediaView | null): string {
  const subject = m && m.kind === c.kind ? mediaSubject(m) : null;
  return subject ? `${c.label}: ${subject}` : c.label;
}

/** Video und Anruf laufen ab; Nachricht, Zeitung und Einblendung stehen einfach da */
export function isPlayable(kind: ControlMediaView['kind']): boolean {
  return kind === 'video' || kind === 'call';
}

/** Eine Zeile: was gerade auf dem Beamer steht. title ist der fett gesetzte Anfang. */
export function beamerLine(s: PublicState, c: ControlState): { title: string | null; text: string } {
  const r = s.round;
  switch (s.phase) {
    case 'lobby':
      return { title: null, text: 'QR-Code und Session-Code zum Beitreten' };
    case 'media':
      return { title: null, text: c.media ? mediaTitle(c.media, s.media) : 'Medium der Runde' };
    case 'intro':
      return { title: r ? `${r.title}.` : null, text: r?.situation ?? 'Szenario' };
    case 'voting':
      return { title: r ? `${r.title}.` : null, text: r?.question ?? 'Frage' };
    case 'revealed':
    case 'reaction':
      return { title: r ? `${r.title}.` : null, text: 'Ergebnis der Abstimmung und Verlauf' };
    case 'resolution':
      return { title: 'Auflösung.', text: s.resolution?.text ?? 'Passende Stände am Karrieremarkt' };
    case 'game_intro':
      return { title: s.game ? `${s.game.title}.` : null, text: 'Ankündigung mit Spielregel und Ziel' };
    case 'game_live':
      return { title: s.game ? `${s.game.title}.` : null, text: 'Countdown, danach Live-Stand und Restzeit' };
    case 'game_result':
      return { title: s.game ? `${s.game.title}.` : null, text: 'Ergebnis, Top 3 und Wirkung' };
    case 'final':
      return c.media?.playing
        ? { title: null, text: c.media ? mediaTitle(c.media, s.media) : 'Abschluss-Video' }
        : { title: null, text: 'Bilanz mit Schlagzeile, Siegerehrung und Verlauf' };
  }
}

/** Gruppe 0, 1, 2 heißt für Menschen "Gruppe 1" bis "Gruppe 3" */
export function groupName(g: number): string {
  return `Gruppe ${g + 1}`;
}

/** "Gruppe 1: 8 · Gruppe 2: 8 · Gruppe 3: 7" */
export function groupsLine(groups: number[]): string {
  return groups.map((n, i) => `${groupName(i)}: ${n}`).join(' · ');
}

/** Zahl mit Tausenderpunkt: 1.500 */
export function zahl(n: number): string {
  return Math.round(n).toLocaleString('de-DE');
}

/** Millisekunden als Sekunden mit einer Nachkommastelle: "8,4 s" */
export function sekunden(ms: number): string {
  // Gleiche Rundung wie Beamer und Handy
  return `${(Math.round(Math.max(0, ms) / 100) / 10).toFixed(1).replace('.', ',')} s`;
}

/** Art des Spiels in Klartext */
export function gameKindLabel(kind: GameKind): string {
  return kind === 'tap' ? 'Tipp-Spiel' : 'Reaktionsspiel';
}

/** Wert eines Platzes in der Rangliste: "214 Haken" bzw. "8,4 s" */
export function topValue(kind: GameKind, value: number): string {
  return kind === 'tap' ? `${zahl(value)} Haken` : sekunden(value);
}

/** Erfolg in Klartext */
export function successLabel(kind: GameKind, success: boolean): string {
  if (kind === 'tap') return success ? 'Ziel erreicht' : 'Ziel verfehlt';
  return success ? 'Schild gehalten' : 'Schild gebrochen';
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

const ORDINALS = ['Erstes', 'Zweites', 'Drittes', 'Viertes', 'Fünftes', 'Sechstes'];

/** "Viertes" für 4 */
export function ordinal(n: number): string {
  return ORDINALS[n - 1] ?? `${n}.`;
}
