// Protokoll zwischen Server und Oberfläche, wörtlich aus docs/SPEZIFIKATION.md, Abschnitt 7.

export type OptionKey = 'A' | 'B' | 'C' | 'D';
export type Phase = 'lobby' | 'intro' | 'voting' | 'revealed' | 'reaction' | 'final';
export type ReactionType = 'social_post' | 'call' | 'reel' | 'newsbreak' | 'headline';
export type Effects = Record<string, number>;           // KPI-Schlüssel → Veränderung

export interface KpiView { key: string; label: string; start: number; value: number; delta: number } // delta = value - start
export interface OptionView { key: OptionKey; label: string; description?: string }
export interface RoundView {
  index: number;            // Position in rounds[]
  id: number;
  number: number | null;    // 1..n für gewertete Runden, null für die Proberunde
  total: number;            // Anzahl gewerteter Runden
  practice: boolean;
  title: string; situation: string; question: string;
  options: OptionView[];
}
export interface VoteView {
  total: number;                                   // abgegebene Stimmen
  counts: Partial<Record<OptionKey, number>> | null; // null, solange nicht sichtbar
}
/** Anteil einer Option an den Stimmen einer Runde. percent ganzzahlig, Summe 100 (größter Rest); ohne Stimmen überall 0. */
export interface ShareView { key: OptionKey; label: string; percent: number }
/** Spätfolge einer früheren Runde. effects ist schon mit dem Stimmenanteil der auslösenden Option gewichtet und gerundet. */
export interface DelayedHit { fromRoundTitle: string; fromOption: OptionKey; fromLabel: string; text: string; effects: Effects; percent: number }
/** Wirkung einer Runde: effects = Summe über alle Optionen aus Stimmenanteil mal Punkte, je Kennzahl auf ganze Zahlen gerundet. */
export interface RevealView { shares: ShareView[]; effects: Effects; delayed: DelayedHit[]; before: Effects; after: Effects }
export interface ReactionView { type: ReactionType; source?: string; title: string; text: string }
export interface HistoryPoint { label: string; practice: boolean; values: Effects }   // erster Punkt: label "Start"
export interface RoundResultView {
  number: number;                    // Rundennummer 1..n
  skipped: boolean;                  // übersprungene Runde: shares leer
  shares: ShareView[];               // Verteilung der Stimmen, eine Zeile pro Option
}
export interface FinalView {
  values: Effects; average: number;
  ending: { title: string; text: string };
  rounds: RoundResultView[];         // eine Zeile pro gewerteter Runde, ohne Proberunde
}
export interface PublicState {
  sessionCode: string;
  title: string; client: string;
  phase: Phase;
  playerCount: number;
  hasPractice: boolean;              // false: Es gibt keine Proberunde, nach der Lobby kommt Runde 1
  round: RoundView | null;           // null in lobby und final
  votes: VoteView | null;            // ab voting
  kpis: KpiView[];                   // aktueller Stand (in der Proberunde der Probe-Stand)
  history: HistoryPoint[];           // Punkte für das Diagramm bis zur Runde, deren Verlauf zuletzt gezeigt wurde
  reveal: RevealView | null;         // in revealed und reaction
  reaction: ReactionView | null;     // in reaction
  final: FinalView | null;           // in final
}
export interface MeState { joined: boolean; name: string | null; number: number | null; vote: OptionKey | null }
export interface ControlState {
  canNext: boolean; canBack: boolean; canSkip: boolean; nextLabel: string;
  counts: Partial<Record<OptionKey, number>>;
  players: { number: number; name: string }[];                                      // aktueller Durchgang
  participants: { code: string; number: number; name: string; joinedAt: string }[]; // alle Durchgänge, neueste zuerst
  /** Zuletzt beim Reset auf dem Server gespeicherte Namensliste (Dateiname ohne Pfad, Zahl der Namen), sonst null. */
  lastExport: { file: string; count: number } | null;
}
export type ControlAction =
  | { type: 'next' } | { type: 'back' } | { type: 'skipRound' }
  | { type: 'reset'; newCode: boolean }   // true: neuer Code, alle Geräte draußen; false: Code und Geräte bleiben
  | { type: 'clearParticipants' };        // Archiv leeren bis auf den laufenden Durchgang
export type Ack = { ok: true } | { ok: false; error: string };

// Socket.IO-Ereignisse
export interface ClientToServer {
  join: (p: { name: string }, ack: (r: Ack) => void) => void;
  vote: (p: { option: OptionKey }, ack: (r: Ack) => void) => void;
  'control:auth': (p: { pin: string }, ack: (r: Ack) => void) => void;
  'control:action': (a: ControlAction, ack: (r: Ack) => void) => void;
}
export interface ServerToClient {
  state: (s: PublicState) => void;
  me: (m: MeState) => void;
  control: (c: ControlState) => void;   // nur an angemeldete Control-Verbindungen
}
// Handshake: io({ auth: { k: <App-Passwort>, s: <Session-Code oder ''>, device: <Geräte-Kennung oder ''> } })
// Der Server lehnt die Verbindung mit dem Fehler 'auth' ab, wenn k nicht stimmt.
// Geräte mit device und gültigem s gelten als Teilnehmende. Ist s veraltet, bekommt das Gerät me.joined=false.
