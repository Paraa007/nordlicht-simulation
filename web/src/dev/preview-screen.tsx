// Vorschau der Beamer-Ansicht mit erfundenen Zuständen: /preview-screen.html?fall=<name>
// Ohne ?fall erscheint eine Liste aller Fälle. Nur für die Entwicklung, nicht Teil des Builds.
// Wie in main.tsx: app.css zuerst, die Seite bringt screen.css selbst mit
import '../styles/app.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  DelayedHit,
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
const R3_VIER: RoundView = { ...R3, options: [...R3.options, opt('D', 'Externe Prüfung beauftragen')] };
const R4 = round(4, 'Presse', 'Die Lokalzeitung hat vom KI-Projekt bei Nordlicht gehört und will darüber berichten. Die Redaktion fragt bei euch an.', 'Wie reagiert ihr?', [
  opt('A', 'Interview, KPMG im Fokus'),
  opt('B', 'Mandant im Rampenlicht'),
  opt('C', 'Kein Kommentar'),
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

function reveal(option: OptionKey, label: string, before: Effects, after: Effects, effects: Effects, delayed: DelayedHit[] = []): RevealView {
  return { option, label, effects, delayed, before, after };
}

const CASES: Record<string, { state: PublicState | null; joinUrl?: string | null; offline?: boolean }> = {
  lobby: { state: base({}) },
  'lobby-leer': { state: base({ playerCount: 0 }), joinUrl: null },
  'lobby-eins': { state: base({ playerCount: 1 }) },

  'intro-probe': { state: base({ phase: 'intro', round: R0 }) },
  intro: { state: base({ phase: 'intro', round: R2, kpis: kpis(P1), history: hist(P1) }) },
  'intro-vier': { state: base({ phase: 'intro', round: R3_VIER, kpis: kpis(P2), history: hist(P1, P2) }) },
  'intro-lang': { state: base({ phase: 'intro', round: R_LANG, kpis: kpis(P4), history: hist(P1, P2, P3, P4) }) },

  voting: {
    state: base({ phase: 'voting', round: R2, kpis: kpis(P1), history: hist(P1), votes: votes({ counts: { A: 9, B: 4, C: 7 } }, R2.options) }),
  },
  'voting-lang': {
    state: base({
      phase: 'voting',
      round: R_LANG,
      kpis: kpis(P4),
      history: hist(P1, P2, P3, P4),
      votes: votes({ counts: { A: 3, B: 11, C: 2, D: 5 } }, R_LANG.options),
    }),
  },
  closed: {
    state: base({ phase: 'closed', round: R2, kpis: kpis(P1), history: hist(P1), votes: votes({ counts: { A: 6, B: 4, C: 12 }, winner: 'C' }, R2.options) }),
  },
  'closed-gleichstand': {
    state: base({ phase: 'closed', round: R2, kpis: kpis(P1), history: hist(P1), votes: votes({ counts: { A: 9, B: 4, C: 9 }, tie: ['A', 'C'] }, R2.options) }),
  },
  'closed-override': {
    state: base({
      phase: 'closed',
      round: R2,
      kpis: kpis(P1),
      history: hist(P1),
      votes: votes({ counts: { A: 9, B: 4, C: 9 }, winner: 'B', overridden: true }, R2.options),
    }),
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
  'revealed-eine-folge': {
    state: base({
      phase: 'revealed',
      round: R3,
      kpis: kpis(v(65, 55, 60)),
      history: hist(P1, P2, v(65, 55, 60)),
      votes: votes({ counts: { A: 4, B: 15, C: 3 }, winner: 'B' }, R3.options),
      reveal: reveal('B', 'Mandanten sofort informieren', P2, v(65, 55, 60), { Z: 10 }, [
        { fromRoundTitle: 'Angebot', fromOption: 'A', fromLabel: 'Lösung in 2 Wochen versprechen', text: 'Zeitdruck: Der KI-Fehler trifft härter', effects: { Z: -10 } },
      ]),
    }),
  },
  'revealed-folge': {
    state: base({
      phase: 'revealed',
      round: R4,
      kpis: kpis(P4),
      history: hist(P1, P2, P3, P4),
      votes: votes({ counts: { A: 5, B: 14, C: 3 }, winner: 'B' }, R4.options),
      reveal: reveal('B', 'Mandant im Rampenlicht', P3, P4, { P: 10, Z: 10 }, [
        { fromRoundTitle: 'Daten', fromOption: 'A', fromLabel: 'Trotzdem nutzen, geht schneller', text: 'Datenschutz-Panne wird publik', effects: { P: -20, Z: -15 } },
        { fromRoundTitle: 'KI-Fehler', fromOption: 'A', fromLabel: 'Leise beheben', text: 'Vertuschter Fehler landet in der Zeitung', effects: { P: -10 } },
      ]),
    }),
  },
  // Langer Rundentitel und langer Optionstitel: der Titel bricht zwischen Wörtern in eine zweite Zeile um
  'revealed-lang': {
    state: base({
      phase: 'revealed',
      round: R_LANG,
      kpis: kpis(P5),
      history: hist(P1, P2, P3, P4, P5),
      votes: votes({ counts: { A: 3, B: 11, C: 2, D: 5 }, winner: 'D' }, R_LANG.options),
      reveal: reveal('D', 'Drei Monate Betreuung zum Festpreis mit monatlichem Bericht', P4, P5, { U: 10, P: 5, Z: 15 }, [
        { fromRoundTitle: 'Presse', fromOption: 'B', fromLabel: 'Mandant im Rampenlicht', text: 'Der Mandant empfiehlt euch weiter', effects: { U: 5 } },
      ]),
    }),
  },
  'voting-leer': {
    state: base({ phase: 'voting', round: R2, kpis: kpis(P1), history: hist(P1), votes: votes({ counts: {} }, R2.options) }),
  },

  reaction: {
    state: base({
      phase: 'reaction',
      round: R1,
      kpis: kpis(P1),
      history: hist(P1),
      reveal: reveal('A', 'Lösung in 2 Wochen versprechen', START, P1, { U: 10, P: 5, Z: 5 }),
      reaction: {
        type: 'social_post',
        source: 'Geschäftsführung Nordlicht GmbH (Entwurf)',
        title: 'In zwei Wochen live',
        text: 'KPMG bringt unseren KI-Kundenservice in nur zwei Wochen an den Start. Wir sind gespannt, ob das Tempo hält.',
      },
    }),
  },
  'reaction-anruf': {
    state: base({
      phase: 'reaction',
      round: R2,
      kpis: kpis(P2),
      history: hist(P1, P2),
      reveal: reveal('A', 'Trotzdem nutzen, geht schneller', P1, P2, { U: 5, Z: 5 }),
      reaction: {
        type: 'call',
        source: 'Projektleiterin Nordlicht GmbH (Entwurf)',
        title: 'Anruf vom Mandanten',
        text: 'Toll, dass es so schnell weitergeht. Ihr habt die Daten vorher geprüft, oder?',
      },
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

function Preview() {
  const name = new URLSearchParams(window.location.search).get('fall');
  const c = name ? CASES[name] : undefined;
  if (!c) {
    return (
      <div className="shell shell-phone">
        <main className="shell-main stack">
          <h1 className="h2">Vorschau Beamer</h1>
          {name && <p className="lead">Den Fall "{name}" gibt es nicht.</p>}
          <ul className="stack">
            {Object.keys(CASES).map((k) => (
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
