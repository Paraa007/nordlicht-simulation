// Vorschau für ControlView und DevView mit erfundenen Zuständen: /preview-control.html?fall=<name>
import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { ControlState, KpiView, OptionView, PublicState, RoundView, VoteView } from '@nordlicht/shared';
import { ControlFrame, ControlView, type ConfirmKey } from '../pages/Control';
import { DevView } from '../pages/Dev';
import { PinForm } from '../pages/control/PinForm';
import type { GameStatus } from '../lib/useGame';
import { decisions } from './decisions';
import '../styles/app.css';

const kpis = (u: number, p: number, z: number): KpiView[] => [
  { key: 'U', label: 'Umsatz', start: 50, value: u, delta: u - 50 },
  { key: 'P', label: 'Publicity', start: 50, value: p, delta: p - 50 },
  { key: 'Z', label: 'Kundenzufriedenheit', start: 50, value: z, delta: z - 50 },
];

const opts3: OptionView[] = [
  { key: 'A', label: 'Leise beheben' },
  { key: 'B', label: 'Mandanten sofort informieren' },
  { key: 'C', label: 'Bot komplett abschalten' },
];
const opts4: OptionView[] = [
  { key: 'A', label: 'Kaffee und Smalltalk' },
  { key: 'B', label: 'Direkt ins Thema' },
  { key: 'C', label: 'KI-Demo zum Einstieg' },
  { key: 'D', label: 'Erst die Erwartungen des Mandanten abfragen und schriftlich festhalten' },
];

const round3: RoundView = {
  index: 3,
  id: 3,
  number: 3,
  total: 5,
  practice: false,
  title: 'KI-Fehler',
  situation: 'Der Chatbot hat einem Kunden eine falsche Auskunft gegeben.',
  question: 'Wie reagiert ihr?',
  options: opts3,
};
const practice: RoundView = {
  index: 0,
  id: 0,
  number: null,
  total: 5,
  practice: true,
  title: 'Proberunde: Kick-off',
  situation: 'Der Mandant lädt zum Kick-off ein.',
  question: 'Wie startet ihr?',
  options: opts4,
};

const names = ['Anna', 'Ben', 'Clara', 'David', 'Elif', 'Finn', 'Greta', 'Hamza', 'Ida', 'Jonas', 'Kaja', 'Luca', 'Mia', 'Noah', 'Ole', 'Paula', 'Quentin', 'Rana', 'Sami', 'Tara', 'Umut', 'Vera', 'Wanda'];
const players = names.map((name, i) => ({ number: i + 1, name }));

// Namensarchiv: drei Durchgänge, 40 Namen, neueste zuerst wie vom Server
const at = (h: number, m: number) => new Date(2026, 11, 10, h, m).toISOString();
const frueher1 = ['Zoë', 'Jean-Luc', 'Maximilian-Alexander von Hohenzollern', 'Ömer', 'Lea', 'Tim', 'Sara', 'Jan', 'Nele', 'Malte'];
const frueher2 = ['Ayşe', 'Björn', 'Chiara', 'Dörte', 'Emil', 'Fatma', 'Gustav'];
const participants: ControlState['participants'] = [
  ...players.map((p) => ({ code: 'K7Q2X', ...p, joinedAt: at(14, 2 + p.number) })).reverse(),
  ...frueher1.map((name, i) => ({ code: 'TDAW', number: i + 1, name, joinedAt: at(11, 5 + i) })).reverse(),
  ...frueher2.map((name, i) => ({ code: 'M4RB', number: i + 1, name, joinedAt: at(9, 31 + i) })).reverse(),
];

const history = [
  { label: 'Start', practice: false, values: { U: 50, P: 50, Z: 50 } },
  { label: 'Probe', practice: true, values: { U: 50, P: 50, Z: 55 } },
  { label: 'Runde 1', practice: false, values: { U: 60, P: 55, Z: 55 } },
  { label: 'Runde 2', practice: false, values: { U: 55, P: 50, Z: 65 } },
];

const base: PublicState = {
  sessionCode: 'K7Q2X',
  title: 'Mini-Mandat Nordlicht',
  client: 'Nordlicht GmbH',
  phase: 'lobby',
  playerCount: 23,
  round: null,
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
  canOverride: false,
  canSkip: true,
  nextLabel: 'Weiter',
  counts: {},
  players,
  participants,
};

const votes = (v: Partial<VoteView>): VoteView => ({
  total: 0,
  counts: null,
  winner: null,
  tie: null,
  overridden: false,
  ...v,
});

interface Fall {
  state: PublicState;
  control: ControlState;
  error?: string;
  busy?: boolean;
  connection?: GameStatus;
  confirm?: ConfirmKey;
  namesOpen?: boolean;
}

const inRound: PublicState = { ...base, round: round3, kpis: kpis(55, 50, 65), history };

const faelle: Record<string, Fall> = {
  lobby: {
    state: base,
    control: { ...ctl, canBack: false, canSkip: false, nextLabel: 'Proberunde starten' },
  },
  frage: {
    state: { ...inRound, phase: 'intro' },
    control: { ...ctl, nextLabel: 'Abstimmung öffnen', counts: {} },
  },
  abstimmung: {
    state: { ...inRound, phase: 'voting', votes: votes({ total: 17, counts: { A: 5, B: 9, C: 3 } }) },
    control: { ...ctl, canOverride: true, nextLabel: 'Abstimmung schließen', counts: { A: 5, B: 9, C: 3 } },
  },
  sieger: {
    state: { ...inRound, phase: 'closed', votes: votes({ total: 21, counts: { A: 5, B: 13, C: 3 }, winner: 'B' }) },
    control: { ...ctl, canOverride: true, nextLabel: 'Ergebnis zeigen', counts: { A: 5, B: 13, C: 3 } },
  },
  gleichstand: {
    state: { ...inRound, phase: 'closed', votes: votes({ total: 22, counts: { A: 9, B: 4, C: 9 }, tie: ['A', 'C'] }) },
    control: { ...ctl, canNext: false, canOverride: true, nextLabel: 'Ergebnis zeigen', counts: { A: 9, B: 4, C: 9 } },
  },
  aufloesung: {
    state: {
      ...inRound,
      phase: 'revealed',
      kpis: kpis(60, 55, 55),
      votes: votes({ total: 21, counts: { A: 5, B: 13, C: 3 }, winner: 'B' }),
      history: [...history, { label: 'Runde 3', practice: false, values: { U: 60, P: 55, Z: 55 } }],
      reveal: {
        option: 'B',
        label: 'Mandanten sofort informieren',
        effects: { U: 5, P: 5, Z: 0 },
        delayed: [
          {
            fromRoundTitle: 'Angebot',
            fromOption: 'A',
            fromLabel: 'Lösung in 2 Wochen versprechen',
            text: 'Zeitdruck: Der KI-Fehler trifft härter.',
            effects: { Z: -10 },
          },
        ],
        before: { U: 55, P: 50, Z: 65 },
        after: { U: 60, P: 55, Z: 55 },
      },
    },
    control: { ...ctl, canSkip: false, nextLabel: 'Reaktion zeigen', counts: { A: 5, B: 13, C: 3 } },
  },
  bilanz: {
    state: {
      ...base,
      phase: 'final',
      kpis: kpis(72, 64, 58),
      history: [
        ...history,
        { label: 'Runde 3', practice: false, values: { U: 60, P: 55, Z: 55 } },
        { label: 'Runde 5', practice: false, values: { U: 72, P: 64, Z: 58 } },
      ],
      final: {
        values: { U: 72, P: 64, Z: 58 },
        average: 64.7,
        ending: { title: 'Nordlicht testet KI im Kundenservice', text: 'Solide Arbeit.' },
        path: ['B', 'A', 'B', null, 'B'],
        decisions: decisions(['B', 'A', 'B', null, 'B']),
      },
    },
    control: { ...ctl, canNext: false, canBack: true, canSkip: false, nextLabel: 'Spiel ist zu Ende' },
  },
  vier: {
    state: {
      ...base,
      phase: 'voting',
      round: practice,
      kpis: kpis(50, 50, 50),
      votes: votes({ total: 19, counts: { A: 4, B: 6, C: 2, D: 7 } }),
    },
    control: { ...ctl, canOverride: true, nextLabel: 'Abstimmung schließen', counts: { A: 4, B: 6, C: 2, D: 7 } },
  },
  namen: {
    state: base,
    control: { ...ctl, canBack: false, canSkip: false, nextLabel: 'Proberunde starten' },
    namesOpen: true,
  },
  'namen-leer': {
    state: { ...base, playerCount: 0 },
    control: { ...ctl, canBack: false, canSkip: false, nextLabel: 'Proberunde starten', players: [], participants: [] },
    namesOpen: true,
  },
  'namen-leeren': {
    state: base,
    control: { ...ctl, canBack: false, canSkip: false, nextLabel: 'Proberunde starten' },
    namesOpen: true,
    confirm: 'clear',
  },
  rueckfrage: {
    state: { ...inRound, phase: 'closed', votes: votes({ total: 22, counts: { A: 9, B: 4, C: 9 }, tie: ['A', 'C'] }) },
    control: { ...ctl, canNext: false, canOverride: true, nextLabel: 'Ergebnis zeigen', counts: { A: 9, B: 4, C: 9 } },
    confirm: 'override:C',
  },
  reset: {
    state: { ...inRound, phase: 'intro' },
    control: { ...ctl, nextLabel: 'Abstimmung öffnen' },
    confirm: 'reset',
  },
  fehler: {
    state: { ...inRound, phase: 'voting', votes: votes({ total: 17, counts: { A: 5, B: 9, C: 3 } }) },
    control: { ...ctl, canOverride: true, nextLabel: 'Abstimmung schließen', counts: { A: 5, B: 9, C: 3 } },
    error: 'Der Server hat nicht geantwortet. Prüft den Stand und versucht es noch einmal.',
  },
  offline: {
    state: { ...inRound, phase: 'voting', votes: votes({ total: 17, counts: { A: 5, B: 9, C: 3 } }) },
    control: { ...ctl, canOverride: true, nextLabel: 'Abstimmung schließen', counts: { A: 5, B: 9, C: 3 } },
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

function pick(name: string | null): ReactNode {
  if (name === 'pin') {
    return (
      <ControlFrame connection="connected">
        <PinForm onSubmit={() => {}} error="Die PIN stimmt nicht." />
      </ControlFrame>
    );
  }
  if (name === 'dev') return <DevView sessionCode="K7Q2X" status="connected" />;
  const f = name ? faelle[name] : undefined;
  if (!f) return <Index />;
  return (
    <ControlView
      state={f.state}
      control={f.control}
      onAction={(a) => console.log('Aktion', a)}
      busy={f.busy ?? false}
      error={f.error ?? null}
      connection={f.connection ?? 'connected'}
      initialConfirm={f.confirm ?? null}
      initialNamesOpen={f.namesOpen ?? false}
    />
  );
}

// ?rahmen=390x844 lädt den Fall in ein iframe dieser Größe; Chrome headless kann kein Fenster unter 500 px Breite
const params = new URLSearchParams(window.location.search);
const frame = /^(\d+)x(\d+)$/.exec(params.get('rahmen') ?? '');
const fall = params.get('fall');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {frame ? (
      <iframe
        src={`?fall=${fall ?? ''}`}
        title="Vorschau"
        width={Number(frame[1])}
        height={Number(frame[2])}
        style={{ position: 'absolute', left: '50%', top: 0, transform: 'translateX(-50%)', border: 0 }}
      />
    ) : (
      pick(fall)
    )}
  </StrictMode>,
);
