// Vorschau für /vote mit erfundenen Zuständen: /preview-vote.html?fall=<name>
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type { Ack, MeState, OptionView, PublicState, RoundView, VoteView as Votes } from '@nordlicht/shared';
import type { GameStatus } from '../lib/useGame';
import { VoteView, type VotePreset } from '../pages/Vote';
import { decisions } from './decisions';
import '../styles/app.css';

const CODE = 'K7Q2';

const kpis = (u: number, p: number, z: number): PublicState['kpis'] => [
  { key: 'U', label: 'Umsatz', start: 50, value: u, delta: u - 50 },
  { key: 'P', label: 'Publicity', start: 50, value: p, delta: p - 50 },
  { key: 'Z', label: 'Kundenzufriedenheit', start: 50, value: z, delta: z - 50 },
];

const OPTS_3: OptionView[] = [
  { key: 'A', label: 'Lösung in 2 Wochen versprechen' },
  { key: 'B', label: 'Ehrlicher Pilot' },
  { key: 'C', label: 'Große Transformation verkaufen' },
];

const OPTS_4_LANG: OptionView[] = [
  { key: 'A', label: 'Interview geben und KPMG als Vorreiter für KI im Mittelstand ins Rampenlicht stellen' },
  { key: 'B', label: 'Den Mandanten in den Vordergrund rücken und gemeinsam über die Erfahrungen sprechen' },
  { key: 'C', label: 'Kein Kommentar, bis das Projekt sauber abgeschlossen und intern abgestimmt ist' },
  { key: 'D', label: 'Eine schriftliche Stellungnahme mit der Rechtsabteilung des Mandanten vorbereiten' },
];

const round = (options: OptionView[] = OPTS_3, extra: Partial<RoundView> = {}): RoundView => ({
  index: 2,
  id: 1,
  number: 1,
  total: 5,
  practice: false,
  title: 'Angebot',
  situation: 'Nordlicht will den Kundenservice mit KI modernisieren und erwartet bis Freitag euer Angebot.',
  question: 'Wie positioniert ihr euch?',
  options,
  ...extra,
});

const votes = (extra: Partial<Votes> = {}): Votes => ({
  total: 17,
  counts: { A: 6, B: 8, C: 3 },
  winner: null,
  tie: null,
  overridden: false,
  ...extra,
});

const base: PublicState = {
  sessionCode: CODE,
  title: 'Mini-Mandat Nordlicht',
  client: 'Nordlicht GmbH',
  phase: 'lobby',
  playerCount: 23,
  round: null,
  votes: null,
  kpis: kpis(50, 50, 50),
  history: [{ label: 'Start', practice: false, values: { U: 50, P: 50, Z: 50 } }],
  reveal: null,
  reaction: null,
  final: null,
};

const meOut: MeState = { joined: false, name: null, number: null, vote: null };
const meIn = (vote: MeState['vote'] = null): MeState => ({ joined: true, name: 'Mia', number: 7, vote });

interface Fall {
  state: PublicState | null;
  me: MeState | null;
  status?: GameStatus;
  joinCode?: string;
  preset?: VotePreset;
}

const faelle: Record<string, Fall> = {
  beitritt: { state: base, me: meOut, joinCode: CODE },
  'beitritt-fehler': { state: base, me: meOut, joinCode: CODE, preset: { name: 'Mia', joinError: 'name' } },
  veraltet: { state: base, me: meOut, joinCode: 'ALT1' },
  'ohne-code': { state: base, me: meOut, joinCode: '' },
  verbinden: { state: null, me: null, status: 'connecting' },
  lobby: { state: base, me: meIn() },
  intro: { state: { ...base, phase: 'intro', round: round() }, me: meIn() },
  abstimmung: { state: { ...base, phase: 'voting', round: round(), votes: votes() }, me: meIn() },
  auswahl: { state: { ...base, phase: 'voting', round: round(), votes: votes() }, me: meIn(), preset: { selected: 'B' } },
  senden: {
    state: { ...base, phase: 'voting', round: round(), votes: votes() },
    me: meIn(),
    preset: { selected: 'B', sending: true },
  },
  'senden-fehler': {
    state: { ...base, phase: 'voting', round: round(), votes: votes() },
    me: meIn(),
    preset: { selected: 'B', voteError: 'timeout' },
  },
  abgestimmt: { state: { ...base, phase: 'voting', round: round(), votes: votes() }, me: meIn('B') },
  aendern: { state: { ...base, phase: 'voting', round: round(), votes: votes() }, me: meIn('B'), preset: { selected: 'C' } },
  'vier-lang': {
    state: {
      ...base,
      phase: 'voting',
      round: round(OPTS_4_LANG, { title: 'Presse', number: 4, question: 'Eine Journalistin fragt nach dem KI-Projekt. Wie reagiert ihr?' }),
      votes: votes({ counts: { A: 4, B: 8, C: 3, D: 2 } }),
    },
    me: meIn('B'),
    preset: { selected: 'C' },
  },
  'vier-lang-fehler': {
    state: {
      ...base,
      phase: 'voting',
      round: round(OPTS_4_LANG, { title: 'Presse', number: 4, question: 'Eine Journalistin fragt nach dem KI-Projekt. Wie reagiert ihr?' }),
      votes: votes({ counts: { A: 4, B: 8, C: 3, D: 2 } }),
    },
    me: meIn(),
    preset: { selected: 'D', voteError: 'offline' },
  },
  'vier-lang-intro': {
    state: {
      ...base,
      phase: 'intro',
      round: round(OPTS_4_LANG, { title: 'Presse', number: 4, question: 'Eine Journalistin fragt nach dem KI-Projekt. Wie reagiert ihr?' }),
    },
    me: meIn(),
  },
  // closed gibt es nur noch bei Gleichstand; mit klarer Mehrheit kommt nach dem Schließen direkt der Verlauf
  geschlossen: {
    state: { ...base, phase: 'closed', round: round(), votes: votes({ counts: { A: 8, B: 8, C: 1 }, tie: ['A', 'B'] }) },
    me: meIn('B'),
  },
  'geschlossen-ohne': {
    state: { ...base, phase: 'closed', round: round(), votes: votes({ counts: { A: 8, B: 8, C: 1 }, tie: ['A', 'B'] }) },
    me: meIn(),
  },
  // Nach dem Schließen zeigt das Handy nur die eigene Stimme, keine Gruppenwahl und keine Kennzahlen
  verlauf: {
    state: {
      ...base,
      phase: 'revealed',
      round: round(OPTS_3, { index: 4, id: 3, number: 3, title: 'KI-Fehler', question: 'Was tut ihr?' }),
      votes: votes({ winner: 'B' }),
      kpis: kpis(65, 55, 45),
      reveal: {
        option: 'B',
        label: 'Mandanten sofort informieren',
        effects: { P: 5, Z: 5 },
        delayed: [],
        before: { U: 65, P: 50, Z: 50 },
        after: { U: 65, P: 55, Z: 45 },
      },
    },
    me: meIn('B'),
  },
  'verlauf-ohne': {
    state: {
      ...base,
      phase: 'revealed',
      round: round(OPTS_3, { index: 4, id: 3, number: 3, title: 'KI-Fehler', question: 'Was tut ihr?' }),
      votes: votes({ winner: 'B' }),
      kpis: kpis(65, 55, 45),
      reveal: {
        option: 'B',
        label: 'Mandanten sofort informieren',
        effects: { P: 5, Z: 5 },
        delayed: [],
        before: { U: 65, P: 50, Z: 50 },
        after: { U: 65, P: 55, Z: 45 },
      },
    },
    me: meIn(),
  },
  'probe-ergebnis': {
    state: {
      ...base,
      phase: 'revealed',
      round: round(OPTS_3, { index: 0, id: 0, number: null, practice: true, title: 'Proberunde: Kick-off', question: 'Wie startet ihr?' }),
      votes: votes({ winner: 'A', overridden: true }),
      kpis: kpis(50, 50, 55),
      reveal: {
        option: 'A',
        label: 'Kaffee & Smalltalk',
        effects: { Z: 5 },
        delayed: [],
        before: { U: 50, P: 50, Z: 50 },
        after: { U: 50, P: 50, Z: 55 },
      },
    },
    me: meIn('A'),
  },
  bilanz: {
    state: {
      ...base,
      phase: 'final',
      kpis: kpis(72, 41, 50),
      final: {
        values: { U: 72, P: 41, Z: 50 },
        average: 54.3,
        ending: { title: 'Nordlicht testet KI im Kundenservice', text: 'Solide Arbeit.' },
        path: ['A', 'C', 'B', 'A', 'B'],
        decisions: decisions(['A', 'C', 'B', 'A', 'B']),
      },
    },
    me: meIn(),
  },
  'bilanz-luecke': {
    state: {
      ...base,
      phase: 'final',
      kpis: kpis(65, 45, 55),
      final: {
        values: { U: 65, P: 45, Z: 55 },
        average: 55,
        ending: { title: 'Nordlicht testet KI im Kundenservice', text: 'Solide, aber da wäre mehr drin gewesen.' },
        path: ['A', 'A', 'B', 'B', null],
        decisions: decisions(['A', 'A', 'B', 'B', null]),
      },
    },
    me: meIn(),
  },
  offline: {
    state: { ...base, phase: 'voting', round: round(), votes: votes() },
    me: meIn('A'),
    status: 'offline',
  },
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
const fall = faelle[name];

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
    {fall ? (
      <VoteView
        state={fall.state}
        me={fall.me}
        status={fall.status ?? 'connected'}
        joinCode={fall.joinCode}
        preset={fall.preset}
        onJoin={() => later({ ok: false, error: 'session' })}
        onVote={() => later({ ok: true })}
      />
    ) : (
      <Index />
    )}
  </StrictMode>,
);
