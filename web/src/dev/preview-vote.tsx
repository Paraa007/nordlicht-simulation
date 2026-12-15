// Vorschau für /vote mit erfundenen Zuständen: /preview-vote.html?fall=<name>
// Texte wie in content/scenario.json (Mission Nordlicht, Anrede "Sie").
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  Ack,
  FinalView,
  GameSummaryView,
  GameView,
  HintView,
  MeState,
  MyGameState,
  OptionView,
  PublicState,
  ResolutionView,
  RoundView,
  VoteView as Votes,
} from '@nordlicht/shared';
import type { GameStatus } from '../lib/useGame';
import { VoteView, type CodeEntry, type VotePreset } from '../pages/Vote';
import { shares } from './verteilung';
import '../styles/app.css';

const CODE = 'K7Q2';

const kpis = (u: number, p: number, z: number): PublicState['kpis'] => [
  { key: 'U', label: 'Umsatz', start: 50, value: u, delta: u - 50 },
  { key: 'P', label: 'Publicity', start: 50, value: p, delta: p - 50 },
  { key: 'Z', label: 'Kundenzufriedenheit', start: 50, value: z, delta: z - 50 },
];

// ---- Runden wie in der Mission (Position in rounds[]: 0 Probe, 1 R1, 2 R2, 3 Spiel 1, 4 R3, 5 Spiel 2, 6 R4, 7 R6) ----

const OPTS_PROBE: OptionView[] = [
  { key: 'A', label: 'Kaffee & Smalltalk' },
  { key: 'B', label: 'Direkt ins Thema' },
  { key: 'C', label: 'KI-Demo zum Einstieg' },
];
const OPTS_R1: OptionView[] = [
  { key: 'A', label: 'Ein Vorzeigeprojekt starten' },
  { key: 'B', label: 'Workshops und Use Cases mit den Mitarbeitenden' },
  { key: 'C', label: 'Ein fertiges KI-Tool kaufen' },
];
const OPTS_R2: OptionView[] = [
  { key: 'A', label: 'Stichprobe wie immer' },
  { key: 'B', label: 'KI prüft alle Belege, das Team prüft die Auffälligkeiten' },
  { key: 'C', label: 'Überstunden und alles von Hand' },
];
const OPTS_R3: OptionView[] = [
  { key: 'A', label: 'Bot abschalten und öffentlich entschuldigen' },
  { key: 'B', label: 'Bot weiterlaufen lassen, aber mit menschlicher Freigabe' },
  { key: 'C', label: 'Schweigen und aussitzen' },
];
const OPTS_R4: OptionView[] = [
  { key: 'A', label: 'Überweisen' },
  { key: 'B', label: 'Über die bekannte Nummer zurückrufen und eine zweite Person freigeben lassen (Vier-Augen-Prinzip)' },
  { key: 'C', label: 'Zahlung stoppen und die IT-Sicherheit informieren' },
];
const OPTS_R6: OptionView[] = [
  { key: 'A', label: 'Sofort kaufen, bevor die Konkurrenz zuschlägt' },
  { key: 'B', label: 'Kurz, aber gründlich prüfen: KI sortiert die Unterlagen vor, Fachleute für Finanzen, Steuern und Recht bewerten sie' },
  { key: 'C', label: 'Nicht kaufen, sondern erst kooperieren und die Software lizenzieren' },
];
const OPTS_4_LANG: OptionView[] = [
  { key: 'A', label: 'Interview geben und KPMG als Vorreiter für KI im Mittelstand ins Rampenlicht stellen' },
  { key: 'B', label: 'Den Mandanten in den Vordergrund rücken und gemeinsam über die Erfahrungen sprechen' },
  { key: 'C', label: 'Kein Kommentar, bis das Projekt sauber abgeschlossen und intern abgestimmt ist' },
  { key: 'D', label: 'Eine schriftliche Stellungnahme mit der Rechtsabteilung des Mandanten vorbereiten' },
];

const runde = (extra: Partial<RoundView>): RoundView => ({
  index: 1,
  id: 1,
  number: 1,
  total: 5,
  practice: false,
  title: 'Die Anfrage',
  month: null,
  situation: 'Nordlicht will mit KI durchstarten und fragt KPMG um Rat.',
  question: 'Was empfehlen Sie Nordlicht?',
  options: OPTS_R1,
  hasMedia: true,
  hasHints: false,
  hasResolution: true,
  ...extra,
});

const PROBE = runde({ index: 0, id: 0, number: null, practice: true, title: 'Proberunde: Kick-off', situation: null, question: 'Wie starten Sie?', options: OPTS_PROBE, hasResolution: false });
const R1 = runde({});
const R2 = runde({ index: 2, id: 2, number: 2, title: 'Die Prüfung', month: 'März', situation: 'Jahresabschlussprüfung bei Nordlicht: Tausende Belege, wenig Zeit.', question: 'Wie gehen Sie vor?', options: OPTS_R2 });
const R3 = runde({ index: 4, id: 3, number: 3, title: 'Die Schlagzeile', month: 'Mai', situation: 'Der KI-Chatbot von Nordlicht verschenkt Rabatte, und die Presse berichtet.', question: 'Wie reagiert Nordlicht?', options: OPTS_R3, hasHints: true });
const R4 = runde({ index: 6, id: 4, number: 4, title: 'Der Anruf', month: 'Juli', situation: 'Ein Anruf, angeblich vom CFO: Er verlangt eine dringende, streng vertrauliche Überweisung.', question: 'Was raten Sie der Buchhaltung?', options: OPTS_R4 });
const R6 = runde({
  index: 7,
  id: 6,
  number: 5,
  title: 'Die Übernahme',
  month: 'Dezember',
  situation: 'Nordlicht will das KI-Start-up Fjordly kaufen. Ein Wettbewerber ist auch interessiert, und die Gründer wollen in 48 Stunden eine Antwort.',
  question: 'Wie beraten Sie Nordlicht?',
  options: OPTS_R6,
  hasHints: true,
});
const R_LANG = runde({ title: 'Presse', number: 4, question: 'Eine Journalistin fragt nach dem KI-Projekt. Wie reagieren Sie?', options: OPTS_4_LANG });

// Rollenhinweise: R3 je Gruppe, R6 mit dem längsten Text (Steuern)
const HINT_R3: HintView[] = [
  { label: 'Recht', text: 'Wir müssen prüfen, ob die Zusagen des Bots eingehalten werden müssen.' },
  { label: 'IT', text: 'Der Bot lässt sich so einstellen, dass Rabatte nur nach menschlicher Freigabe rausgehen.' },
  { label: 'Kommunikation', text: 'Die Presse wartet auf ein Statement.' },
];
const HINT_R6_STEUERN: HintView = {
  label: 'Steuern',
  text: 'Wie der Kauf aufgesetzt wird, entscheidet mit darüber, wie viel Steuern anfallen – das braucht Zeit zur Prüfung.',
};

const RES_R4: ResolutionView = {
  text: 'Henrik Dahl saß zur selben Zeit im Büro nebenan. Die Stimme war KI-generiert.',
  pointsTitle: 'Warnsignale',
  points: ['Zeitdruck', 'Geheimhaltung', 'ungewöhnlicher Zahlungsweg'],
  stands: ['IT-Beratung', 'Governance & Risk'],
};
const RES_R2: ResolutionView = { text: null, pointsTitle: null, points: [], stands: ['Wirtschaftsprüfung', 'Accounting & Controlling'] };
const RES_R6: ResolutionView = {
  text: 'Vor einem Unternehmenskauf prüfen Teams systematisch Finanzen, Steuern und Recht (Due Diligence).',
  pointsTitle: null,
  points: [],
  stands: ['Transaktionsberatung', 'Steuerberatung', 'Rechtsberatung'],
};

const votes = (extra: Partial<Votes> = {}): Votes => ({ total: 17, counts: null, ...extra });

const base: PublicState = {
  sessionCode: CODE,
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
  history: [{ label: 'Start', practice: false, values: { U: 50, P: 50, Z: 50 } }],
  reveal: null,
  reaction: null,
  final: null,
};

const TEAMS_PROBE: PublicState['media'] = {
  kind: 'teams',
  chat: 'Team Nordlicht',
  sender: 'Lena Hartmann',
  role: 'Partnerin',
  text: 'Guten Morgen zusammen! Morgen um 9 Uhr ist unser Kick-off bei Nordlicht. Wie steigen wir ein?',
};
const NEWS_R3: PublicState['media'] = {
  kind: 'news',
  paper: 'Wirtschaftsecho',
  edition: 'Online-Ausgabe',
  section: 'Wirtschaft',
  headline: 'Polarlicht-Reise für 1 Euro: Nordlicht-Chatbot verschenkt Traumurlaub',
  subline: 'Ein Kunde überredete den KI-Kundenservice zu 99 Prozent Rabatt.',
  botReply: 'Selbstverständlich! Ihr Rabatt von 99 % ist bestätigt.',
  closing: 'Nordlicht war für eine Stellungnahme nicht erreichbar.',
};
const VIDEO_R6: PublicState['media'] = {
  kind: 'video',
  person: 'Freya Lindqvist',
  role: 'CEO',
  banner: 'EILMELDUNG: Wettbewerber bietet für KI-Start-up Fjordly',
  script: 'Liebes KPMG-Team, ich habe eine einmalige Chance auf dem Tisch.',
};

const meOut: MeState = { joined: false, name: null, number: null, vote: null, group: null, hint: null, game: null };
const meIn = (vote: MeState['vote'] = null, extra: Partial<MeState> = {}): MeState => ({
  joined: true,
  name: 'Mia',
  number: 7,
  vote,
  group: 0,
  hint: null,
  game: null,
  ...extra,
});

// ---- Zustände je Phase ----
const medium = (round: RoundView, media: PublicState['media']): PublicState => ({ ...base, phase: 'media', round, media });
const intro = (round: RoundView): PublicState => ({ ...base, phase: 'intro', round });
const abstimmung = (round: RoundView): PublicState => ({ ...base, phase: 'voting', round, votes: votes() });
const aufloesung = (round: RoundView, resolution: ResolutionView): PublicState => ({
  ...base,
  phase: 'resolution',
  round,
  votes: votes({ counts: { A: 3, B: 10, C: 4 } }),
  kpis: kpis(58, 55, 61),
  resolution,
  reveal: {
    shares: shares(round.options, { A: 3, B: 10, C: 4 }),
    effects: { U: 2, P: 1, Z: 3 },
    delayed: [],
    before: { U: 56, P: 54, Z: 58 },
    after: { U: 58, P: 55, Z: 61 },
  },
});
const verlauf = (round: RoundView): PublicState => ({
  ...base,
  phase: 'revealed',
  round,
  votes: votes({ counts: { A: 6, B: 8, C: 3 } }),
  kpis: kpis(65, 55, 45),
  reveal: {
    shares: shares(round.options, { A: 6, B: 8, C: 3 }),
    effects: { P: 5, Z: 5 },
    delayed: [],
    before: { U: 65, P: 50, Z: 50 },
    after: { U: 65, P: 55, Z: 45 },
  },
});

// ---- Spiele ----
const TAP_CONFIG: GameView['config'] = {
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
const spielIntro: GameView = {
  index: 3,
  id: 101,
  number: 1,
  total: 2,
  kind: 'tap',
  title: 'Belege-Marathon',
  month: null,
  texts: {
    intro: 'BELEGE-MARATHON: 48.000 Belege warten! Tippen Sie 20 Sekunden lang so schnell Sie können – gemeinsam schaffen wir 360 Haken.',
    success: 'Geschafft: [Anzahl] Haken!',
    failure: 'Knapp verfehlt: [Anzahl] von 360 Haken.',
    pointe: 'Die KI-gestützte Analyse hat in derselben Zeit alle 48.000 Belege durchgesehen.',
  },
  config: TAP_CONFIG,
  stands: [],
  participants: 12,
  target: 360,
  redTotal: null,
  startsAt: null,
  endsAt: null,
  serverNow: Date.now(),
  result: null,
};

const spiel1 = (mitMia: boolean): GameSummaryView => {
  const top = [
    { rank: 1, number: 3, name: 'Jonas', value: 61 },
    { rank: 2, number: mitMia ? 7 : 12, name: mitMia ? 'Mia' : 'Lea', value: 54 },
    { rank: 3, number: 9, name: 'Aylin', value: 50 },
  ];
  return {
    index: 3,
    number: 1,
    title: 'Belege-Marathon',
    kind: 'tap',
    skipped: false,
    winner: top[0]!,
    result: {
      success: true,
      participants: 12,
      value: 412,
      target: 360,
      redTotal: null,
      missed: null,
      top,
      message: 'Geschafft: 412 Haken!',
      effects: { U: 0, P: 0, Z: 5 },
    },
  };
};
const spiel2 = (mitMia: boolean, skipped = false): GameSummaryView => {
  const top = [
    { rank: 1, number: mitMia ? 7 : 4, name: mitMia ? 'Mia' : 'Tim', value: 8400 },
    { rank: 2, number: 3, name: 'Jonas', value: 9150 },
    { rank: 3, number: 11, name: 'Sara', value: 10320 },
  ];
  if (skipped) return { index: 5, number: 2, title: 'Phishing-Welle', kind: 'phishing', skipped: true, result: null, winner: null };
  return {
    index: 5,
    number: 2,
    title: 'Phishing-Welle',
    kind: 'phishing',
    skipped: false,
    winner: top[0]!,
    result: {
      success: false,
      participants: 12,
      value: 88,
      target: 96,
      redTotal: 120,
      missed: 32,
      top,
      message: 'Schild gebrochen: 32 Angriffe sind durchgekommen.',
      effects: { U: 0, P: -5, Z: -5 },
    },
  };
};

const bilanz = (games: GameSummaryView[], ending: FinalView['ending'] = null): PublicState => ({
  ...base,
  phase: 'final',
  kpis: kpis(72, 41, 50),
  media: { kind: 'video', person: 'Lena Hartmann', role: 'Partnerin', script: 'Ein Jahr Nordlicht, und was für eins!', durationSec: 28 },
  final: {
    values: { U: 72, P: 41, Z: 50 },
    average: 54.3,
    ending,
    headline: { source: 'Wirtschaftsecho', kpi: 'U', title: 'Nordlicht Reisen auf Rekordkurs – KI treibt den Umsatz' },
    rounds: [],
    games,
    media: null,
  },
});

interface Fall {
  state: PublicState | null;
  me: MeState | null;
  status?: GameStatus;
  joinCode?: string;
  codeEntry?: CodeEntry;
  preset?: VotePreset;
}

const faelle: Record<string, Fall> = {
  beitritt: { state: base, me: meOut, joinCode: CODE },
  'beitritt-fehler': { state: base, me: meOut, joinCode: CODE, preset: { name: 'Mia', joinError: 'name' } },
  veraltet: { state: base, me: meOut, joinCode: 'ALT1' },
  'ohne-code': { state: base, me: meOut, joinCode: '' },
  // Beitritt ohne QR-Code: /vote ohne ?s= oder mit abgelehntem Code
  'code-leer': { state: null, me: null, status: 'need-code', joinCode: '', codeEntry: { error: null, stale: false, busy: false } },
  'code-fehler': { state: null, me: null, status: 'code-error', joinCode: 'K7Q9', codeEntry: { error: 'code', stale: false, busy: false } },
  'code-zu-oft': { state: null, me: null, status: 'rate-limited', joinCode: 'K7Q9', codeEntry: { error: 'rate', stale: false, busy: false } },
  'code-senden': { state: null, me: null, status: 'connecting', joinCode: 'K7Q2', codeEntry: { error: null, stale: false, busy: true } },
  // Nach einem Reset mit neuem Code: Hinweis zum alten Durchgang über der Eingabe
  'code-veraltet': { state: null, me: null, status: 'code-error', joinCode: 'ALT1', codeEntry: { error: null, stale: true, busy: false } },
  verbinden: { state: null, me: null, status: 'connecting' },
  lobby: { state: base, me: meIn() },

  // media: das Medium läuft nur auf dem Beamer, das Handy bittet nach vorn
  medium: { state: medium(PROBE, TEAMS_PROBE), me: meIn() },
  'medium-rolle': { state: medium(R3, NEWS_R3), me: meIn(null, { hint: HINT_R3[0]! }) },
  'medium-rolle-lang': { state: medium(R6, VIDEO_R6), me: meIn(null, { group: 1, hint: HINT_R6_STEUERN }) },

  intro: { state: intro(R1), me: meIn() },
  'intro-rolle': { state: intro(R3), me: meIn(null, { group: 1, hint: HINT_R3[1]! }) },
  'intro-rolle-lang': { state: intro(R6), me: meIn(null, { group: 1, hint: HINT_R6_STEUERN }) },

  abstimmung: { state: abstimmung(R1), me: meIn() },
  auswahl: { state: abstimmung(R1), me: meIn(), preset: { selected: 'B' } },
  senden: { state: abstimmung(R1), me: meIn(), preset: { selected: 'B', sending: true } },
  'senden-fehler': { state: abstimmung(R1), me: meIn(), preset: { selected: 'B', voteError: 'timeout' } },
  abgestimmt: { state: abstimmung(R1), me: meIn('B') },
  aendern: { state: abstimmung(R1), me: meIn('B'), preset: { selected: 'C' } },
  // Abstimmung mit Rollenhinweis über der Frage; R6 ist der längste Fall (Hinweis und Antworten)
  'abstimmung-rolle': { state: abstimmung(R3), me: meIn(null, { group: 2, hint: HINT_R3[2]! }) },
  'abstimmung-rolle-lang': { state: abstimmung(R6), me: meIn(null, { group: 1, hint: HINT_R6_STEUERN }) },
  'abgestimmt-rolle-lang': { state: abstimmung(R6), me: meIn('B', { group: 1, hint: HINT_R6_STEUERN }) },
  'vier-lang': { state: abstimmung(R_LANG), me: meIn('B'), preset: { selected: 'C' } },
  'vier-lang-fehler': { state: abstimmung(R_LANG), me: meIn(), preset: { selected: 'D', voteError: 'offline' } },
  'vier-lang-intro': { state: intro(R_LANG), me: meIn() },

  // Nach dem Schließen zeigt das Handy nur die eigene Stimme, keine Verteilung und keine Kennzahlen
  verlauf: { state: verlauf(R2), me: meIn('B') },
  'verlauf-ohne': { state: verlauf(R2), me: meIn() },
  'probe-ergebnis': { state: verlauf(PROBE), me: meIn('A') },
  // Ohne Proberunde: die erste Runde heißt "Runde 1 von 5"
  'ohne-probe': { state: { ...intro(runde({ index: 0 })), hasPractice: false }, me: meIn() },

  // resolution: eigene Stimme, Hinweis nach vorn, passende Stände
  aufloesung: { state: aufloesung(R4, RES_R4), me: meIn('B') },
  'aufloesung-nur-staende': { state: aufloesung(R2, RES_R2), me: meIn('B') },
  'aufloesung-ohne-stimme': { state: aufloesung(R6, RES_R6), me: meIn() },
  'aufloesung-lang': { state: aufloesung(R6, RES_R6), me: meIn('B') },

  // Spielrunde: GamePlay (vote/games/) übernimmt
  'spiel-intro': { state: { ...base, phase: 'game_intro', game: spielIntro }, me: meIn() },

  // Bilanz ohne Verteilung (die steht auf der Leinwand), dazu die eigenen Plätze in den Spielen
  bilanz: { state: bilanz([spiel1(false), spiel2(false)]), me: meIn() },
  'bilanz-plaetze': { state: bilanz([spiel1(true), spiel2(true)]), me: meIn() },
  'bilanz-uebersprungen': { state: bilanz([spiel1(true), spiel2(false, true)]), me: meIn() },
  'bilanz-ende': {
    state: bilanz([spiel1(true), spiel2(true)], { title: 'Nordlicht wächst mit KI', text: 'Solide Arbeit mit klaren Regeln.' }),
    me: meIn(),
  },
  // Aus me.game, wenn die Top 3 die Person nicht enthält (es gibt je Art nur ein Spiel)
  'bilanz-me-game': {
    state: bilanz([spiel1(false), spiel2(false)]),
    me: meIn(null, { game: { kind: 'phishing', playing: false, done: true, closed: 10, leaked: 0, greenTapped: 0, totalMs: 11240, ranked: true, rank: 5 } as MyGameState }),
  },

  // Verbindung weg: Hinweis oben, der letzte Stand bleibt stehen, bis der Server neu schickt
  offline: { state: abstimmung(R1), me: meIn('A'), status: 'offline' },
  'offline-medium': { state: medium(R3, NEWS_R3), me: meIn(null, { hint: HINT_R3[0]! }), status: 'offline' },
  'offline-rolle': { state: abstimmung(R6), me: meIn(null, { group: 1, hint: HINT_R6_STEUERN }), status: 'offline' },
  'offline-aufloesung': { state: aufloesung(R4, RES_R4), me: meIn('B'), status: 'offline' },
  'offline-bilanz': { state: bilanz([spiel1(true), spiel2(true)]), me: meIn(), status: 'offline' },
  'verbinden-medium': { state: medium(PROBE, TEAMS_PROBE), me: meIn(), status: 'connecting' },
  'offline-start': { state: null, me: null, status: 'offline' },
};

const later = (r: Ack): Promise<Ack> => new Promise((res) => setTimeout(() => res(r), 600));

function Index() {
  return (
    <div className="shell shell-phone">
      <main className="shell-main">
        <h1 className="h2">Vorschau /vote</h1>
        <ul className="stack" style={{ marginTop: 16, listStyle: 'none' }}>
          {Object.keys(faelle).map((k) => (
            <li key={k}>
              <a href={`?fall=${k}`}>{k}</a>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}

const params = new URLSearchParams(window.location.search);
const name = params.get('fall') ?? '';
// ?folge=a,b,c: mehrere Fälle nacheinander, Pfeil rechts/links oder window.vorschauSchritt(n) schaltet weiter
const folge = (params.get('folge') ?? '').split(',').filter((k) => k in faelle);

function Folge() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const w = window as unknown as { vorschauSchritt?: (n: number) => void };
    w.vorschauSchritt = (n) => setI(Math.min(folge.length - 1, Math.max(0, n)));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setI((n) => Math.min(folge.length - 1, n + 1));
      if (e.key === 'ArrowLeft') setI((n) => Math.max(0, n - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return <FallView fall={faelle[folge[i]!]!} />;
}

function FallView({ fall }: { fall: Fall }) {
  return (
    <VoteView
      state={fall.state}
      me={fall.me}
      status={fall.status ?? 'connected'}
      joinCode={fall.joinCode}
      codeEntry={fall.codeEntry}
      preset={fall.preset}
      live={null}
      onCode={(c) => console.log('Code', c)}
      onJoin={() => later({ ok: false, error: 'session' })}
      onVote={() => later({ ok: true })}
      sendTaps={(taps) => console.log('game:taps', taps)}
      sendPhish={(closed, leaked) => console.log('game:phish', closed, leaked)}
      sendPhishDone={(run) => {
        console.log('game:phishDone', run);
        return later({ ok: true });
      }}
    />
  );
}

const fall = faelle[name];
// ?statisch=1 zeigt sofort den Endzustand aller Bewegungen (wie in preview-screen.tsx)
if (params.get('statisch')) {
  const style = document.createElement('style');
  style.textContent = '*,*::before,*::after{animation:none!important;transition:none!important}';
  document.head.appendChild(style);
}

// Headless-Chrome hat eine Mindestbreite von etwa 500 px; ?w=390 hält die Seite auf Handybreite
const w = Number(params.get('w'));
if (w > 0) Object.assign(document.getElementById('root')!.style, { right: 'auto', width: `${w}px` });

// Prüfhilfe: schreibt nach dem Rendern ins body-Attribut, ob der Inhalt scrollen müsste oder seitlich überläuft
setTimeout(() => {
  const main = document.querySelector<HTMLElement>('.shell-main');
  if (!main) return;
  const wide = Array.from(main.querySelectorAll<HTMLElement>('*')).filter(
    (el) => !el.classList.contains('sr-only') && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'visible',
  );
  const names = wide.map((el) => `${el.tagName.toLowerCase()}.${el.className}`).join('|');
  document.body.dataset.pruefung = `fenster=${innerWidth}x${innerHeight} scroll=${main.scrollHeight - main.clientHeight} breit=${main.scrollWidth - main.clientWidth} ueberlauf=${wide.length} ${names}`;
}, 1500);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {folge.length > 0 ? <Folge /> : fall ? <FallView fall={fall} /> : <Index />}
  </StrictMode>,
);
