// Vorschau der Beamer-Ansicht mit erfundenen Zuständen: /preview-screen.html?fall=<name>
// Ohne ?fall erscheint eine Liste aller Fälle. Nur für die Entwicklung, nicht Teil des Builds.
// Wie in main.tsx: app.css zuerst, die Seite bringt screen.css selbst mit
import '../styles/app.css';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Effects, HistoryPoint, KpiView, OptionKey, OptionView, PublicState, RevealView, RoundView, VoteView } from '@nordlicht/shared';
import { Shell } from '../components/Shell';
import { ScreenView } from '../pages/Screen';
import { WaitingView } from '../pages/screen/Phases';
import { EmptyCorner } from '../pages/screen/Parts';
import { roundResults, shares, type Counts } from './verteilung';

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

function round(index: number, title: string, situation: string, question: string, options: OptionView[]): RoundView {
  const practice = index === 0;
  return { index, id: index, number: practice ? null : index, total: 5, practice, title, situation, question, options };
}
/** Dieselbe Runde ohne Proberunde davor: Position eins weiter vorn */
const ohneProbe = (r: RoundView): RoundView => ({ ...r, index: r.index - 1 });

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
function votes(p: { counts: VoteView['counts'] }, _options: OptionView[]): VoteView {
  const total = Object.values(p.counts ?? {}).reduce((s, n) => s + (n ?? 0), 0);
  return { total, counts: p.counts };
}

function base(p: Partial<PublicState>): PublicState {
  return {
    sessionCode: 'K7M2',
    title: 'Mini-Mandat Nordlicht',
    client: 'Nordlicht GmbH',
    phase: 'lobby',
    playerCount: 23,
    round: null,
    votes: null,
    kpis: kpis(START),
    hasPractice: true,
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

// Stimmen der Fälle: sehr ungleich, gleich verteilt, ohne Stimmen
const UNGLEICH: Counts = { A: 19, B: 2, C: 1 };
const GLEICH: Counts = { A: 7, B: 7, C: 7 };
const OHNE: Counts = { A: 0, B: 0, C: 0 };

const FINAL_P5 = { values: P5, average: 58.3, ending: { title: 'Nordlicht testet KI im Kundenservice', text: 'Solide, aber da wäre mehr drin gewesen.' } };

const CASES: Record<string, { state: PublicState | null; joinUrl?: string | null; offline?: boolean }> = {
  lobby: { state: base({}) },
  'lobby-leer': { state: base({ playerCount: 0 }), joinUrl: null },
  'lobby-eins': { state: base({ playerCount: 1 }) },

  'intro-probe': { state: base({ phase: 'intro', round: R0 }) },
  // Ohne Proberunde: nach der Lobby kommt gleich Runde 1
  'intro-ohne-probe': { state: base({ phase: 'intro', round: ohneProbe(R1), hasPractice: false }) },
  intro: { state: base({ phase: 'intro', round: R2, kpis: kpis(P1), history: hist(P1) }) },
  'intro-lang': { state: base({ phase: 'intro', round: R_LANG, kpis: kpis(P4), history: hist(P1, P2, P3, P4) }) },

  voting: {
    state: base({ phase: 'voting', round: R1, history: [H_START, H_PROBE], votes: votes({ counts: { A: 9, B: 4, C: 7 } }, R1.options) }),
  },
  // Längste denkbare Frage mit vier langen Optionen
  'voting-lang': {
    state: base({
      phase: 'voting',
      round: R_LANG,
      kpis: kpis(P4),
      history: hist(P1, P2, P3, P4),
      votes: votes({ counts: { A: 3, B: 11, C: 2, D: 5 } }, R_LANG.options),
    }),
  },
  'voting-probe': {
    state: base({ phase: 'voting', round: R0, votes: votes({ counts: { A: 100, B: 0, C: 0 } }, R0.options) }),
  },
  'lobby-offline': { state: base({}), offline: true },
  'voting-ohne-stimme': {
    state: base({ phase: 'voting', round: R1, history: [H_START, H_PROBE], votes: votes({ counts: OHNE }, R1.options) }),
  },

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
  // Sehr ungleiche Verteilung: trotzdem keine Option hervorgehoben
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
  'revealed-gleich': {
    state: base({
      phase: 'revealed',
      round: R2,
      kpis: kpis(P2),
      history: hist(P1, P2),
      votes: votes({ counts: GLEICH }, R2.options),
      reveal: reveal(R2.options, GLEICH, P1, P2, { U: 5, Z: 5 }),
    }),
  },
  // Ohne Stimmen: alle 0 %, die Werte bleiben, der Punkt der Runde liegt auf dem vorigen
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
  'revealed-runde3': {
    state: base({
      phase: 'revealed',
      round: R3,
      kpis: kpis(P3),
      history: hist(P1, P2, P3),
      votes: votes({ counts: { A: 12, B: 7, C: 3 } }, R3.options),
      reveal: reveal(R3.options, { A: 12, B: 7, C: 3 }, P2, P3, { Z: -10 }),
    }),
  },
  'revealed-ohne-probe': {
    state: base({
      phase: 'revealed',
      round: ohneProbe(R1),
      hasPractice: false,
      kpis: kpis(P1),
      history: [H_START, { label: 'Runde 1', practice: false, values: P1 }],
      votes: votes({ counts: { A: 8, B: 9, C: 5 } }, R1.options),
      reveal: reveal(R1.options, { A: 8, B: 9, C: 5 }, START, P1, { U: 10, P: 5, Z: 5 }),
    }),
  },
  // Runde 5 mit langen Texten und vier Optionen
  'revealed-lang': {
    state: base({
      phase: 'revealed',
      round: R_LANG,
      kpis: kpis(P5),
      history: hist(P1, P2, P3, P4, P5),
      votes: votes({ counts: { A: 3, B: 11, C: 2, D: 5 } }, R_LANG.options),
      reveal: reveal(R_LANG.options, { A: 3, B: 11, C: 2, D: 5 }, P4, P5, { U: 10, P: 5, Z: 15 }),
    }),
  },
  final: {
    state: base({
      phase: 'final',
      kpis: kpis(P5),
      history: hist(P1, P2, P3, P4, P5),
      final: {
        ...FINAL_P5,
        rounds: roundResults([UNGLEICH, { A: 11, B: 5, C: 6 }, GLEICH, { A: 4, B: 15, C: 3 }, OHNE]),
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
        rounds: roundResults([{ A: 2, B: 17, C: 3 }, { A: 1, B: 6, C: 15 }, { A: 0, B: 22, C: 0 }, { A: 5, B: 12, C: 5 }, { A: 13, B: 5, C: 4 }]),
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
        rounds: roundResults([{ A: 4, B: 14, C: 4 }, { A: 3, B: 5, C: 14 }, null, { A: 6, B: 10, C: 6 }, { A: 7, B: 8, C: 7 }]),
      },
    }),
  },
  // Belastungsprobe: langes Ende, eine Runde mit vier Optionen und 100 %
  'final-ueberlang': {
    state: base({
      phase: 'final',
      hasPractice: false,
      kpis: kpis(P5),
      history: [H_START, ...[P1, P2, P3, P4, P5].map((values, i) => ({ label: `Runde ${i + 1}`, practice: false, values }))],
      final: {
        values: P5,
        average: 58.3,
        ending: {
          title: 'Nordlicht-Chatbot: Mittelständler zeigt, wie KI-Service geht',
          text: 'Ihr habt uns ehrlich beraten, gerne wieder. Beim nächsten Projekt melden wir uns bei euch.',
        },
        rounds: roundResults([{ A: 22, B: 0, C: 0 }, { A: 7, B: 7, C: 7 }, { A: 3, B: 11, C: 2, D: 5 }, null, { A: 1, B: 1, C: 20 }]),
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
    votes: R1_VOTES,
    reveal: reveal(R1.options, { A: 13, B: 6, C: 4 }, START, P1, { U: 10, P: 5, Z: 5 }),
  }),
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

// Schritte von Hand: ?fall=schritte, dann Pfeil rechts/links oder window.vorschauSchritt(n) (für die Bildfolgen).
// Enthält eine Live-Änderung der Stimmen (Hochzählen) und am Ende die Bilanz.
const SCHRITTE: PublicState[] = [
  WECHSEL[0]!,
  base({ phase: 'voting', round: R1, history: [H_START, H_PROBE], votes: votes({ counts: { A: 4, B: 3, C: 2 } }, R1.options) }),
  WECHSEL[1]!,
  WECHSEL[2]!,
  WECHSEL[3]!,
  WECHSEL[4]!,
  WECHSEL[5]!,
  CASES.final!.state!,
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
