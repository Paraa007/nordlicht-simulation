// Protokoll zwischen Server und Oberfläche, wörtlich aus docs/SPEZIFIKATION.md, Abschnitte 7 und 11.

export type OptionKey = 'A' | 'B' | 'C' | 'D';

/** Phasen einer Abstimmungsrunde. media, intro, reaction und resolution entfallen, wenn ihr Inhalt fehlt (Abschnitt 11.2). */
export type VotePhase = 'media' | 'intro' | 'voting' | 'revealed' | 'reaction' | 'resolution';
/** Phasen einer Spielrunde. */
export type GamePhase = 'game_intro' | 'game_live' | 'game_result';
export type RoundPhase = VotePhase | GamePhase;
export type Phase = 'lobby' | RoundPhase | 'final';

export type RoundType = 'vote' | 'game';
export type GameKind = 'tap' | 'phishing';
export type MediaKind = 'teams' | 'news' | 'call' | 'video' | 'board';
export type ReactionType = 'social_post' | 'call' | 'reel' | 'newsbreak' | 'headline';
export type Effects = Record<string, number>;           // KPI-Schlüssel → Veränderung

/** Zahl der Gruppen für Rollenhinweise. Jede Runde mit Hinweisen hat genau so viele. */
export const HINT_GROUPS = 3;
/** Kanal `game`: höchstens alle 200 ms eine Nachricht (etwa 5 pro Sekunde). */
export const GAME_LIVE_INTERVAL_MS = 200;
/** Kanal `game`: spätestens alle 2 s eine Nachricht, auch ohne Änderung (Uhrabgleich). */
export const GAME_LIVE_HEARTBEAT_MS = 2000;
/** ControlState während game_live: höchstens einmal pro Sekunde. */
export const CONTROL_GAME_INTERVAL_MS = 1000;

// ---- Medien (Abschnitt 11.4) ----
// Die Objekte kommen unverändert aus content/scenario.json (Platzhalter {{…}} schon ersetzt).
// src ist nur ein Dateiname in content/media/, ausgeliefert unter /media/<src>.

export interface TeamsMedia {
  kind: 'teams';
  chat: string;              // Chatname, z. B. "Team Nordlicht"
  sender: string;            // Absender:in
  role?: string;
  text: string;
}
export interface NewsMedia {
  kind: 'news';
  paper: string;             // Zeitung
  edition?: string;          // z. B. "Online-Ausgabe"
  section: string;           // Rubrik
  headline: string;          // Schlagzeile
  subline: string;           // Unterzeile
  botReply: string;          // Chat-Ausschnitt: Antwort des Bots
  closing: string;           // letzter Satz
}
export interface CallMedia {
  kind: 'call';
  before: string;            // Einblendung vor dem Anruf
  caller: string;            // Anrufer-Anzeige, z. B. "Eingehender Anruf: Henrik Dahl, CFO"
  script: string;            // gesprochener Text
  scene?: string;            // Tonbeschreibung für die Produktion, nicht auf dem Beamer
  src?: string;              // Audiodatei; fehlt sie, zeigt der Beamer das Skript als Text
  ring?: string;             // Klingelton (schleifbar), läuft am Beamer vor dem Abspielen, solange der Ton frei ist
  after?: string;            // Einblendung nach dem Anruf
  durationSec?: number;      // ungefähre Länge
}
export interface VideoMedia {
  kind: 'video';
  title?: string;
  person: string;            // Person im Bild
  role?: string;             // Rolle, z. B. "CEO"
  scene?: string;            // Bildbeschreibung für die Produktion, nicht auf dem Beamer
  script: string;            // gesprochener Text
  src?: string;              // Videodatei; fehlt sie, zeigt der Beamer einen Platzhalter mit dem Skript
  banner?: string;           // Bauchbinde, z. B. "EILMELDUNG: …"
  durationSec?: number;
}
export interface BoardFigure { label: string; value: string }
export interface BoardMessage { chat?: string; sender: string; role?: string; text: string }
export interface BoardMedia {
  kind: 'board';
  headline: string;          // Kopfzeile
  figures: BoardFigure[];    // Zahlen in der Kopfzeile
  quotesTitle?: string;
  quotes: string[];          // Zitate
  message?: BoardMessage;    // dazu eine Teams-Nachricht
}
export type MediaView = TeamsMedia | NewsMedia | CallMedia | VideoMedia | BoardMedia;
/** Abspielzustand. token zählt bei jedem play hoch, damit der Beamer neu startet. Jeder Phasenwechsel setzt playing auf false. */
export interface MediaPlay { playing: boolean; token: number }

// ---- Spiele (Abschnitt 11.6 bis 11.8) ----

export interface GameEffects { success: Effects; failure: Effects }
export interface TapConfig {
  kind: 'tap';
  countdownSec: number;      // Countdown vor dem Start (3)
  durationSec: number;       // Spieldauer (20)
  tapsPerPlayer: number;     // Ziel je Teilnehmer:in (30)
  minTarget: number;         // Ziel mindestens (30)
  maxTapsPerSec: number;     // Obergrenze je Gerät (25), mehr wird verworfen
  sendIntervalMs: number;    // Handy sendet seinen Stand etwa so oft (400)
  graceMs: number;           // Nachlauf nach endsAt für späte Pakete (1000)
  effects: GameEffects;
}
/**
 * Phishing-Welle: ein schneller Strom kleiner Meldungen, die quer über das Spielfeld fliegen (Spezifikation 11.7).
 * Alle Zeiten in ms. Die Zahlen in Klammern sind die Vorgaben in content/scenario.json.
 */
export interface PhishingConfig {
  kind: 'phishing';
  countdownSec: number;      // 3
  red: string[];             // Kurztexte der roten Meldungen (10), wiederholen sich im Lauf
  green: string[];           // Kurztexte der grünen Nachrichten des Mandanten (2), "Absender: Text"
  redCount: number;          // rote Meldungen je Person und Lauf (25)
  greenCount: number;        // grüne Nachrichten je Person und Lauf (5)
  gapMinMs: number;          // Abstand zwischen zwei Starts, zufällig zwischen gapMinMs und gapMaxMs (350 bis 750)
  gapMaxMs: number;
  gapEndFactor: number;      // die Abstände schrumpfen bis zur letzten Meldung auf diesen Anteil (0.7)
  redFlightMinMs: number;    // so lange ist eine rote Meldung im Bild, zufällig zwischen min und max (2600 bis 3600)
  redFlightMaxMs: number;
  greenFlightMs: number;     // so lange ist eine grüne Nachricht im Bild (3000)
  cardScale: number;         // Größe der Karten, 1 = 176 × 58 px (0,8 bis 1,6)
  greenPenaltyMs: number;    // Strafe fürs Wegtippen einer grünen Nachricht (1000)
  maxDurationSec: number;    // Welle endet spätestens (35)
  shieldShare: number;       // Schild hält ab diesem Anteil abgewehrter roter Meldungen (0.8)
  minAvgReactionMs: number;  // schnellere Läufe kommen nicht in die Rangliste (200)
  sendIntervalMs: number;    // Zwischenstand etwa so oft (400)
  graceMs: number;           // Nachlauf nach endsAt (1000)
  effects: GameEffects;
}
export type GameConfig = TapConfig | PhishingConfig;
/** Texte eines Spiels. Platzhalter [Ziel] und [Anzahl] setzt der Server ein, sobald die Zahl feststeht. */
export interface GameTexts {
  headline?: string;         // große Zeile, z. B. "ACHTUNG: Nordlicht wird angegriffen!"
  intro: string;             // Ankündigung (Start-Notification bzw. Beamer-Alarm)
  rule?: string;             // Spielregel
  success: string;           // Endtext Ziel erreicht / Schild hält
  failure: string;           // Endtext Ziel verfehlt / Schild bricht
  pointe?: string;           // Pointe bzw. KI-Moment im Ergebnis
}
/** Ergebnis eines Laufs der Phishing-Welle, vom Handy gemeldet. */
export interface PhishRun {
  totalMs: number;           // Reaktionszeiten auf rote Meldungen, durchgekommene mit ihrer vollen Flugzeit, plus Strafen
  closed: number;            // rote Meldungen abgewehrt
  leaked: number;            // rote Meldungen durchgekommen
  greenTapped: number;       // grüne Nachrichten weggetippt (je greenPenaltyMs Strafe)
}
/** Platz in einer Rangliste. value: tap = Taps, phishing = Gesamtzeit in ms. */
export interface TopEntry { rank: number; number: number; name: string; value: number }
export interface GameResultView {
  success: boolean;          // tap: Ziel erreicht; phishing: Schild hält
  participants: number;      // Teilnehmende beim Start
  value: number;             // tap: Summe der Taps; phishing: abgewehrte rote Meldungen im Raum
  target: number;            // tap: Ziel; phishing: nötige abgewehrte Meldungen
  redTotal: number | null;   // phishing: alle roten Meldungen; tap: null
  missed: number | null;     // phishing: durchgekommen = redTotal - value; tap: null
  top: TopEntry[];           // höchstens 3
  message: string;           // Endtext mit eingesetzten Zahlen
  effects: Effects;          // Wirkung auf die Kennzahlen, alle Schlüssel
}
export interface GameView {
  index: number;             // Position in rounds[]
  id: number;
  number: number;            // Spiel 1..m
  total: number;             // Anzahl Spiele
  kind: GameKind;
  title: string;
  month: string | null;
  texts: GameTexts;          // [Ziel] eingesetzt; [Anzahl] steht erst in result.message
  config: GameConfig;
  stands: string[];          // passende Stände am Karrieremarkt (nur im Ergebnis zeigen)
  participants: number;      // game_intro: aktuell Beigetretene (Vorschau); ab game_live: beim Start festgehalten
  target: number;            // tap: Ziel; phishing: nötige abgewehrte Meldungen; in game_intro Vorschau
  redTotal: number | null;   // phishing: redCount × participants; tap: null
  startsAt: number | null;   // Serverzeit (ms) am Ende des Countdowns; null in game_intro
  endsAt: number | null;     // tap: startsAt + durationSec·1000; phishing: startsAt + maxDurationSec·1000
  serverNow: number;         // Serverzeit beim Senden, für den Uhrversatz
  result: GameResultView | null; // nur in game_result
}
/** Kanal `game` (Server → alle) während game_live: nur Fortschritt, klein gehalten. */
export interface GameLive {
  index: number;             // Spielrunde (Position in rounds[]); Nachrichten anderer Runden verwerfen
  serverNow: number;
  startsAt: number;
  endsAt: number;
  participants: number;
  target: number;
  value: number;             // tap: Summe der Taps; phishing: abgewehrte rote Meldungen
  leaked: number;            // phishing: gemeldete durchgekommene Meldungen; tap: 0
  done: number;              // phishing: Geräte mit abgeschlossener Welle; tap: 0
  over: boolean;             // Zeit um, Auswertung folgt gleich
}
export type MyGameState =
  | { kind: 'tap'; playing: boolean; taps: number; rank: number | null }
  | {
      kind: 'phishing'; playing: boolean; done: boolean;
      closed: number; leaked: number; greenTapped: number;
      totalMs: number | null; ranked: boolean; rank: number | null;
    };

// ---- Runden, Auflösung, Hinweise ----

export interface KpiView { key: string; label: string; start: number; value: number; delta: number } // delta = value - start
export interface OptionView { key: OptionKey; label: string; description?: string }
export interface RoundView {
  index: number;            // Position in rounds[]
  id: number;
  number: number | null;    // 1..n für gewertete Abstimmungsrunden, null für die Proberunde
  total: number;            // Anzahl gewerteter Abstimmungsrunden (ohne Spiele)
  practice: boolean;
  title: string;
  month: string | null;     // Monat in der Geschichte, z. B. "März"
  situation: string | null; // null: Runde ohne Szenario, die Phase intro entfällt
  question: string;
  options: OptionView[];
  hasMedia: boolean;
  hasHints: boolean;        // true: Handys zeigen je Gruppe einen Rollenhinweis
  hasResolution: boolean;
}
export interface HintView { label: string; text: string }
export interface ResolutionView {
  text: string | null;
  pointsTitle: string | null; // z. B. "Warnsignale"
  points: string[];
  stands: string[];         // passende Stände am Karrieremarkt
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
export interface HistoryPoint { label: string; practice: boolean; values: Effects }   // erster Punkt "Start", dann "Probe", "Runde n", "Spiel n"
export interface RoundResultView {
  number: number;                    // Rundennummer 1..n
  skipped: boolean;                  // übersprungene Runde: shares leer
  shares: ShareView[];               // Verteilung der Stimmen, eine Zeile pro Option
}
export interface HeadlineView { source: string; kpi: string; title: string }
export interface GameSummaryView {
  index: number; number: number; title: string; kind: GameKind;
  skipped: boolean;                  // nicht gespielt oder übersprungen: result null
  result: GameResultView | null;
  winner: TopEntry | null;           // Platz 1
}
export interface FinalView {
  values: Effects; average: number;
  ending: { title: string; text: string } | null;  // null, wenn die Datei keine endings hat
  headline: HeadlineView | null;     // Schlagzeile nach stärkster Kennzahl (Gleichstand: Reihenfolge der kpis)
  rounds: RoundResultView[];         // eine Zeile pro gewerteter Abstimmungsrunde, ohne Proberunde
  games: GameSummaryView[];          // ein Eintrag pro Spiel
  media: MediaView | null;           // Abschluss-Video
}
export interface PublicState {
  sessionCode: string;
  title: string; client: string;
  phase: Phase;
  playerCount: number;
  hasPractice: boolean;              // false: Es gibt keine Proberunde, nach der Lobby kommt Runde 1
  round: RoundView | null;           // in den Phasen einer Abstimmungsrunde, sonst null
  game: GameView | null;             // in game_intro, game_live, game_result, sonst null
  media: MediaView | null;           // in media (Medium der Runde) und final (Abschluss-Video), sonst null
  mediaPlay: MediaPlay;
  resolution: ResolutionView | null; // nur in resolution
  votes: VoteView | null;            // ab voting
  kpis: KpiView[];                   // aktueller Stand (in der Proberunde der Probe-Stand)
  history: HistoryPoint[];           // Punkte für das Diagramm bis zum zuletzt gezeigten Ergebnis
  reveal: RevealView | null;         // in revealed, reaction und resolution
  reaction: ReactionView | null;     // in reaction
  final: FinalView | null;           // in final
}
export interface MeState {
  joined: boolean; name: string | null; number: number | null; vote: OptionKey | null;
  group: number | null;              // 0, 1 oder 2; null, solange nicht beigetreten
  hint: HintView | null;             // eigener Rollenhinweis in media, intro und voting einer Runde mit Hinweisen
  game: MyGameState | null;          // in game_live und game_result
}
export interface StepView { index: number; kind: 'practice' | 'vote' | 'game'; label: string; title: string } // label "Probe", "Runde 2", "Spiel 1"
export interface ControlMediaView {
  kind: MediaKind;
  label: string;                     // "Nachricht", "Zeitung", "Anruf", "Video", "Einblendung"
  src: string | null;
  canPlay: boolean;                  // true in media und final; nur dann nimmt der Server play/stop an
  playing: boolean;
}
export interface ControlGameView {
  index: number; number: number; kind: GameKind; title: string;
  participants: number; target: number; value: number; leaked: number; done: number;
  startsAt: number | null; endsAt: number | null; serverNow: number;
  top: TopEntry[];                   // tap: aktuelle Spitze; phishing: beste fertige Läufe; höchstens 3
  result: GameResultView | null;
}
export interface ControlState {
  canNext: boolean; canBack: boolean; canSkip: boolean; nextLabel: string;
  nextHint: string | null;           // kleine Zeile unter Weiter, z. B. "öffnet zugleich die Abstimmung"
  counts: Partial<Record<OptionKey, number>>;
  players: { number: number; name: string; group: number }[];                       // aktueller Durchgang
  participants: { code: string; number: number; name: string; joinedAt: string }[]; // alle Durchgänge, neueste zuerst
  /** Zuletzt beim Reset auf dem Server gespeicherte Namensliste (Dateiname ohne Pfad, Zahl der Namen), sonst null. */
  lastExport: { file: string; count: number } | null;
  steps: StepView[];                 // Ablauf ohne Lobby und Bilanz
  stepIndex: number;                 // -1 Lobby, 0..steps.length-1 laufender Schritt, steps.length Bilanz
  groups: number[];                  // Beigetretene je Gruppe, Länge HINT_GROUPS
  media: ControlMediaView | null;    // Medium der laufenden Runde (in allen ihren Phasen) bzw. Abschluss-Video in final
  note: string | null;               // Hinweis nur für die Moderation (resolution.note bzw. note der Spielrunde)
  game: ControlGameView | null;      // in den Spielphasen
}
export type ControlAction =
  | { type: 'next' } | { type: 'back' } | { type: 'skipRound' }
  | { type: 'reset'; newCode: boolean }   // true: neuer Code, alle Geräte draußen; false: Code und Geräte bleiben
  | { type: 'clearParticipants' }         // Archiv leeren bis auf den laufenden Durchgang
  | { type: 'media'; cmd: 'play' | 'stop' }; // Medium abspielen oder anhalten (nur in media und final)
export type Ack = { ok: true } | { ok: false; error: string };

// Socket.IO-Ereignisse
export interface ClientToServer {
  join: (p: { name: string }, ack: (r: Ack) => void) => void;
  vote: (p: { option: OptionKey }, ack: (r: Ack) => void) => void;
  'control:auth': (p: { pin: string }, ack: (r: Ack) => void) => void;
  'control:action': (a: ControlAction, ack: (r: Ack) => void) => void;
  /** Belege-Marathon: eigener Stand (alle Taps seit Spielstart, kein Zuwachs). Ohne Bestätigung. */
  'game:taps': (p: { taps: number }) => void;
  /** Phishing-Welle: eigener Zwischenstand (Summen seit Start, kein Zuwachs). Ohne Bestätigung. */
  'game:phish': (p: { closed: number; leaked: number }) => void;
  /** Phishing-Welle: Ergebnis des eigenen Laufs, einmal; das Handy wiederholt, bis ok kommt. */
  'game:phishDone': (p: PhishRun, ack: (r: Ack) => void) => void;
}
export interface ServerToClient {
  state: (s: PublicState) => void;
  me: (m: MeState) => void;
  control: (c: ControlState) => void;   // nur an angemeldete Control-Verbindungen
  game: (g: GameLive) => void;          // nur in game_live, an alle
}
// Handshake: io({ auth: { k: <App-Passwort>, s: <Session-Code oder ''>, device: <Geräte-Kennung oder ''> } })
// Der Server lehnt die Verbindung mit dem Fehler 'auth' ab, wenn k nicht stimmt.
// Geräte mit device und gültigem s gelten als Teilnehmende. Ist s veraltet, bekommt das Gerät me.joined=false.
