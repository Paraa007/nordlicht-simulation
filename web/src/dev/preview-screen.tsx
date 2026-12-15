// Vorschau der Beamer-Ansicht mit erfundenen Zuständen: /preview-screen.html?fall=<name>
// Ohne ?fall erscheint eine Liste aller Fälle. Nur für die Entwicklung, nicht Teil des Builds.
// Texte wie in content/scenario.json ("Mission Nordlicht"). Mediendateien kommen, falls sie in
// content/media/ liegen, über den Vite-Dev-Server; fehlen sie, zeigt der Beamer die Fassung ohne Datei.
// Wie in main.tsx: app.css zuerst, die Seite bringt screen.css selbst mit
import '../styles/app.css';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  Effects,
  FinalView,
  GameKind,
  GameLive,
  GameResultView,
  GameSummaryView,
  GameView,
  HistoryPoint,
  KpiView,
  MediaPlay,
  MediaView,
  OptionKey,
  OptionView,
  PublicState,
  ResolutionView,
  RevealView,
  RoundView,
  TopEntry,
  VoteView,
} from '@nordlicht/shared';
import { Shell } from '../components/Shell';
import { ScreenView } from '../pages/Screen';
import { WaitingView } from '../pages/screen/Phases';
import { EmptyCorner } from '../pages/screen/Parts';
import { setMediaResolver } from '../pages/screen/media/quelle';
import { roundResults, shares, type Counts } from './verteilung';

// ---- Mediendateien: nur was in content/media/ liegt, als Adresse des Vite-Dev-Servers (keine Kopie) ----
const DATEIEN = import.meta.glob('../../../content/media/*', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

/** Leiser Prüfton als WAV im Speicher (keine Datei): zeigt Anruf mit Ton und den Hinweis bei gesperrtem Ton */
function pruefton(sekunden: number): string {
  const rate = 8000;
  const n = rate * sekunden;
  const buf = new DataView(new ArrayBuffer(44 + n * 2));
  const text = (o: number, t: string) => [...t].forEach((c, i) => buf.setUint8(o + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  buf.setUint32(4, 36 + n * 2, true);
  text(8, 'WAVEfmt ');
  buf.setUint32(16, 16, true);
  buf.setUint16(20, 1, true);
  buf.setUint16(22, 1, true);
  buf.setUint32(24, rate, true);
  buf.setUint32(28, rate * 2, true);
  buf.setUint16(32, 2, true);
  buf.setUint16(34, 16, true);
  text(36, 'data');
  buf.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) buf.setInt16(44 + i * 2, Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 1500), true);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}
const PRUEFTON = 'vorschau-pruefton.wav';
let prueftonUrl: string | null = null;

setMediaResolver((datei) => {
  if (datei === PRUEFTON) return (prueftonUrl ??= pruefton(20));
  return DATEIEN[`../../../content/media/${datei}`] ?? `/media/${encodeURIComponent(datei)}`;
});

const JOIN = 'http://192.168.178.24:3200/vote?s=K7M2#k=beispiel-passwort';
const KPI_DEF = [
  { key: 'U', label: 'Umsatz' },
  { key: 'P', label: 'Publicity' },
  { key: 'Z', label: 'Kundenzufriedenheit' },
];

const v = (U: number, P: number, Z: number): Effects => ({ U, P, Z });
const START = v(50, 50, 50);

function kpis(values: Effects): KpiView[] {
  return KPI_DEF.map((k) => {
    const value = values[k.key] ?? 50;
    return { ...k, start: 50, value, delta: value - 50 };
  });
}

const opt = (key: OptionKey, label: string, description?: string): OptionView => ({ key, label, description });

interface RundeExtra {
  month?: string | null;
  hasMedia?: boolean;
  hasHints?: boolean;
  hasResolution?: boolean;
}

function round(
  index: number,
  number: number | null,
  title: string,
  situation: string | null,
  question: string,
  options: OptionView[],
  extra: RundeExtra = {},
): RoundView {
  const practice = number === null;
  return {
    index,
    id: index,
    number,
    total: 5,
    practice,
    title,
    month: extra.month ?? null,
    situation,
    question,
    options,
    hasMedia: extra.hasMedia ?? false,
    hasHints: extra.hasHints ?? false,
    hasResolution: extra.hasResolution ?? false,
  };
}
/** Dieselbe Runde ohne Proberunde davor: Position eins weiter vorn */
const ohneProbe = (r: RoundView): RoundView => ({ ...r, index: r.index - 1 });

// Ablauf wie in content/scenario.json: Probe, R1, R2, Spiel 1, R3, Spiel 2, R4, R6 (R5 ist abgeschaltet)
const R0 = round(0, null, 'Proberunde: Kick-off', null, 'Wie starten Sie?', [
  opt('A', 'Kaffee & Smalltalk'),
  opt('B', 'Direkt ins Thema'),
  opt('C', 'KI-Demo zum Einstieg'),
], { hasMedia: true });
const R1 = round(1, 1, 'Die Anfrage', 'Nordlicht will mit KI durchstarten und fragt KPMG um Rat.', 'Was empfehlen Sie Nordlicht?', [
  opt('A', 'Ein Vorzeigeprojekt starten'),
  opt('B', 'Workshops und Use Cases mit den Mitarbeitenden'),
  opt('C', 'Ein fertiges KI-Tool kaufen'),
], { hasMedia: true, hasResolution: true });
const R2 = round(2, 2, 'Die Prüfung', 'Jahresabschlussprüfung bei Nordlicht: Tausende Belege, wenig Zeit.', 'Wie gehen Sie vor?', [
  opt('A', 'Stichprobe wie immer'),
  opt('B', 'KI prüft alle Belege, das Team prüft die Auffälligkeiten'),
  opt('C', 'Überstunden und alles von Hand'),
], { month: 'März', hasMedia: true, hasResolution: true });
const R3 = round(4, 3, 'Die Schlagzeile', 'Der KI-Chatbot von Nordlicht verschenkt Rabatte, und die Presse berichtet.', 'Wie reagiert Nordlicht?', [
  opt('A', 'Bot abschalten und öffentlich entschuldigen'),
  opt('B', 'Bot weiterlaufen lassen, aber mit menschlicher Freigabe'),
  opt('C', 'Schweigen und aussitzen'),
], { month: 'Mai', hasMedia: true, hasHints: true, hasResolution: true });
const R4 = round(6, 4, 'Der Anruf', 'Ein Anruf, angeblich vom CFO: Er verlangt eine dringende, streng vertrauliche Überweisung.', 'Was raten Sie der Buchhaltung?', [
  opt('A', 'Überweisen'),
  opt('B', 'Über die bekannte Nummer zurückrufen und eine zweite Person freigeben lassen (Vier-Augen-Prinzip)'),
  opt('C', 'Zahlung stoppen und die IT-Sicherheit informieren'),
], { month: 'Juli', hasMedia: true, hasResolution: true });
const R6 = round(
  7,
  5,
  'Die Übernahme',
  'Nordlicht will das KI-Start-up Fjordly kaufen. Ein Wettbewerber ist auch interessiert, und die Gründer wollen in 48 Stunden eine Antwort.',
  'Wie beraten Sie Nordlicht?',
  [
    opt('A', 'Sofort kaufen, bevor die Konkurrenz zuschlägt'),
    opt('B', 'Kurz, aber gründlich prüfen: KI sortiert die Unterlagen vor, Fachleute für Finanzen, Steuern und Recht bewerten sie'),
    opt('C', 'Nicht kaufen, sondern erst kooperieren und die Software lizenzieren'),
  ],
  { month: 'Dezember', hasMedia: true, hasHints: true, hasResolution: true },
);
// R5 (abgeschaltet), nur für die Einblendung `board`
const R5 = round(7, 5, 'Projektende', 'Die KI-Tools sind eingeführt, aber die Mitarbeitenden nutzen sie kaum.', 'Was schlagen Sie vor?', [
  opt('A', 'Sofort Upselling'),
  opt('B', 'Mitarbeitende schulen'),
  opt('C', 'Übergabe und Ende'),
], { hasMedia: true });

// ---- Medien ----
const M_PROBE: MediaView = {
  kind: 'teams',
  chat: 'Team Nordlicht',
  sender: 'Lena Hartmann',
  role: 'Partnerin',
  text: 'Guten Morgen zusammen! Morgen um 9 Uhr ist unser Kick-off bei Nordlicht – die ganze Geschäftsführung ist dabei. Wie steigen wir ein?',
};
const M_R2: MediaView = {
  kind: 'teams',
  chat: 'Team Nordlicht',
  sender: 'Lena Hartmann',
  role: 'Partnerin',
  text: 'Hallo Team, Montag startet die Jahresabschlussprüfung bei Nordlicht. Stand heute: 48.000 Buchungsbelege, zwei Wochen Zeit – und der Finanzvorstand wünscht sich dieses Jahr schneller Ergebnisse. Wie gehen wir vor? Bitte bis heute Abend Rückmeldung 🙏',
};
const M_R1 = (src?: string): MediaView => ({
  kind: 'video',
  person: 'Freya Lindqvist',
  role: 'CEO',
  script:
    'Guten Tag, liebes Team. Ich mache es kurz: Unsere Konkurrenz redet nur noch über KI. Unsere Kundinnen und Kunden buchen immer öfter online, und mein Vorstand will bis Jahresende sehen, dass Nordlicht mithält. Budget ist da – ein Plan nicht. Und ich möchte nicht in ein Projekt stolpern, das am Ende keiner nutzt. Was empfehlen Sie mir: Womit fangen wir an?',
  durationSec: 28,
  ...(src ? { src } : {}),
});
const M_R3: MediaView = {
  kind: 'news',
  paper: 'Wirtschaftsecho',
  edition: 'Online-Ausgabe',
  section: 'Wirtschaft',
  headline: 'Polarlicht-Reise für 1 Euro: Nordlicht-Chatbot verschenkt Traumurlaub',
  subline: 'Ein Kunde überredete den KI-Kundenservice zu 99 Prozent Rabatt – das Video geht viral. Hunderte fordern jetzt denselben Preis.',
  botReply: 'Selbstverständlich! Ihr Preis: 1,00 €',
  closing: 'Nordlicht Reisen war für eine Stellungnahme zunächst nicht zu erreichen.',
};
const M_R4 = (src?: string): MediaView => ({
  kind: 'call',
  before: 'Sie sind für die Prüfung vor Ort bei Nordlicht. Der Leiter der Buchhaltung stellt einen Anruf auf laut.',
  caller: 'Eingehender Anruf: Henrik Dahl, CFO',
  script:
    'Hallo, hier ist Henrik. Hören Sie, ich habe nicht viel Zeit – ich sitze in Oslo in Vertragsverhandlungen. Wir übernehmen einen Partner, das ist streng vertraulich, nicht einmal Freya weiß schon Bescheid. Ich brauche bis zwölf Uhr eine Überweisung über 480.000 Euro an die Notarkanzlei. Die Kontodaten kommen gleich per Mail. Bitte sprechen Sie mit niemandem darüber – ich verlasse mich auf Sie. Danke!',
  after: 'Der Leiter der Buchhaltung fragt: „Das klang dringend. Was soll ich tun?“',
  durationSec: 30,
  ...(src ? { src } : {}),
});
const M_R5: MediaView = {
  kind: 'board',
  headline: 'Sechs Monate nach dem Start: KI-Assistent bei Nordlicht',
  figures: [
    { label: 'Lizenzen', value: '2.000' },
    { label: 'aktiv genutzt', value: '180' },
  ],
  quotesTitle: 'Stimmen aus der Befragung der Mitarbeitenden',
  quotes: [
    'Ich weiß nicht, wofür ich das im Alltag nutzen soll.',
    'Ich habe Sorge, dass ich etwas falsch mache.',
    'Keine Zeit, mich einzuarbeiten – die Buchungen laufen ja weiter.',
  ],
  message: { sender: 'Freya Lindqvist', role: 'CEO', text: 'Unser Projekt endet nächsten Monat. Wie geht es weiter?' },
};
const M_R6 = (src?: string): MediaView => ({
  kind: 'video',
  person: 'Freya Lindqvist',
  role: 'CEO',
  banner: 'EILMELDUNG: Wettbewerber bietet für KI-Start-up Fjordly',
  script:
    'Liebes KPMG-Team, ich habe eine einmalige Chance auf dem Tisch: ein junges KI-Start-up aus Berlin. Seine Software plant Reisen im Chat – in über 30 Sprachen, rund um die Uhr. Genau das, was unserem Kundenservice fehlt. Das Problem: Ein Wettbewerber hat auch ein Angebot abgegeben, und die Gründer wollen bis Donnerstag eine Antwort. Mein Bauch sagt: kaufen. Was sagt KPMG?',
  durationSec: 28,
  ...(src ? { src } : {}),
});
const M_BILANZ = (src?: string): MediaView => ({
  kind: 'video',
  person: 'Lena Hartmann',
  role: 'Partnerin',
  script:
    'Ein Jahr Nordlicht – und was für eins! Sie haben eine Prüfung gemeistert, eine Krise gelöst, einen Angriff abgewehrt und eine Übernahme begleitet. Genau so sieht unser Alltag bei KPMG aus: viele Fachbereiche, ein Team – und KI als Werkzeug, bei dem am Ende Menschen entscheiden. Lernen Sie die Menschen dahinter kennen: an unseren Ständen auf dem Karrieremarkt. Vielen Dank!',
  durationSec: 28,
  ...(src ? { src } : {}),
});

const STILL: MediaPlay = { playing: false, token: 0 };
const PLAY: MediaPlay = { playing: true, token: 1 };

// ---- Auflösungen ----
const RES_R1: ResolutionView = { text: 'Die CEO war ein KI-Avatar.', pointsTitle: null, points: [], stands: ['Strategie & Management', 'Data & AI'] };
const RES_R2: ResolutionView = { text: null, pointsTitle: null, points: [], stands: ['Wirtschaftsprüfung', 'Accounting & Controlling'] };
const RES_R4: ResolutionView = {
  text: 'Henrik Dahl saß zur selben Zeit im Büro nebenan. Die Stimme war KI-generiert.',
  pointsTitle: 'Warnsignale',
  points: ['Zeitdruck', 'Geheimhaltung', 'ungewöhnlicher Zahlungsweg'],
  stands: ['IT-Beratung', 'Governance & Risk'],
};
const RES_R6: ResolutionView = {
  text: 'Vor einem Unternehmenskauf prüfen Teams systematisch Finanzen, Steuern und Recht (Due Diligence). KI kann die Unterlagen vorsortieren, Bewertung und Empfehlung bleiben bei Menschen.',
  pointsTitle: null,
  points: [],
  stands: ['Transaktionsberatung', 'Steuerberatung', 'Rechtsberatung'],
};

// ---- Verlauf: Start, Probe, Runde 1, Runde 2, Spiel 1, Runde 3, Spiel 2, Runde 4, Runde 5 ----
const H_START: HistoryPoint = { label: 'Start', practice: false, values: START };
const H_PROBE: HistoryPoint = { label: 'Probe', practice: true, values: v(50, 50, 55) };
const P1 = v(60, 55, 55);
const P2 = v(65, 55, 60);
const S1 = v(65, 55, 65);
const P3 = v(65, 60, 55);
const S2 = v(65, 65, 60);
const P4 = v(70, 65, 65);
const P5 = v(75, 70, 70);
const LABELS = ['Runde 1', 'Runde 2', 'Spiel 1', 'Runde 3', 'Spiel 2', 'Runde 4', 'Runde 5'];
const hist = (...punkte: Effects[]): HistoryPoint[] => [
  H_START,
  H_PROBE,
  ...punkte.map((values, i) => ({ label: LABELS[i]!, practice: false, values })),
];

/** Stimmen; options nur, damit die Fälle zeigen, zu welcher Runde die Zahlen gehören */
function votes(p: { counts: VoteView['counts'] }, _options: OptionView[]): VoteView {
  const total = Object.values(p.counts ?? {}).reduce((s, n) => s + (n ?? 0), 0);
  return { total, counts: p.counts };
}

function base(p: Partial<PublicState>): PublicState {
  return {
    sessionCode: 'K7M2',
    title: 'Mission Nordlicht',
    client: 'Nordlicht Reisen',
    phase: 'lobby',
    playerCount: 23,
    hasPractice: true,
    round: null,
    game: null,
    media: null,
    mediaPlay: STILL,
    resolution: null,
    votes: null,
    kpis: kpis(START),
    history: [H_START],
    reveal: null,
    reaction: null,
    final: null,
    ...p,
  };
}

// Wirkung einer Runde: Anteile aus den Stimmen, effects sind hier nur erfunden
function reveal(options: OptionView[], counts: Counts, before: Effects, after: Effects, effects: Effects): RevealView {
  return { shares: shares(options, counts), effects, delayed: [], before, after };
}

const UNGLEICH: Counts = { A: 19, B: 2, C: 1 };
const GLEICH: Counts = { A: 7, B: 7, C: 7 };
const OHNE: Counts = { A: 0, B: 0, C: 0 };

/** Phase media einer Runde */
const medium = (r: RoundView, media: MediaView, play: MediaPlay = STILL, extra: Partial<PublicState> = {}) =>
  base({ phase: 'media', round: r, media, mediaPlay: play, ...extra });

// ---- Spiele ----
const top = (...e: [number, string, number][]): TopEntry[] => e.map(([number, name, value], i) => ({ rank: i + 1, number, name, value }));
const TAP_RESULT: GameResultView = {
  success: true,
  participants: 23,
  value: 812,
  target: 690,
  redTotal: null,
  missed: null,
  top: top([12, 'Mia', 214], [7, 'Ole', 198], [19, 'Ana', 190]),
  message: 'Geschafft: 812 Haken!',
  effects: { U: 0, P: 0, Z: 5 },
};
const PHISH_RESULT: GameResultView = {
  success: false,
  participants: 23,
  value: 171,
  target: 184,
  redTotal: 230,
  missed: 59,
  top: top([4, 'Jonas', 8412], [21, 'Lea', 9105], [12, 'Mia', 9870]),
  message: 'Schild gebrochen: 59 Angriffe sind durchgekommen.',
  effects: { U: 0, P: -5, Z: -5 },
};
function game(index: number, number: number, kind: GameKind, title: string, extra: Partial<GameView> = {}): GameView {
  return {
    index,
    id: 100 + number,
    number,
    total: 2,
    kind,
    title,
    month: kind === 'phishing' ? 'Juni' : null,
    texts:
      kind === 'tap'
        ? {
            intro: 'BELEGE-MARATHON: 48.000 Belege warten! Tippen Sie 20 Sekunden lang so schnell Sie können – gemeinsam schaffen wir 690 Haken.',
            success: 'Geschafft: [Anzahl] Haken!',
            failure: 'Knapp verfehlt: [Anzahl] von 690 Haken.',
            pointe:
              'Die KI-gestützte Analyse hat in derselben Zeit alle 48.000 Belege durchgesehen und 37 Auffälligkeiten markiert. Diese Fälle prüft jetzt Ihr Team.',
          }
        : {
            headline: 'ACHTUNG: Nordlicht wird angegriffen!',
            intro:
              '⚠️ SICHERHEITSALARM: Nordlicht Reisen wird mit Phishing-Nachrichten überflutet! Tippen Sie jede rote Meldung weg. Die grüne Nachricht Ihres Mandanten lassen Sie durch.',
            rule: 'Tippen Sie jede rote Meldung weg. Die grüne Nachricht Ihres Mandanten lassen Sie durch.',
            success: 'Schild gehalten! Nur [Anzahl] Angriffe sind durchgekommen.',
            failure: 'Schild gebrochen: [Anzahl] Angriffe sind durchgekommen.',
            pointe: 'KI-gestützte Filter fangen viele Angriffe ab, aber ob etwas echt ist, muss oft ein Mensch beurteilen.',
          },
    config:
      kind === 'tap'
        ? { kind: 'tap', countdownSec: 3, durationSec: 20, tapsPerPlayer: 30, minTarget: 30, maxTapsPerSec: 25, sendIntervalMs: 400, graceMs: 1000, effects: { success: { Z: 5 }, failure: { U: -5 } } }
        : {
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
          },
    stands: kind === 'phishing' ? ['IT-Beratung', 'Governance & Risk'] : [],
    participants: 23,
    target: kind === 'tap' ? 690 : 184,
    redTotal: kind === 'tap' ? null : 230,
    startsAt: null,
    endsAt: null,
    serverNow: Date.now(),
    result: null,
    ...extra,
  };
}
const G1 = game(3, 1, 'tap', 'Belege-Marathon');
const G2 = game(5, 2, 'phishing', 'Phishing-Welle');
const jetzt = Date.now();
const G1_LIVE = { ...G1, startsAt: jetzt - 8000, endsAt: jetzt + 12000, serverNow: jetzt };
const LIVE_G1: GameLive = { index: 3, serverNow: jetzt, startsAt: jetzt - 8000, endsAt: jetzt + 12000, participants: 23, target: 690, value: 377, leaked: 0, done: 0, over: false };

const summary = (g: GameView, result: GameResultView | null, skipped = false): GameSummaryView => ({
  index: g.index,
  number: g.number,
  title: g.title,
  kind: g.kind,
  skipped,
  result: skipped ? null : result,
  winner: skipped ? null : (result?.top[0] ?? null),
});

// ---- Bilanz ----
const HEADLINES = {
  U: 'Nordlicht Reisen auf Rekordkurs – KI treibt den Umsatz',
  P: 'Vorbild der Branche: Wie Nordlicht KI verantwortungsvoll einsetzt',
  Z: 'Kundinnen und Kunden lieben Nordlicht – Service mit KI und Herz',
};
function final(p: Partial<FinalView> & { values: Effects }): FinalView {
  return {
    average: Math.round(((p.values.U ?? 0) + (p.values.P ?? 0) + (p.values.Z ?? 0)) / 3),
    ending: null,
    headline: { source: 'Wirtschaftsecho', kpi: 'U', title: HEADLINES.U },
    rounds: roundResults([UNGLEICH, { A: 11, B: 5, C: 6 }, GLEICH, { A: 4, B: 15, C: 3 }, { A: 6, B: 13, C: 3 }]),
    games: [summary(G1, TAP_RESULT), summary(G2, PHISH_RESULT)],
    media: M_BILANZ('bilanz-lena-abschluss.mp4'),
    ...p,
  };
}
const FINAL_STATE = (p: Partial<PublicState> = {}, f: Partial<FinalView> = {}) =>
  base({
    phase: 'final',
    kpis: kpis(P5),
    history: hist(P1, P2, S1, P3, S2, P4, P5),
    final: final({ values: P5, ...f }),
    ...p,
  });

const CASES: Record<string, { state: PublicState | null; joinUrl?: string | null; offline?: boolean; live?: GameLive | null }> = {
  lobby: { state: base({}) },
  'lobby-leer': { state: base({ playerCount: 0 }), joinUrl: null },
  'lobby-eins': { state: base({ playerCount: 1 }) },
  'lobby-offline': { state: base({}), offline: true },

  // ---- media ----
  'media-teams': { state: medium(R0, M_PROBE) },
  'media-teams-r2': { state: medium(R2, M_R2, STILL, { kpis: kpis(P1), history: hist(P1) }) },
  'media-news': { state: medium(R3, M_R3, STILL, { kpis: kpis(S1), history: hist(P1, P2, S1) }) },
  'media-call': { state: medium(R4, M_R4()) },
  'media-call-laeuft': { state: medium(R4, M_R4(), PLAY) },
  'media-call-datei': { state: medium(R4, M_R4('r4-anruf-cfo.mp3')) },
  'media-call-datei-laeuft': { state: medium(R4, M_R4('r4-anruf-cfo.mp3'), PLAY) },
  // Prüfton aus dem Speicher: läuft der Ton ohne vorherige Bedienung, startet er stumm mit deutlichem Hinweis
  'media-call-pruefton': { state: medium(R4, M_R4(PRUEFTON), PLAY) },
  'media-video': { state: medium(R1, M_R1()) },
  'media-video-laeuft': { state: medium(R1, M_R1(), PLAY) },
  'media-video-datei': { state: medium(R1, M_R1('r1-ceo-anfrage.mp4')) },
  'media-video-datei-laeuft': { state: medium(R1, M_R1('r1-ceo-anfrage.mp4'), PLAY) },
  'media-video-eil': { state: medium(R6, M_R6(), PLAY) },
  'media-video-eil-datei': { state: medium(R6, M_R6('r6-ceo-uebernahme.mp4'), PLAY) },
  'media-video-fehlt': { state: medium(R1, M_R1('gibt-es-nicht.mp4')) },
  'media-board': { state: medium(R5, M_R5) },

  // ---- intro, voting mit und ohne Rollenhinweise ----
  'voting-probe': { state: base({ phase: 'voting', round: R0, votes: votes({ counts: { A: 4, B: 2, C: 1 } }, R0.options) }) },
  intro: { state: base({ phase: 'intro', round: R2, kpis: kpis(P1), history: hist(P1) }) },
  'intro-hinweis': { state: base({ phase: 'intro', round: R3, kpis: kpis(S1), history: hist(P1, P2, S1) }) },
  'intro-hinweis-lang': { state: base({ phase: 'intro', round: R6, kpis: kpis(P4), history: hist(P1, P2, S1, P3, S2, P4) }) },
  'intro-ohne-probe': { state: base({ phase: 'intro', round: ohneProbe(R1), hasPractice: false }) },
  voting: { state: base({ phase: 'voting', round: R1, history: [H_START, H_PROBE], votes: votes({ counts: { A: 9, B: 4, C: 7 } }, R1.options) }) },
  'voting-hinweis': {
    state: base({ phase: 'voting', round: R3, kpis: kpis(S1), history: hist(P1, P2, S1), votes: votes({ counts: { A: 3, B: 9, C: 2 } }, R3.options) }),
  },
  // Längste Frage der Mission: R6 mit Hinweisen und langen Optionen
  'voting-hinweis-lang': {
    state: base({ phase: 'voting', round: R6, kpis: kpis(P4), history: hist(P1, P2, S1, P3, S2, P4), votes: votes({ counts: { A: 3, B: 11, C: 5 } }, R6.options) }),
  },
  'voting-lang': {
    state: base({ phase: 'voting', round: R4, kpis: kpis(S2), history: hist(P1, P2, S1, P3, S2), votes: votes({ counts: { A: 1, B: 14, C: 6 } }, R4.options) }),
  },
  'voting-ohne-stimme': { state: base({ phase: 'voting', round: R1, history: [H_START, H_PROBE], votes: votes({ counts: OHNE }, R1.options) }) },

  // ---- revealed ----
  'revealed-probe': {
    state: base({
      phase: 'revealed',
      round: R0,
      kpis: kpis(v(50, 50, 55)),
      history: [H_START, H_PROBE],
      votes: votes({ counts: { A: 12, B: 5, C: 6 } }, R0.options),
      reveal: reveal(R0.options, { A: 12, B: 5, C: 6 }, START, v(50, 50, 55), { Z: 5 }),
    }),
  },
  revealed: {
    state: base({
      phase: 'revealed',
      round: R1,
      kpis: kpis(P1),
      history: hist(P1),
      votes: votes({ counts: UNGLEICH }, R1.options),
      reveal: reveal(R1.options, UNGLEICH, START, P1, { U: 10, P: 5, Z: 5 }),
    }),
  },
  // Nach Spiel 1: der Punkt „Spiel 1“ steht zwischen Runde 2 und Runde 3
  'revealed-nach-spiel': {
    state: base({
      phase: 'revealed',
      round: R3,
      kpis: kpis(P3),
      history: hist(P1, P2, S1, P3),
      votes: votes({ counts: { A: 5, B: 14, C: 3 } }, R3.options),
      reveal: reveal(R3.options, { A: 5, B: 14, C: 3 }, S1, P3, { P: 5, Z: -10 }),
    }),
  },
  'revealed-ohne-stimmen': {
    state: base({
      phase: 'revealed',
      round: R2,
      kpis: kpis(P1),
      history: hist(P1, P1),
      votes: votes({ counts: OHNE }, R2.options),
      reveal: reveal(R2.options, OHNE, P1, P1, {}),
    }),
  },

  // ---- resolution ----
  'resolution-punkte': {
    state: base({ phase: 'resolution', round: R4, kpis: kpis(P4), history: hist(P1, P2, S1, P3, S2, P4), resolution: RES_R4 }),
  },
  'resolution-kurz': { state: base({ phase: 'resolution', round: R1, kpis: kpis(P1), history: hist(P1), resolution: RES_R1 }) },
  'resolution-staende': { state: base({ phase: 'resolution', round: R2, kpis: kpis(P2), history: hist(P1, P2), resolution: RES_R2 }) },
  'resolution-lang': {
    state: base({ phase: 'resolution', round: R6, kpis: kpis(P5), history: hist(P1, P2, S1, P3, S2, P4, P5), resolution: RES_R6 }),
  },

  // ---- Spiele (Inhalt kommt aus games/GameStage, hier nur Kopfzeile und Übergänge) ----
  'spiel-intro': { state: base({ phase: 'game_intro', game: G1, kpis: kpis(P2), history: hist(P1, P2) }) },
  'spiel-live': { state: base({ phase: 'game_live', game: G1_LIVE, kpis: kpis(P2), history: hist(P1, P2) }), live: LIVE_G1 },
  'spiel-ergebnis': {
    state: base({ phase: 'game_result', game: { ...G1, result: TAP_RESULT }, kpis: kpis(S1), history: hist(P1, P2, S1) }),
  },
  'spiel2-intro': { state: base({ phase: 'game_intro', game: G2, kpis: kpis(P3), history: hist(P1, P2, S1, P3) }) },

  // ---- final ----
  final: { state: FINAL_STATE() },
  'final-publicity': {
    state: FINAL_STATE({ kpis: kpis(v(60, 85, 70)), history: hist(P1, P2, S1, P3, S2, P4, v(60, 85, 70)) }, {
      values: v(60, 85, 70),
      headline: { source: 'Wirtschaftsecho', kpi: 'P', title: HEADLINES.P },
    }),
  },
  // Spiel 2 übersprungen, Spiel 1 ohne Platzierung (niemand hat getippt)
  'final-ein-spiel': {
    state: FINAL_STATE({}, {
      games: [
        summary(G1, { ...TAP_RESULT, success: false, value: 0, top: [], message: 'Knapp verfehlt: 0 von 690 Haken.' }),
        summary(G2, null, true),
      ],
    }),
  },
  'final-ohne-spiele': { state: FINAL_STATE({}, { games: [summary(G1, null, true), summary(G2, null, true)] }) },
  // Runde 3 übersprungen: kein Punkt im Diagramm, in der Liste „übersprungen“
  'final-luecke': {
    state: FINAL_STATE(
      {
        history: [H_START, H_PROBE, ...[P1, P2, S1].map((values, i) => ({ label: LABELS[i]!, practice: false, values })), { label: 'Spiel 2', practice: false, values: S2 }, { label: 'Runde 4', practice: false, values: P4 }, { label: 'Runde 5', practice: false, values: P5 }],
      },
      { rounds: roundResults([{ A: 4, B: 14, C: 4 }, { A: 3, B: 5, C: 14 }, null, { A: 6, B: 10, C: 6 }, { A: 7, B: 8, C: 7 }]) },
    ),
  },
  // Ältere Szenarien: Ende statt Schlagzeile, keine Spiele
  'final-alt': {
    state: FINAL_STATE({}, {
      headline: null,
      ending: { title: 'Nordlicht testet KI im Kundenservice', text: 'Solide, aber da wäre mehr drin gewesen.' },
      games: [],
      media: null,
    }),
  },
  'final-video': { state: FINAL_STATE({ mediaPlay: PLAY }) },
  'final-video-ohne-datei': { state: FINAL_STATE({ mediaPlay: PLAY }, { media: M_BILANZ() }) },

  warten: { state: null },
  'warten-offline': { state: null, offline: true },
};

// Ablauf einer Runde mit allen Phasen, ein Schritt alle 1,8 s. Das Diagramm darf in revealed nicht neu
// eingehängt werden, sonst wächst der neue Punkt nicht oder an der falschen Stelle.
const R1_VOTES = votes({ counts: { A: 13, B: 6, C: 4 } }, R1.options);
const R2_VOTES = votes({ counts: { A: 11, B: 5, C: 6 } }, R2.options);
const WECHSEL: PublicState[] = [
  medium(R1, M_R1()),
  base({ phase: 'intro', round: R1, history: [H_START, H_PROBE] }),
  base({ phase: 'voting', round: R1, history: [H_START, H_PROBE], votes: R1_VOTES }),
  base({
    phase: 'revealed',
    round: R1,
    kpis: kpis(P1),
    history: hist(P1),
    votes: R1_VOTES,
    reveal: reveal(R1.options, { A: 13, B: 6, C: 4 }, START, P1, { U: 10, P: 5, Z: 5 }),
  }),
  base({ phase: 'resolution', round: R1, kpis: kpis(P1), history: hist(P1), resolution: RES_R1 }),
  medium(R2, M_R2, STILL, { kpis: kpis(P1), history: hist(P1) }),
  base({ phase: 'intro', round: R2, kpis: kpis(P1), history: hist(P1) }),
  base({ phase: 'voting', round: R2, kpis: kpis(P1), history: hist(P1), votes: R2_VOTES }),
  base({
    phase: 'revealed',
    round: R2,
    kpis: kpis(P2),
    history: hist(P1, P2),
    votes: R2_VOTES,
    reveal: reveal(R2.options, { A: 11, B: 5, C: 6 }, P1, P2, { U: 5, Z: 5 }),
  }),
];

/** Prüfhilfe: schreibt pro Schritt ins body-Attribut data-wechsel, welche Phase gerade steht */
function Wechsel() {
  const [i, setI] = useState(0);
  const state = WECHSEL[i]!;
  useEffect(() => {
    const next = i < WECHSEL.length - 1 ? setTimeout(() => setI(i + 1), 1800) : undefined;
    const log = document.body.dataset.wechsel;
    document.body.dataset.wechsel = `${log ? `${log} ` : ''}${state.phase}-${state.round?.index}`;
    return () => clearTimeout(next);
  }, [i, state]);
  return <ScreenView state={state} joinUrl={JOIN} />;
}

// Schritte von Hand: ?fall=schritte, dann Pfeil rechts/links oder window.vorschauSchritt(n) (für die Bildfolgen).
// Enthält Abspielen und Anhalten eines Mediums, eine Live-Änderung der Stimmen und am Ende die Bilanz mit Video.
const SCHRITTE: PublicState[] = [
  CASES.lobby!.state!,
  medium(R4, M_R4('r4-anruf-cfo.mp3')),
  medium(R4, M_R4('r4-anruf-cfo.mp3'), { playing: true, token: 1 }),
  medium(R4, M_R4('r4-anruf-cfo.mp3'), { playing: false, token: 1 }),
  medium(R4, M_R4('r4-anruf-cfo.mp3'), { playing: true, token: 2 }),
  ...WECHSEL.slice(1, 5),
  FINAL_STATE(),
  FINAL_STATE({ mediaPlay: { playing: true, token: 3 } }),
  FINAL_STATE({ mediaPlay: { playing: false, token: 3 } }),
];

function Schritte() {
  const [i, setI] = useState(() => Math.min(SCHRITTE.length - 1, Math.max(0, Number(new URLSearchParams(window.location.search).get('schritt')) || 0)));
  useEffect(() => {
    const w = window as unknown as { vorschauSchritt?: (n: number) => void };
    w.vorschauSchritt = (n) => setI(Math.min(SCHRITTE.length - 1, Math.max(0, n)));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setI((n) => Math.min(SCHRITTE.length - 1, n + 1));
      if (e.key === 'ArrowLeft') setI((n) => Math.max(0, n - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    document.body.dataset.schritt = String(i);
  }, [i]);
  return <ScreenView state={SCHRITTE[i]!} joinUrl={JOIN} />;
}

function Preview() {
  const name = new URLSearchParams(window.location.search).get('fall');
  if (name === 'wechsel') return <Wechsel />;
  if (name === 'schritte') return <Schritte />;
  const c = name ? CASES[name] : undefined;
  if (!c) {
    return (
      <div className="shell shell-phone">
        <main className="shell-main stack">
          <h1 className="h2">Vorschau Beamer</h1>
          {name && <p className="lead">Den Fall "{name}" gibt es nicht.</p>}
          <p className="lead">Mediendateien gefunden: {Object.keys(DATEIEN).length ? Object.keys(DATEIEN).map((k) => k.split('/').pop()).join(', ') : 'keine'}</p>
          <ul className="stack">
            {[...Object.keys(CASES), 'wechsel', 'schritte'].map((k) => (
              <li key={k}>
                <a href={`?fall=${k}`}>{k}</a>
              </li>
            ))}
          </ul>
        </main>
      </div>
    );
  }
  if (!c.state) {
    return (
      <Shell variant="screen" className="scr" right={<EmptyCorner />}>
        <WaitingView offline={c.offline} />
      </Shell>
    );
  }
  return <ScreenView state={c.state} joinUrl={c.joinUrl === undefined ? JOIN : c.joinUrl} offline={c.offline} live={c.live ?? null} />;
}

// Für Bildschirmfotos: ?w=1920&h=1080 legt die Fläche oben links fest, egal wie groß das Fenster gerade ist
const root = document.getElementById('root')!;
const params = new URLSearchParams(window.location.search);
const fixW = Number(params.get('w'));
const fixH = Number(params.get('h'));
if (fixW > 0 && fixH > 0) Object.assign(root.style, { right: 'auto', bottom: 'auto', width: `${fixW}px`, height: `${fixH}px` });
// ?statisch=1 zeigt sofort den Endzustand aller Bewegungen (die Animationen laufen nur "from")
if (params.get('statisch')) {
  const style = document.createElement('style');
  style.textContent = '*,*::before,*::after{animation:none!important;transition:none!important}';
  document.head.appendChild(style);
}

createRoot(root).render(
  <StrictMode>
    <Preview />
  </StrictMode>,
);
