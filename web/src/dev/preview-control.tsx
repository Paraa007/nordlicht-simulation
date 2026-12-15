// Vorschau für ControlView und DevView mit erfundenen Zuständen: /preview-control.html?fall=<name>
// Ablauf wie in content/scenario.json (Mission Nordlicht): Probe, Runde 1, Runde 2, Spiel 1, Runde 3, Spiel 2, Runde 4, Runde 5.
import { StrictMode, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  ControlAction,
  ControlGameView,
  ControlMediaView,
  ControlState,
  GameLive,
  GameResultView,
  GameView,
  KpiView,
  MediaView,
  OptionView,
  PhishingConfig,
  PublicState,
  RoundView,
  StepView,
  TapConfig,
  TopEntry,
  VoteView,
} from '@nordlicht/shared';
import { ControlFrame, ControlView, type ConfirmKey } from '../pages/Control';
import { DevView } from '../pages/Dev';
import { PinForm } from '../pages/control/PinForm';
import type { GameStatus } from '../lib/useGame';
import { roundResults, shares } from './verteilung';
import '../styles/app.css';

const kpis = (u: number, p: number, z: number): KpiView[] => [
  { key: 'U', label: 'Umsatz', start: 50, value: u, delta: u - 50 },
  { key: 'P', label: 'Publicity', start: 50, value: p, delta: p - 50 },
  { key: 'Z', label: 'Kundenzufriedenheit', start: 50, value: z, delta: z - 50 },
];

/* ---------- Ablauf ---------- */

const steps: StepView[] = [
  { index: 0, kind: 'practice', label: 'Probe', title: 'Proberunde: Kick-off' },
  { index: 1, kind: 'vote', label: 'Runde 1', title: 'Die Anfrage' },
  { index: 2, kind: 'vote', label: 'Runde 2', title: 'Die Prüfung' },
  { index: 3, kind: 'game', label: 'Spiel 1', title: 'Belege-Marathon' },
  { index: 4, kind: 'vote', label: 'Runde 3', title: 'Die Schlagzeile' },
  { index: 5, kind: 'game', label: 'Spiel 2', title: 'Phishing-Welle' },
  { index: 6, kind: 'vote', label: 'Runde 4', title: 'Der Anruf' },
  { index: 7, kind: 'vote', label: 'Runde 5', title: 'Die Übernahme' },
];
const stepOf = (index: number) => steps.findIndex((s) => s.index === index);

/* ---------- Runden ---------- */

const opts3: OptionView[] = [
  { key: 'A', label: 'Bot abschalten und öffentlich entschuldigen' },
  { key: 'B', label: 'Bot weiterlaufen lassen, aber mit menschlicher Freigabe' },
  { key: 'C', label: 'Schweigen und aussitzen' },
];
const optsProbe: OptionView[] = [
  { key: 'A', label: 'Kaffee & Smalltalk' },
  { key: 'B', label: 'Direkt ins Thema' },
  { key: 'C', label: 'KI-Demo zum Einstieg' },
];
const optsVier: OptionView[] = [
  { key: 'A', label: 'Kaffee und Smalltalk' },
  { key: 'B', label: 'Direkt ins Thema' },
  { key: 'C', label: 'KI-Demo zum Einstieg' },
  { key: 'D', label: 'Erst die Erwartungen des Mandanten abfragen und schriftlich festhalten' },
];
const optsR1: OptionView[] = [
  { key: 'A', label: 'Ein Vorzeigeprojekt starten' },
  { key: 'B', label: 'Workshops und Use Cases mit den Mitarbeitenden' },
  { key: 'C', label: 'Ein fertiges KI-Tool kaufen' },
];
const optsR4: OptionView[] = [
  { key: 'A', label: 'Überweisen' },
  { key: 'B', label: 'Über die bekannte Nummer zurückrufen und eine zweite Person freigeben lassen (Vier-Augen-Prinzip)' },
  { key: 'C', label: 'Zahlung stoppen und die IT-Sicherheit informieren' },
];

const round3: RoundView = {
  index: 4,
  id: 3,
  number: 3,
  total: 5,
  practice: false,
  title: 'Die Schlagzeile',
  month: 'Mai',
  situation: 'Der KI-Chatbot von Nordlicht verschenkt Rabatte, und die Presse berichtet.',
  question: 'Wie reagiert Nordlicht?',
  options: opts3,
  hasMedia: true,
  hasHints: true,
  hasResolution: true,
};
const practice: RoundView = {
  index: 0,
  id: 0,
  number: null,
  total: 5,
  practice: true,
  title: 'Proberunde: Kick-off',
  month: null,
  situation: null,
  question: 'Wie starten Sie?',
  options: optsProbe,
  hasMedia: true,
  hasHints: false,
  hasResolution: false,
};
const round1: RoundView = {
  index: 1,
  id: 1,
  number: 1,
  total: 5,
  practice: false,
  title: 'Die Anfrage',
  month: null,
  situation: 'Nordlicht will mit KI durchstarten und fragt KPMG um Rat.',
  question: 'Was empfehlen Sie Nordlicht?',
  options: optsR1,
  hasMedia: true,
  hasHints: false,
  hasResolution: true,
};
const round4: RoundView = {
  index: 6,
  id: 4,
  number: 4,
  total: 5,
  practice: false,
  title: 'Der Anruf',
  month: 'Juli',
  situation: 'Ein Anruf, angeblich vom CFO: Er verlangt eine dringende, streng vertrauliche Überweisung.',
  question: 'Was raten Sie der Buchhaltung?',
  options: optsR4,
  hasMedia: true,
  hasHints: false,
  hasResolution: true,
};

/* ---------- Medien ---------- */

const teams: MediaView = {
  kind: 'teams',
  chat: 'Team Nordlicht',
  sender: 'Lena Hartmann',
  role: 'Partnerin',
  text: 'Guten Morgen zusammen! Morgen um 9 Uhr ist unser Kick-off bei Nordlicht, die ganze Geschäftsführung ist dabei. Wie steigen wir ein?',
};
const videoR1: MediaView = {
  kind: 'video',
  person: 'Freya Lindqvist',
  role: 'CEO',
  script: 'Guten Tag, liebes Team. Ich mache es kurz: Unsere Konkurrenz redet nur noch über KI.',
  durationSec: 28,
};
const news: MediaView = {
  kind: 'news',
  paper: 'Wirtschaftsecho',
  edition: 'Online-Ausgabe',
  section: 'Wirtschaft',
  headline: 'Polarlicht-Reise für 1 Euro: Nordlicht-Chatbot verschenkt Traumurlaub',
  subline: 'Ein Kunde überredete den KI-Kundenservice zu 99 Prozent Rabatt.',
  botReply: 'Selbstverständlich! Ihr Rabattcode lautet NORDLICHT99.',
  closing: 'Nordlicht Reisen war für eine Stellungnahme bislang nicht zu erreichen.',
};
const call: MediaView = {
  kind: 'call',
  before: 'Sie sind für die Prüfung vor Ort bei Nordlicht. Der Leiter der Buchhaltung stellt einen Anruf auf laut.',
  caller: 'Eingehender Anruf: Henrik Dahl, CFO',
  script: 'Hallo, hier ist Henrik. Hören Sie, ich habe nicht viel Zeit.',
  durationSec: 30,
};
const abschluss: MediaView = {
  kind: 'video',
  person: 'Lena Hartmann',
  role: 'Partnerin',
  script: 'Ein Jahr Nordlicht, und was für eins!',
  durationSec: 28,
};
const cm = (kind: ControlMediaView['kind'], label: string, v: Partial<ControlMediaView> = {}): ControlMediaView => ({
  kind,
  label,
  src: null,
  canPlay: false,
  playing: false,
  ...v,
});

/* ---------- Teilnehmende ---------- */

const names = ['Anna', 'Ben', 'Clara', 'David', 'Elif', 'Finn', 'Greta', 'Hamza', 'Ida', 'Jonas', 'Kaja', 'Luca', 'Mia', 'Noah', 'Ole', 'Paula', 'Quentin', 'Rana', 'Sami', 'Tara', 'Umut', 'Vera', 'Wanda'];
const players = names.map((name, i) => ({ number: i + 1, name, group: (i * 2) % 3 }));
const groups = [0, 1, 2].map((g) => players.filter((p) => p.group === g).length);

// Namensarchiv: drei Durchgänge, 40 Namen, neueste zuerst wie vom Server
const at = (h: number, m: number) => new Date(2026, 11, 10, h, m).toISOString();
const frueher1 = ['Zoë', 'Jean-Luc', 'Maximilian-Alexander von Hohenzollern', 'Ömer', 'Lea', 'Tim', 'Sara', 'Jan', 'Nele', 'Malte'];
const frueher2 = ['Ayşe', 'Björn', 'Chiara', 'Dörte', 'Emil', 'Fatma', 'Gustav'];
const participants: ControlState['participants'] = [
  ...players.map((p) => ({ code: 'K7Q2', number: p.number, name: p.name, joinedAt: at(14, 2 + p.number) })).reverse(),
  ...frueher1.map((name, i) => ({ code: 'TDAW', number: i + 1, name, joinedAt: at(11, 5 + i) })).reverse(),
  ...frueher2.map((name, i) => ({ code: 'M4RB', number: i + 1, name, joinedAt: at(9, 31 + i) })).reverse(),
];

/* ---------- Grundzustände ---------- */

const history = [
  { label: 'Start', practice: false, values: { U: 50, P: 50, Z: 50 } },
  { label: 'Probe', practice: true, values: { U: 50, P: 50, Z: 55 } },
  { label: 'Runde 1', practice: false, values: { U: 60, P: 55, Z: 55 } },
  { label: 'Runde 2', practice: false, values: { U: 55, P: 50, Z: 65 } },
  { label: 'Spiel 1', practice: false, values: { U: 55, P: 50, Z: 70 } },
];

const base: PublicState = {
  sessionCode: 'K7Q2',
  title: 'Mission Nordlicht',
  client: 'Nordlicht Reisen',
  phase: 'lobby',
  playerCount: 23,
  hasPractice: true,
  round: null,
  game: null,
  media: null,
  mediaPlay: { playing: false, token: 0 },
  resolution: null,
  votes: null,
  kpis: kpis(50, 50, 50),
  history: [history[0]!],
  reveal: null,
  reaction: null,
  final: null,
};

const ctl: ControlState = {
  canNext: true,
  canBack: true,
  canSkip: true,
  nextLabel: 'Weiter',
  nextHint: null,
  counts: {},
  players,
  participants,
  lastExport: null,
  steps,
  stepIndex: -1,
  groups,
  media: null,
  note: null,
  game: null,
};

// Vom Server beim letzten Reset gespeicherte Namensliste
const EXPORT: ControlState['lastExport'] = { file: 'nordlicht-namen-TDAW-2026-12-10_114210.csv', count: 10 };

const votes = (v: Partial<VoteView>): VoteView => ({ total: 0, counts: null, ...v });

/* ---------- Spiele ---------- */

const tapConfig: TapConfig = {
  kind: 'tap',
  countdownSec: 3,
  durationSec: 20,
  tapsPerPlayer: 30,
  minTarget: 30,
  maxTapsPerSec: 25,
  sendIntervalMs: 400,
  graceMs: 1000,
  effects: { success: { Z: 5 }, failure: { U: -5 } },
};
const phishConfig: PhishingConfig = {
  kind: 'phishing',
  countdownSec: 3,
  red: Array.from({ length: 10 }, (_, i) => `Rote Meldung ${i + 1}`),
  green: ['Grün 1', 'Grün 2'],
  redCount: 25,
  greenCount: 5,
  gapMinMs: 350,
  gapMaxMs: 800,
  gapEndFactor: 0.75,
  redFlightMinMs: 1100,
  redFlightMaxMs: 1700,
  greenFlightMs: 1700,
  cardScale: 1.15,
  greenPenaltyMs: 1000,
  maxDurationSec: 35,
  shieldShare: 0.8,
  minAvgReactionMs: 200,
  sendIntervalMs: 400,
  graceMs: 1000,
  effects: { success: { P: 5, Z: 5 }, failure: { P: -5, Z: -5 } },
};

const jetzt = Date.now();
const top = (list: [number, number][]): TopEntry[] =>
  list.map(([number, value], i) => ({ rank: i + 1, number, name: names[number - 1]!, value }));

const tapTop = top([[13, 241], [7, 233], [2, 219]]);
const phishTop = top([[19, 8400], [4, 9150], [13, 10320]]);

const tapResult: GameResultView = {
  success: true,
  participants: 23,
  value: 731,
  target: 690,
  redTotal: null,
  missed: null,
  top: tapTop,
  message: 'Geschafft: 731 Haken!',
  effects: { U: 0, P: 0, Z: 5 },
};
const phishResult: GameResultView = {
  success: false,
  participants: 23,
  value: 171,
  target: 184,
  redTotal: 230,
  missed: 59,
  top: phishTop,
  message: 'Schild gebrochen: 59 Angriffe sind durchgekommen.',
  effects: { U: 0, P: -5, Z: -5 },
};

type Spiel = 'tap' | 'phishing';
type SpielPhase = 'game_intro' | 'game_live' | 'game_result';

function gameView(kind: Spiel, phase: SpielPhase, startsAt: number | null, endsAt: number | null): GameView {
  const tap = kind === 'tap';
  return {
    index: tap ? 3 : 5,
    id: tap ? 101 : 102,
    number: tap ? 1 : 2,
    total: 2,
    kind,
    title: tap ? 'Belege-Marathon' : 'Phishing-Welle',
    month: tap ? null : 'Juni',
    texts: tap
      ? { intro: 'BELEGE-MARATHON: 48.000 Belege warten!', success: 'Geschafft: [Anzahl] Haken!', failure: 'Knapp verfehlt: [Anzahl] von 690 Haken.' }
      : { headline: 'ACHTUNG: Nordlicht wird angegriffen!', intro: 'SICHERHEITSALARM', success: 'Schild gehalten!', failure: 'Schild gebrochen.' },
    config: tap ? tapConfig : phishConfig,
    stands: tap ? [] : ['IT-Beratung', 'Governance & Risk'],
    participants: 23,
    target: tap ? 690 : 184,
    redTotal: tap ? null : 230,
    startsAt,
    endsAt,
    serverNow: jetzt,
    result: phase === 'game_result' ? (tap ? tapResult : phishResult) : null,
  };
}

interface SpielFall {
  state: PublicState;
  control: ControlState;
  live: GameLive | null;
}

/** Spielzustand in einer Phase; countdown: Start liegt noch 2 s in der Zukunft */
function spiel(kind: Spiel, phase: SpielPhase, opts: { countdown?: boolean; over?: boolean } = {}): SpielFall {
  const tap = kind === 'tap';
  const index = tap ? 3 : 5;
  const startsAt = phase === 'game_intro' ? null : opts.countdown ? jetzt + 2500 : jetzt - (tap ? 8000 : 26000);
  const endsAt = startsAt === null ? null : opts.over ? jetzt - 200 : startsAt + (tap ? 20000 : 60000);
  const value = phase === 'game_intro' || opts.countdown ? 0 : tap ? 412 : 121;
  const leaked = tap || phase === 'game_intro' || opts.countdown ? 0 : 9;
  const done = tap || phase === 'game_intro' || opts.countdown ? 0 : 7;
  const result = phase === 'game_result' ? (tap ? tapResult : phishResult) : null;
  const g: ControlGameView = {
    index,
    number: tap ? 1 : 2,
    kind,
    title: tap ? 'Belege-Marathon' : 'Phishing-Welle',
    participants: 23,
    target: tap ? 690 : 184,
    value: result ? result.value : value,
    leaked: result ? (result.missed ?? 0) : leaked,
    done: result ? 23 : done,
    startsAt,
    endsAt,
    serverNow: jetzt,
    top: phase === 'game_live' && !opts.countdown ? (tap ? top([[13, 141], [7, 133], [2, 129]]) : phishTop.slice(0, 2)) : result?.top ?? [],
    result,
  };
  const live: GameLive | null =
    phase === 'game_live' && startsAt !== null && endsAt !== null
      ? { index, serverNow: jetzt, startsAt, endsAt, participants: 23, target: g.target, value, leaked, done, over: !!opts.over }
      : null;
  const after = phase === 'game_result';
  const label = phase === 'game_intro' ? 'Spiel starten' : phase === 'game_live' ? 'Spiel beenden' : tap ? 'Nachricht zeigen' : 'Anruf zeigen';
  const hint = phase === 'game_intro' ? 'Countdown 3, 2, 1, dann läuft das Spiel' : phase === 'game_live' ? 'beendet das Spiel vorzeitig und wertet aus' : null;
  return {
    state: {
      ...base,
      phase,
      game: gameView(kind, phase, startsAt, endsAt),
      kpis: tap ? (after ? kpis(55, 50, 70) : kpis(55, 50, 65)) : after ? kpis(60, 50, 60) : kpis(60, 55, 65),
      history: tap ? (after ? history : history.slice(0, 4)) : [...history, { label: 'Runde 3', practice: false, values: { U: 60, P: 55, Z: 65 } }],
    },
    control: {
      ...ctl,
      nextLabel: label,
      nextHint: hint,
      stepIndex: stepOf(index),
      game: g,
      note: tap ? null : 'Start ohne Ankündigung, während R3 noch aufgelöst wird. Überleitung: „… da klingelt das Telefon.“',
    },
    live,
  };
}

/* ---------- Fälle ---------- */

interface Fall {
  state: PublicState;
  control: ControlState;
  live?: GameLive | null;
  error?: string;
  busy?: boolean;
  connection?: GameStatus;
  confirm?: ConfirmKey;
  namesOpen?: boolean;
  interveneOpen?: boolean;
}

const inRound: PublicState = { ...base, round: round3, kpis: kpis(55, 50, 70), history };
const r3ctl: ControlState = { ...ctl, stepIndex: stepOf(4), media: cm('news', 'Zeitung') };
const verteilung = { A: 5, B: 13, C: 3 };
const reveal3 = {
  shares: shares(opts3, verteilung),
  effects: { U: 5, P: 5, Z: -10 },
  delayed: [],
  before: { U: 55, P: 50, Z: 70 },
  after: { U: 60, P: 55, Z: 60 },
};
const verlaufState: PublicState = {
  ...inRound,
  phase: 'revealed',
  kpis: kpis(60, 55, 60),
  votes: votes({ total: 21, counts: verteilung }),
  history: [...history, { label: 'Runde 3', practice: false, values: { U: 60, P: 55, Z: 60 } }],
  reveal: reveal3,
};

const finalState = (playing: boolean): PublicState => ({
  ...base,
  phase: 'final',
  kpis: kpis(72, 64, 58),
  media: abschluss,
  mediaPlay: { playing, token: playing ? 3 : 2 },
  history: [
    ...history,
    { label: 'Runde 3', practice: false, values: { U: 60, P: 55, Z: 60 } },
    { label: 'Spiel 2', practice: false, values: { U: 60, P: 50, Z: 55 } },
    { label: 'Runde 4', practice: false, values: { U: 66, P: 58, Z: 55 } },
    { label: 'Runde 5', practice: false, values: { U: 72, P: 64, Z: 58 } },
  ],
  final: {
    values: { U: 72, P: 64, Z: 58 },
    average: 64.7,
    ending: null,
    headline: { source: 'Wirtschaftsecho', kpi: 'U', title: 'Nordlicht Reisen auf Rekordkurs: KI treibt den Umsatz' },
    rounds: roundResults([{ A: 4, B: 15, C: 3 }, { A: 19, B: 2, C: 1 }, { A: 7, B: 7, C: 7 }, null, { A: 0, B: 0, C: 0 }]),
    games: [
      { index: 3, number: 1, title: 'Belege-Marathon', kind: 'tap', skipped: false, result: tapResult, winner: tapTop[0]! },
      { index: 5, number: 2, title: 'Phishing-Welle', kind: 'phishing', skipped: false, result: phishResult, winner: phishTop[0]! },
    ],
    media: abschluss,
  },
});
const finalCtl = (playing: boolean): ControlState => ({
  ...ctl,
  canNext: false,
  canSkip: false,
  nextLabel: 'Spiel ist zu Ende',
  stepIndex: steps.length,
  media: cm('video', 'Video', { canPlay: true, playing }),
});

const faelle: Record<string, Fall> = {
  lobby: {
    state: base,
    control: { ...ctl, canBack: false, canSkip: false, nextLabel: 'Nachricht zeigen' },
  },
  // Lobby mit der Zeile zur zuletzt auf dem Server gespeicherten Namensliste
  export: {
    state: base,
    control: { ...ctl, canBack: false, canSkip: false, nextLabel: 'Nachricht zeigen', lastExport: EXPORT },
  },
  // Proberunde: Teams-Nachricht, nichts abzuspielen
  'medium-nachricht': {
    state: { ...base, phase: 'media', round: practice, media: teams },
    control: { ...ctl, nextLabel: 'Frage zeigen', nextHint: 'öffnet zugleich die Abstimmung', stepIndex: 0, media: cm('teams', 'Nachricht', { canPlay: true }) },
  },
  // Runde 1: Video mit Datei, bereit
  'medium-bereit': {
    state: { ...base, phase: 'media', round: round1, media: videoR1, history: history.slice(0, 2) },
    control: { ...ctl, nextLabel: 'Szenario zeigen', stepIndex: 1, media: cm('video', 'Video', { canPlay: true, src: 'freya-anfrage.mp4' }) },
  },
  // dasselbe Video läuft
  'medium-laeuft': {
    state: { ...base, phase: 'media', round: round1, media: videoR1, mediaPlay: { playing: true, token: 1 }, history: history.slice(0, 2) },
    control: { ...ctl, nextLabel: 'Szenario zeigen', stepIndex: 1, media: cm('video', 'Video', { canPlay: true, playing: true, src: 'freya-anfrage.mp4' }) },
  },
  // Runde 4: Anruf ohne Datei, der Beamer zeigt das Skript
  'medium-ohne-datei': {
    state: { ...base, phase: 'media', round: round4, media: call, kpis: kpis(60, 50, 60), history: verlaufState.history },
    control: { ...ctl, nextLabel: 'Szenario zeigen', stepIndex: stepOf(6), media: cm('call', 'Anruf', { canPlay: true }) },
  },
  // Runde 3: Zeitung, Rollenhinweise aktiv
  'medium-zeitung': {
    state: { ...inRound, phase: 'media', media: news },
    control: { ...r3ctl, nextLabel: 'Szenario zeigen', media: cm('news', 'Zeitung', { canPlay: true }) },
  },
  // intro: Szenario steht oben, Weiter heißt "Frage zeigen" und öffnet zugleich die Abstimmung
  frage: {
    state: { ...inRound, phase: 'intro' },
    control: { ...r3ctl, nextLabel: 'Frage zeigen', nextHint: 'öffnet zugleich die Abstimmung' },
  },
  abstimmung: {
    state: { ...inRound, phase: 'voting', votes: votes({ total: 17, counts: { A: 5, B: 9, C: 3 } }) },
    control: { ...r3ctl, nextLabel: 'Abstimmung schließen', counts: { A: 5, B: 9, C: 3 } },
  },
  // Ohne Proberunde: im Fortschritt fehlt "Probe", Runde 1 folgt direkt auf die Lobby
  'ohne-probe': {
    state: { ...inRound, hasPractice: false, phase: 'voting', votes: votes({ total: 17, counts: { A: 5, B: 9, C: 3 } }) },
    control: { ...r3ctl, steps: steps.slice(1), stepIndex: stepOf(4) - 1, nextLabel: 'Abstimmung schließen', counts: { A: 5, B: 9, C: 3 } },
  },
  verlauf: {
    state: verlaufState,
    control: { ...r3ctl, nextLabel: 'Auflösung zeigen', counts: verteilung },
  },
  aufloesung: {
    state: {
      ...verlaufState,
      phase: 'resolution',
      resolution: { text: 'Wie viel darf KI allein entscheiden?', pointsTitle: null, points: [], stands: ['Governance & Risk', 'Rechtsberatung'] },
    },
    control: { ...r3ctl, nextLabel: 'Spiel 2 ankündigen', counts: verteilung, note: 'Bezug zur Autonomie-Skala aus dem TAB.' },
  },
  'verlauf-ohne-stimmen': {
    state: {
      ...inRound,
      phase: 'revealed',
      votes: votes({ total: 0, counts: { A: 0, B: 0, C: 0 } }),
      reveal: { shares: shares(opts3, {}), effects: {}, delayed: [], before: { U: 55, P: 50, Z: 70 }, after: { U: 55, P: 50, Z: 70 } },
    },
    control: { ...r3ctl, nextLabel: 'Auflösung zeigen', counts: {} },
  },
  'spiel1-ankuendigung': spiel('tap', 'game_intro'),
  'spiel1-live': spiel('tap', 'game_live'),
  'spiel1-countdown': spiel('tap', 'game_live', { countdown: true }),
  'spiel1-ergebnis': spiel('tap', 'game_result'),
  'spiel2-ankuendigung': spiel('phishing', 'game_intro'),
  'spiel2-live': spiel('phishing', 'game_live'),
  'spiel2-zeit-um': spiel('phishing', 'game_live', { over: true }),
  'spiel2-ergebnis': spiel('phishing', 'game_result'),
  bilanz: { state: finalState(false), control: finalCtl(false) },
  'bilanz-video': { state: finalState(true), control: finalCtl(true) },
  vier: {
    state: {
      ...base,
      phase: 'voting',
      round: { ...practice, options: optsVier },
      votes: votes({ total: 19, counts: { A: 4, B: 6, C: 2, D: 7 } }),
    },
    control: { ...ctl, stepIndex: 0, media: cm('teams', 'Nachricht'), nextLabel: 'Abstimmung schließen', counts: { A: 4, B: 6, C: 2, D: 7 } },
  },
  namen: {
    state: base,
    control: { ...ctl, canBack: false, canSkip: false, nextLabel: 'Nachricht zeigen' },
    namesOpen: true,
  },
  'namen-leer': {
    state: { ...base, playerCount: 0 },
    control: { ...ctl, canBack: false, canSkip: false, nextLabel: 'Nachricht zeigen', players: [], participants: [], groups: [0, 0, 0] },
    namesOpen: true,
  },
  'namen-leeren': {
    state: base,
    control: { ...ctl, canBack: false, canSkip: false, nextLabel: 'Nachricht zeigen' },
    namesOpen: true,
    confirm: 'clear',
  },
  // Handy: Abschnitt "Eingreifen" aufgeklappt, darin nur noch "Runde überspringen"
  eingreifen: {
    state: { ...inRound, phase: 'voting', votes: votes({ total: 17, counts: { A: 5, B: 9, C: 3 } }) },
    control: { ...r3ctl, nextLabel: 'Abstimmung schließen', counts: { A: 5, B: 9, C: 3 } },
    interveneOpen: true,
  },
  rueckfrage: {
    state: { ...inRound, phase: 'voting', votes: votes({ total: 17, counts: { A: 5, B: 9, C: 3 } }) },
    control: { ...r3ctl, nextLabel: 'Abstimmung schließen', counts: { A: 5, B: 9, C: 3 } },
    confirm: 'skip',
  },
  reset: {
    state: { ...inRound, phase: 'intro' },
    control: { ...r3ctl, nextLabel: 'Frage zeigen', nextHint: 'öffnet zugleich die Abstimmung', lastExport: EXPORT },
    confirm: 'reset',
  },
  fehler: {
    state: { ...inRound, phase: 'voting', votes: votes({ total: 17, counts: { A: 5, B: 9, C: 3 } }) },
    control: { ...r3ctl, nextLabel: 'Abstimmung schließen', counts: { A: 5, B: 9, C: 3 } },
    error: 'Der Server hat nicht geantwortet. Prüft den Stand und versucht es noch einmal.',
  },
  offline: {
    state: { ...inRound, phase: 'voting', votes: votes({ total: 17, counts: { A: 5, B: 9, C: 3 } }) },
    control: { ...r3ctl, nextLabel: 'Abstimmung schließen', counts: { A: 5, B: 9, C: 3 } },
    connection: 'offline',
  },
};

function Index() {
  const all = [...Object.keys(faelle), 'pin', 'dev'];
  return (
    <ControlFrame>
      <ul className="stack">
        {all.map((n) => (
          <li key={n}>
            <a href={`?fall=${n}`}>{n}</a>
          </li>
        ))}
      </ul>
    </ControlFrame>
  );
}

// ?folge=a,b,c: mehrere Fälle nacheinander; Taste "n"/"p" oder window.vorschauSchritt(n) schaltet.
// Weiter und Zurück der Moderation (Klick, Pfeiltasten) schalten ebenfalls, nach 60 ms wie eine Serverantwort.
function Folge({ namen }: { namen: string[] }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const w = window as unknown as { vorschauSchritt?: (n: number) => void };
    w.vorschauSchritt = (n) => setI(Math.min(namen.length - 1, Math.max(0, n)));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'n') setI((n) => Math.min(namen.length - 1, n + 1));
      if (e.key === 'p') setI((n) => Math.max(0, n - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [namen]);
  const onAction = (a: ControlAction) => {
    console.log('Aktion', a);
    if (a.type === 'next') window.setTimeout(() => setI((n) => Math.min(namen.length - 1, n + 1)), 60);
    if (a.type === 'back') window.setTimeout(() => setI((n) => Math.max(0, n - 1)), 60);
  };
  return <>{pick(namen[i]!, onAction)}</>;
}

function pick(name: string | null, onAction: (a: ControlAction) => void = (a) => console.log('Aktion', a)): ReactNode {
  if (name === 'pin') {
    return (
      <ControlFrame connection="connected">
        <PinForm onSubmit={() => {}} error="Die PIN stimmt nicht." />
      </ControlFrame>
    );
  }
  if (name === 'dev') return <DevView sessionCode="K7Q2" status="connected" />;
  const f = name ? faelle[name] : undefined;
  if (!f) return <Index />;
  return (
    <ControlView
      state={f.state}
      control={f.control}
      onAction={onAction}
      busy={f.busy ?? false}
      error={f.error ?? null}
      connection={f.connection ?? 'connected'}
      live={f.live ?? null}
      serverOffset={0}
      initialConfirm={f.confirm ?? null}
      initialNamesOpen={f.namesOpen ?? false}
      initialInterveneOpen={f.interveneOpen ?? false}
    />
  );
}

// ?rahmen=390x844 lädt den Fall in ein iframe dieser Größe; Chrome headless kann kein Fenster unter 500 px Breite
const params = new URLSearchParams(window.location.search);
const frame = /^(\d+)x(\d+)$/.exec(params.get('rahmen') ?? '');
const fall = params.get('fall');
const folge = (params.get('folge') ?? '').split(',').filter((k) => k in faelle);
// ?statisch=1 zeigt sofort den Endzustand aller Bewegungen (wie in preview-screen.tsx)
if (params.get('statisch')) {
  const style = document.createElement('style');
  style.textContent = '*,*::before,*::after{animation:none!important;transition:none!important}';
  document.head.appendChild(style);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {frame ? (
      <iframe
        src={`?fall=${fall ?? ''}${params.get('statisch') ? '&statisch=1' : ''}`}
        title="Vorschau"
        width={Number(frame[1])}
        height={Number(frame[2])}
        style={{ position: 'absolute', left: '50%', top: 0, transform: 'translateX(-50%)', border: 0 }}
      />
    ) : folge.length > 0 ? (
      <Folge namen={folge} />
    ) : (
      pick(fall)
    )}
  </StrictMode>,
);
