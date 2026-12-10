// Vorschau der Beamer-Ansicht mit erfundenen Zuständen: /preview-screen.html?fall=<name>
// Ohne ?fall erscheint eine Liste aller Fälle. Nur für die Entwicklung, nicht Teil des Builds.
// Wie in main.tsx: app.css zuerst, die Seite bringt screen.css selbst mit
import '../styles/app.css';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  Effects,
  HistoryPoint,
  KpiView,
  OptionKey,
  OptionView,
  PublicState,
  RevealView,
  RoundView,
  VoteView,
} from '@nordlicht/shared';
import { Shell } from '../components/Shell';
import { ScreenView } from '../pages/Screen';
import { WaitingView } from '../pages/screen/Phases';
import { EmptyCorner } from '../pages/screen/Parts';
import { decisions } from './decisions';

const JOIN = 'http://192.168.178.24:3200/vote?s=K7M2QX#k=beispiel-passwort';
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

function round(index: number, title: string, situation: string, question: string, options: OptionView[]): RoundView {
  const practice = index === 0;
  return { index, id: index, number: practice ? null : index, total: 5, practice, title, situation, question, options };
}

const R0 = round(0, 'Proberunde: Kick-off', 'Die Nordlicht GmbH lädt euch zum Kick-off in ihre Zentrale ein. Das Team des Mandanten wartet schon im Besprechungsraum.', 'Wie startet ihr?', [
  opt('A', 'Kaffee & Smalltalk'),
  opt('B', 'Direkt ins Thema'),
  opt('C', 'KI-Demo zum Einstieg'),
]);
const R1 = round(1, 'Angebot', 'Nordlicht will den Kundenservice mit KI modernisieren und erwartet bis Freitag euer Angebot. Die Konkurrenz verspricht schnelle Ergebnisse.', 'Wie positioniert ihr euch?', [
  opt('A', 'Lösung in 2 Wochen versprechen'),
  opt('B', 'Ehrlicher Pilot'),
  opt('C', 'Große Transformation verkaufen'),
]);
const R2 = round(2, 'Daten', 'Für das Training des Chatbots schickt Nordlicht echte Kundendaten. Die Datensätze sind nicht anonymisiert.', 'Wie geht ihr mit den Daten um?', [
  opt('A', 'Trotzdem nutzen, geht schneller'),
  opt('B', 'Erst anonymisieren (+1 Woche)'),
  opt('C', 'Datenprozess mit Mandant aufbauen'),
]);
const R3 = round(3, 'KI-Fehler', 'Der Chatbot hat einer Kundin eine falsche Auskunft zu ihrer Garantie gegeben. Bisher weiß nur euer Team davon.', 'Was tut ihr?', [
  opt('A', 'Leise beheben'),
  opt('B', 'Mandanten sofort informieren'),
  opt('C', 'Bot komplett abschalten'),
]);
// Absichtlich lang: längste denkbare Texte für Situation, Frage und Optionen
const R_LANG = round(
  5,
  'Abschluss und Übergabe',
  'Der Chatbot läuft seit drei Wochen stabil, die vier Wochen Projektlaufzeit sind fast vorbei. Die Geschäftsführung von Nordlicht fragt euch, wie es nach dem Projekt weitergehen soll und was das kosten darf.',
  'Was schlagt ihr der Geschäftsführung für die Zeit nach dem Projekt vor?',
  [
    opt('A', 'Sofort ein Folgeprojekt mit größerem Umfang anbieten'),
    opt('B', 'Mitarbeitende im Kundenservice schulen und begleiten'),
    opt('C', 'Sauber übergeben, dokumentieren und das Projekt beenden'),
    opt('D', 'Drei Monate Betreuung zum Festpreis mit monatlichem Bericht'),
  ],
);

const H_START: HistoryPoint = { label: 'Start', practice: false, values: START };
const H_PROBE: HistoryPoint = { label: 'Probe', practice: true, values: v(50, 50, 55) };
const hist = (...rounds: Effects[]): HistoryPoint[] => [
  H_START,
  H_PROBE,
  ...rounds.map((values, i) => ({ label: `Runde ${i + 1}`, practice: false, values })),
];

// Ein gemischter Verlauf: R1 A, R2 A, R3 A, R4 B, R5 B
const P1 = v(60, 55, 55);
const P2 = v(65, 55, 60);
const P3 = v(65, 55, 50);
const P4 = v(65, 35, 45);
const P5 = v(75, 40, 60);

/** Stimmen; options nur, damit die Fälle zeigen, zu welcher Runde die Zahlen gehören */
function votes(p: Partial<VoteView> & { counts: VoteView['counts'] }, _options: OptionView[]): VoteView {
  const total = Object.values(p.counts ?? {}).reduce((s, n) => s + (n ?? 0), 0);
  return { total, winner: null, tie: null, overridden: false, ...p };
}

function base(p: Partial<PublicState>): PublicState {
  return {
    sessionCode: 'K7M2QX',
    title: 'Mini-Mandat Nordlicht',
    client: 'Nordlicht GmbH',
    phase: 'lobby',
    playerCount: 23,
    round: null,
    votes: null,
    kpis: kpis(START),
    history: [H_START],
    reveal: null,
    reaction: null,
    final: null,
    ...p,
  };
}

// Der Beamer zeigt die Wahl nicht mehr, der Zustand trägt sie aber weiter mit
function reveal(option: OptionKey, label: string, before: Effects, after: Effects, effects: Effects): RevealView {
  return { option, label, effects, delayed: [], before, after };
}

const CASES: Record<string, { state: PublicState | null; joinUrl?: string | null; offline?: boolean }> = {
  lobby: { state: base({}) },
  'lobby-leer': { state: base({ playerCount: 0 }), joinUrl: null },
  'lobby-eins': { state: base({ playerCount: 1 }) },

  'intro-probe': { state: base({ phase: 'intro', round: R0 }) },
  intro: { state: base({ phase: 'intro', round: R2, kpis: kpis(P1), history: hist(P1) }) },
  'intro-lang': { state: base({ phase: 'intro', round: R_LANG, kpis: kpis(P4), history: hist(P1, P2, P3, P4) }) },

  // Runde 1 nach der Proberunde: der Probe-Punkt steht noch im Diagramm, die Linie beginnt wieder beim Start
  voting: {
    state: base({ phase: 'voting', round: R1, history: [H_START, H_PROBE], votes: votes({ counts: { A: 9, B: 4, C: 7 } }, R1.options) }),
  },
  // closed gibt es nur noch bei Gleichstand (oder ohne Stimme); eine klare Mehrheit oder ein Override führt direkt in den Verlauf
  'closed-gleichstand': {
    state: base({ phase: 'closed', round: R2, kpis: kpis(P1), history: hist(P1), votes: votes({ counts: { A: 9, B: 4, C: 9 }, tie: ['A', 'C'] }, R2.options) }),
  },
  'closed-ohne-stimme': {
    state: base({ phase: 'closed', round: R2, kpis: kpis(P1), history: hist(P1), votes: votes({ counts: { A: 0, B: 0, C: 0 } }, R2.options) }),
  },

  'revealed-probe': {
    state: base({
      phase: 'revealed',
      round: R0,
      kpis: kpis(v(50, 50, 55)),
      history: [H_START, H_PROBE],
      votes: votes({ counts: { A: 12, B: 5, C: 6 }, winner: 'A' }, R0.options),
      reveal: reveal('A', 'Kaffee & Smalltalk', START, v(50, 50, 55), { Z: 5 }),
    }),
  },
  revealed: {
    state: base({
      phase: 'revealed',
      round: R1,
      kpis: kpis(P1),
      history: hist(P1),
      votes: votes({ counts: { A: 13, B: 6, C: 4 }, winner: 'A' }, R1.options),
      reveal: reveal('A', 'Lösung in 2 Wochen versprechen', START, P1, { U: 10, P: 5, Z: 5 }),
    }),
  },
  'revealed-runde3': {
    state: base({
      phase: 'revealed',
      round: R3,
      kpis: kpis(P3),
      history: hist(P1, P2, P3),
      votes: votes({ counts: { A: 12, B: 7, C: 3 }, winner: 'A' }, R3.options),
      reveal: reveal('A', 'Leise beheben', P2, P3, { Z: -10 }),
    }),
  },
  // Runde 5 mit langer Frage: die Kopfzeile kürzt sie mit Auslassung auf eine Zeile
  'revealed-lang': {
    state: base({
      phase: 'revealed',
      round: R_LANG,
      kpis: kpis(P5),
      history: hist(P1, P2, P3, P4, P5),
      votes: votes({ counts: { A: 3, B: 11, C: 2, D: 5 }, winner: 'D' }, R_LANG.options),
      reveal: reveal('D', 'Drei Monate Betreuung zum Festpreis mit monatlichem Bericht', P4, P5, { U: 10, P: 5, Z: 15 }),
    }),
  },
  final: {
    state: base({
      phase: 'final',
      kpis: kpis(P5),
      history: hist(P1, P2, P3, P4, P5),
      final: {
        values: P5,
        average: 58.3,
        ending: { title: 'Nordlicht testet KI im Kundenservice', text: 'Solide, aber da wäre mehr drin gewesen.' },
        path: ['A', 'A', 'A', 'B', 'B'],
        decisions: decisions(['A', 'A', 'A', 'B', 'B']),
      },
    }),
  },
  'final-lang': {
    state: base({
      phase: 'final',
      kpis: kpis(v(80, 70, 85)),
      history: hist(v(55, 50, 60), v(65, 50, 70), v(65, 50, 80), v(65, 60, 90), v(80, 70, 85)),
      final: {
        values: v(80, 70, 85),
        average: 78.3,
        ending: {
          title: 'Nordlicht-Chatbot: Mittelständler zeigt, wie KI-Service geht',
          text: 'Ihr habt uns ehrlich beraten, gerne wieder.',
        },
        path: ['B', 'C', 'B', 'B', 'A'],
        decisions: decisions(['B', 'C', 'B', 'B', 'A']),
      },
    }),
  },
  // Runde 3 übersprungen: kein Punkt im Diagramm, in der Liste „übersprungen“
  'final-luecke': {
    state: base({
      phase: 'final',
      kpis: kpis(v(65, 65, 90)),
      history: [
        H_START,
        H_PROBE,
        { label: 'Runde 1', practice: false, values: v(55, 55, 60) },
        { label: 'Runde 2', practice: false, values: v(50, 55, 70) },
        { label: 'Runde 4', practice: false, values: v(55, 65, 80) },
        { label: 'Runde 5', practice: false, values: v(65, 65, 90) },
      ],
      final: {
        values: v(65, 65, 90),
        average: 73.3,
        ending: { title: 'Nordlicht testet KI im Kundenservice', text: 'Solide, aber da wäre mehr drin gewesen.' },
        path: ['B', 'C', null, 'B', 'B'],
        decisions: decisions(['B', 'C', null, 'B', 'B']),
      },
    }),
  },
  // Belastungsprobe: lange Titel brechen um oder enden mit Auslassung
  'final-ueberlang': {
    state: base({
      phase: 'final',
      kpis: kpis(P5),
      history: hist(P1, P2, P3, P4, P5),
      final: {
        values: P5,
        average: 58.3,
        ending: {
          title: 'Nordlicht-Chatbot: Mittelständler zeigt, wie KI-Service geht',
          text: 'Ihr habt uns ehrlich beraten, gerne wieder. Beim nächsten Projekt melden wir uns bei euch.',
        },
        path: ['A', 'C', 'A', null, 'B'],
        decisions: decisions(
          ['A', 'C', 'A', null, 'B'],
          [
            'Lösung in zwei Wochen fest zusagen und das Team dafür am Wochenende einplanen',
            'Gemeinsam mit dem Mandanten einen sauberen Datenprozess mit Löschfristen und Freigaben aufbauen',
          ],
        ),
      },
    }),
  },

  warten: { state: null },
  'warten-offline': { state: null, offline: true },
};

// Ablauf über zwei Runden, ein Schritt alle 1,8 s. Das Diagramm darf dabei nie neu eingehängt werden,
// sonst wächst der neue Punkt nicht oder an der falschen Stelle.
const R1_VOTES = votes({ counts: { A: 13, B: 6, C: 4 } }, R1.options);
const R2_VOTES = votes({ counts: { A: 11, B: 5, C: 6 } }, R2.options);
const WECHSEL: PublicState[] = [
  base({ phase: 'intro', round: R1, history: [H_START, H_PROBE] }),
  base({ phase: 'voting', round: R1, history: [H_START, H_PROBE], votes: R1_VOTES }),
  base({
    phase: 'revealed',
    round: R1,
    kpis: kpis(P1),
    history: hist(P1),
    votes: { ...R1_VOTES, winner: 'A' },
    reveal: reveal('A', 'Lösung in 2 Wochen versprechen', START, P1, { U: 10, P: 5, Z: 5 }),
  }),
  base({ phase: 'intro', round: R2, kpis: kpis(P1), history: hist(P1) }),
  base({ phase: 'voting', round: R2, kpis: kpis(P1), history: hist(P1), votes: R2_VOTES }),
  base({
    phase: 'revealed',
    round: R2,
    kpis: kpis(P2),
    history: hist(P1, P2),
    votes: { ...R2_VOTES, winner: 'A' },
    reveal: reveal('A', 'Trotzdem nutzen, geht schneller', P1, P2, { U: 5, Z: 5 }),
  }),
];

/** Prüfhilfe: schreibt pro Schritt ins body-Attribut data-wechsel, ob Diagramm und Rahmen dieselben Elemente sind wie im ersten Schritt */
function Wechsel() {
  const [i, setI] = useState(0);
  const state = WECHSEL[i]!;
  useEffect(() => {
    const next = i < WECHSEL.length - 1 ? setTimeout(() => setI(i + 1), 1800) : undefined;
    const check = setTimeout(() => {
      const w = window as unknown as { kcErst?: [Element | null, Element | null] };
      const now: [Element | null, Element | null] = [document.querySelector('svg.kc'), document.querySelector('.scr-chart')];
      if (i === 0) w.kcErst = now;
      const same = !!now[0] && now[0] === w.kcErst?.[0] && now[1] === w.kcErst?.[1];
      const log = document.body.dataset.wechsel;
      document.body.dataset.wechsel = `${log ? `${log} ` : ''}${state.phase}-${state.round?.index}:${same ? 'gleich' : 'neu'}`;
    }, 600);
    return () => {
      clearTimeout(next);
      clearTimeout(check);
    };
  }, [i, state]);
  return <ScreenView state={state} joinUrl={JOIN} />;
}

function Preview() {
  const name = new URLSearchParams(window.location.search).get('fall');
  if (name === 'wechsel') return <Wechsel />;
  const c = name ? CASES[name] : undefined;
  if (!c) {
    return (
      <div className="shell shell-phone">
        <main className="shell-main stack">
          <h1 className="h2">Vorschau Beamer</h1>
          {name && <p className="lead">Den Fall "{name}" gibt es nicht.</p>}
          <ul className="stack">
            {[...Object.keys(CASES), 'wechsel'].map((k) => (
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
  return <ScreenView state={c.state} joinUrl={c.joinUrl === undefined ? JOIN : c.joinUrl} offline={c.offline} />;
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
