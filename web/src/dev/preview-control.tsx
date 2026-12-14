// Vorschau für ControlView und DevView mit erfundenen Zuständen: /preview-control.html?fall=<name>
import { StrictMode, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { ControlAction, ControlState, KpiView, OptionView, PublicState, RoundView, VoteView } from '@nordlicht/shared';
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
  hasPractice: true,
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
  counts: {},
  players,
  participants,
  lastExport: null,
};

// Vom Server beim letzten Reset gespeicherte Namensliste
const EXPORT: ControlState['lastExport'] = { file: 'nordlicht-namen-TDAW-2026-12-10_114210.csv', count: 10 };

const votes = (v: Partial<VoteView>): VoteView => ({ total: 0, counts: null, ...v });

interface Fall {
  state: PublicState;
  control: ControlState;
  error?: string;
  busy?: boolean;
  connection?: GameStatus;
  confirm?: ConfirmKey;
  namesOpen?: boolean;
  interveneOpen?: boolean;
}

const inRound: PublicState = { ...base, round: round3, kpis: kpis(55, 50, 65), history };

const faelle: Record<string, Fall> = {
  lobby: {
    state: base,
    control: { ...ctl, canBack: false, canSkip: false, nextLabel: 'Proberunde starten' },
  },
  // intro: Szenario steht oben, Weiter heißt "Frage zeigen" und öffnet zugleich die Abstimmung
  frage: {
    state: { ...inRound, phase: 'intro' },
    control: { ...ctl, nextLabel: 'Frage zeigen', counts: {} },
  },
  // Lobby mit der Zeile zur zuletzt auf dem Server gespeicherten Namensliste
  export: {
    state: base,
    control: { ...ctl, canBack: false, canSkip: false, nextLabel: 'Runde 1 starten', lastExport: EXPORT },
  },
  abstimmung: {
    state: { ...inRound, phase: 'voting', votes: votes({ total: 17, counts: { A: 5, B: 9, C: 3 } }) },
    control: { ...ctl, nextLabel: 'Abstimmung schließen', counts: { A: 5, B: 9, C: 3 } },
  },
  // Ohne Proberunde: im Fortschritt fehlt "Probe", Runde 1 folgt direkt auf die Lobby
  'ohne-probe': {
    state: { ...inRound, hasPractice: false, round: { ...round3, index: 2 }, phase: 'voting', votes: votes({ total: 17, counts: { A: 5, B: 9, C: 3 } }) },
    control: { ...ctl, nextLabel: 'Abstimmung schließen', counts: { A: 5, B: 9, C: 3 } },
  },
  verlauf: {
    state: {
      ...inRound,
      phase: 'revealed',
      kpis: kpis(60, 55, 55),
      votes: votes({ total: 21, counts: { A: 5, B: 13, C: 3 } }),
      history: [...history, { label: 'Runde 3', practice: false, values: { U: 60, P: 55, Z: 55 } }],
      reveal: {
        shares: shares(opts3, { A: 5, B: 13, C: 3 }),
        effects: { U: 5, P: 5, Z: 0 },
        delayed: [
          {
            fromRoundTitle: 'Angebot',
            fromOption: 'A',
            fromLabel: 'Lösung in 2 Wochen versprechen',
            text: 'Zeitdruck: Der KI-Fehler trifft härter.',
            effects: { Z: -6 },
            percent: 62,
          },
        ],
        before: { U: 55, P: 50, Z: 65 },
        after: { U: 60, P: 55, Z: 55 },
      },
    },
    control: { ...ctl, nextLabel: 'Nächste Runde', counts: { A: 5, B: 13, C: 3 } },
  },
  'verlauf-gleich': {
    state: {
      ...inRound,
      phase: 'revealed',
      votes: votes({ total: 21, counts: { A: 7, B: 7, C: 7 } }),
      reveal: { shares: shares(opts3, { A: 7, B: 7, C: 7 }), effects: { U: 2 }, delayed: [], before: { U: 55, P: 50, Z: 65 }, after: { U: 57, P: 50, Z: 65 } },
    },
    control: { ...ctl, nextLabel: 'Nächste Runde', counts: { A: 7, B: 7, C: 7 } },
  },
  'verlauf-ohne-stimmen': {
    state: {
      ...inRound,
      phase: 'revealed',
      votes: votes({ total: 0, counts: { A: 0, B: 0, C: 0 } }),
      reveal: { shares: shares(opts3, {}), effects: {}, delayed: [], before: { U: 55, P: 50, Z: 65 }, after: { U: 55, P: 50, Z: 65 } },
    },
    control: { ...ctl, nextLabel: 'Nächste Runde', counts: {} },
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
        rounds: roundResults([{ A: 4, B: 15, C: 3 }, { A: 19, B: 2, C: 1 }, { A: 7, B: 7, C: 7 }, null, { A: 0, B: 0, C: 0 }]),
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
    control: { ...ctl, nextLabel: 'Abstimmung schließen', counts: { A: 4, B: 6, C: 2, D: 7 } },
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
  // Handy: Abschnitt "Eingreifen" aufgeklappt, darin nur noch "Runde überspringen"
  eingreifen: {
    state: { ...inRound, phase: 'voting', votes: votes({ total: 17, counts: { A: 5, B: 9, C: 3 } }) },
    control: { ...ctl, nextLabel: 'Abstimmung schließen', counts: { A: 5, B: 9, C: 3 } },
    interveneOpen: true,
  },
  rueckfrage: {
    state: { ...inRound, phase: 'voting', votes: votes({ total: 17, counts: { A: 5, B: 9, C: 3 } }) },
    control: { ...ctl, nextLabel: 'Abstimmung schließen', counts: { A: 5, B: 9, C: 3 } },
    confirm: 'skip',
  },
  reset: {
    state: { ...inRound, phase: 'intro' },
    control: { ...ctl, nextLabel: 'Frage zeigen', lastExport: EXPORT },
    confirm: 'reset',
  },
  fehler: {
    state: { ...inRound, phase: 'voting', votes: votes({ total: 17, counts: { A: 5, B: 9, C: 3 } }) },
    control: { ...ctl, nextLabel: 'Abstimmung schließen', counts: { A: 5, B: 9, C: 3 } },
    error: 'Der Server hat nicht geantwortet. Prüft den Stand und versucht es noch einmal.',
  },
  offline: {
    state: { ...inRound, phase: 'voting', votes: votes({ total: 17, counts: { A: 5, B: 9, C: 3 } }) },
    control: { ...ctl, nextLabel: 'Abstimmung schließen', counts: { A: 5, B: 9, C: 3 } },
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
  if (name === 'dev') return <DevView sessionCode="K7Q2X" status="connected" />;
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
        src={`?fall=${fall ?? ''}`}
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
