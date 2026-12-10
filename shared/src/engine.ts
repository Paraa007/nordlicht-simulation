import type { DecisionView, DelayedHit, Effects, FinalView, HistoryPoint, KpiView, OptionKey, RevealView } from './protocol.js';
import type { Scenario, ScenarioEnding, ScenarioOption } from './schema.js';

// Spiellogik nach Spezifikation, Abschnitt 5. Reine Funktionen ohne Ein- und Ausgabe.

export interface TallyResult {
  winner: OptionKey | null;
  tie: OptionKey[] | null;
}

/**
 * Wertet Stimmen aus. Gezählt werden nur Optionen aus `allowed` (die Optionen der Runde).
 * Eindeutige Spitze: winner. Mehrere gleichauf an der Spitze: tie in der Reihenfolge von `allowed`.
 * Keine Stimmen: beides null.
 */
export function tally(counts: Partial<Record<OptionKey, number>>, allowed: OptionKey[]): TallyResult {
  let max = 0;
  for (const key of allowed) max = Math.max(max, counts[key] ?? 0);
  if (max <= 0) return { winner: null, tie: null };
  const leaders = allowed.filter((key) => (counts[key] ?? 0) === max);
  if (leaders.length === 1) return { winner: leaders[0]!, tie: null };
  return { winner: null, tie: leaders };
}

/**
 * Anteile in ganzen Prozent nach dem Verfahren des größten Rests: Jede Zahl wird abgerundet, die
 * fehlenden Prozentpunkte bekommen die größten Reste. So ergibt die Summe immer genau 100
 * (ohne Stimmen alles 0). Bei gleichem Rest geht der Punkt an die größere Zahl, dann an die frühere Position.
 */
export function percentShares(counts: number[]): number[] {
  const total = counts.reduce((a, b) => a + Math.max(0, b), 0);
  if (total <= 0) return counts.map(() => 0);
  const exact = counts.map((n) => (Math.max(0, n) / total) * 100);
  const out = exact.map((x) => Math.floor(x));
  let missing = 100 - out.reduce((a, b) => a + b, 0);
  const order = exact
    .map((x, i) => ({ i, rest: x - Math.floor(x), n: counts[i]! }))
    .sort((a, b) => b.rest - a.rest || b.n - a.n || a.i - b.i);
  for (const o of order) {
    if (missing <= 0) break;
    if (o.rest <= 0) continue;
    out[o.i]!++;
    missing--;
  }
  return out;
}

export interface RoundOutcome {
  index: number;               // Position in rounds[]
  id: number;
  number: number | null;       // 1..n für gewertete Runden, null für die Proberunde
  practice: boolean;
  decision: OptionKey | null;  // null = noch offen oder übersprungen
  before: Effects;             // Werte vor der Runde (Proberunde und Runde 1: Startwerte)
  after: Effects;              // Werte nach der Runde, begrenzt auf 0 bis 100; ohne Entscheidung gleich before
  effects: Effects;            // Effekte der gewählten Option, wie in der Inhaltsdatei
  delayed: DelayedHit[];       // in dieser Runde ausgelöste verzögerte Effekte
  reveal: RevealView | null;   // fertig für PublicState.reveal, null ohne Entscheidung
}

export interface Timeline {
  rounds: RoundOutcome[];      // ein Eintrag pro Runde in scenario.rounds
  history: HistoryPoint[];
  values: Effects;             // aktueller Wertungsstand (ohne Proberunde)
}

/** Startwerte aller Kennzahlen. */
export function startValues(scenario: Scenario): Effects {
  const values: Effects = {};
  for (const kpi of scenario.kpis) values[kpi.key] = kpi.start;
  return values;
}

/** Nummer einer Runde für die Anzeige: 1..n für gewertete Runden, null für die Proberunde. */
export function roundNumber(scenario: Scenario, index: number): number | null {
  const round = scenario.rounds[index];
  if (!round || round.practice) return null;
  return scenario.rounds.slice(0, index + 1).filter((r) => !r.practice).length;
}

/** Anzahl der gewerteten Runden. */
export function scoredRoundCount(scenario: Scenario): number {
  return scenario.rounds.filter((r) => !r.practice).length;
}

function findOption(scenario: Scenario, index: number, key: OptionKey): ScenarioOption {
  const round = scenario.rounds[index]!;
  const option = round.options.find((o) => o.key === key);
  if (!option) throw new Error(`Runde ${round.id} „${round.title}“ hat keine Option ${key}`);
  return option;
}

const clamp = (v: number) => Math.min(100, Math.max(0, v));

/**
 * Rechnet alle Runden durch. `decisions` hat einen Eintrag pro Runde in `scenario.rounds`
 * (fehlende Einträge zählen als null). null heißt noch nicht entschieden oder übersprungen:
 * Die Runde ändert dann nichts, verzögerte Effekte, die auf sie zeigen, verfallen.
 *
 * Werte nach einer Runde = Werte davor + Effekte der gewählten Option + verzögerte Effekte,
 * die auf diese Runde zeigen und deren Auslöser gewählt wurde, danach auf 0 bis 100 begrenzt.
 *
 * Für die Anzeige: Bevor der Verlauf einer Runde gezeigt wird, gilt `rounds[i].before`, danach `rounds[i].after`.
 * So zeigt die Proberunde ihren Probe-Stand, und Runde 1 beginnt wieder bei den Startwerten.
 *
 * Verlauf (`history`) für das Diagramm:
 * - Erster Punkt ist immer "Start" mit den Startwerten.
 * - Ist die Proberunde entschieden, folgt ein Punkt "Probe" mit `practice: true`. Er ist ein
 *   Abstecher: Das Diagramm verbindet ihn nur mit dem Start davor (z. B. gestrichelt) und nie
 *   mit dem nächsten Punkt. Die gewertete Linie läuft über alle Punkte mit `practice: false`,
 *   also Start → Runde 1 → Runde 2 … und beginnt damit wieder bei den Startwerten.
 * - Danach ein Punkt pro entschiedener gewerteter Runde, Beschriftung "Runde <n>".
 *   Übersprungene Runden bekommen keinen Punkt.
 */
export function computeTimeline(scenario: Scenario, decisions: (OptionKey | null)[]): Timeline {
  const start = startValues(scenario);
  const keys = scenario.kpis.map((k) => k.key);
  const history: HistoryPoint[] = [{ label: 'Start', practice: false, values: { ...start } }];
  const rounds: RoundOutcome[] = [];
  let running: Effects = { ...start };

  scenario.rounds.forEach((round, i) => {
    const practice = round.practice === true;
    const number = roundNumber(scenario, i);
    const decision = decisions[i] ?? null;
    const before: Effects = practice ? { ...start } : { ...running };
    const base = { index: i, id: round.id, number, practice, decision, before };

    if (decision === null) {
      rounds.push({ ...base, after: { ...before }, effects: {}, delayed: [], reveal: null });
      return;
    }

    const option = findOption(scenario, i, decision);
    const hits: DelayedHit[] = [];
    // Verzögerte Effekte früherer, tatsächlich gewählter Optionen, die auf diese Runde zeigen
    for (let j = 0; j < i; j++) {
      const earlier = decisions[j] ?? null;
      if (earlier === null) continue;
      const source = findOption(scenario, j, earlier);
      for (const d of source.delayed ?? []) {
        if (d.round !== round.id) continue;
        hits.push({
          fromRoundTitle: scenario.rounds[j]!.title,
          fromOption: earlier,
          fromLabel: source.label,
          text: d.text,
          effects: { ...d.effects },
        });
      }
    }

    const after: Effects = {};
    for (const key of keys) {
      let v = before[key] ?? 0;
      v += option.effects[key] ?? 0;
      for (const hit of hits) v += hit.effects[key] ?? 0;
      after[key] = clamp(v);
    }

    const effects = { ...option.effects };
    const reveal: RevealView = { option: decision, label: option.label, effects, delayed: hits, before, after };
    rounds.push({ ...base, after, effects, delayed: hits, reveal });
    history.push({ label: practice ? 'Probe' : `Runde ${number}`, practice, values: { ...after } });
    if (!practice) running = after;
  });

  return { rounds, history, values: { ...running } };
}

/** Kennzahlen für die Anzeige: Wert und Veränderung zum Start. */
export function kpiViews(scenario: Scenario, values: Effects): KpiView[] {
  return scenario.kpis.map((kpi) => {
    const value = values[kpi.key] ?? kpi.start;
    return { key: kpi.key, label: kpi.label, start: kpi.start, value, delta: value - kpi.start };
  });
}

/** Durchschnitt der Kennzahlen, auf eine Nachkommastelle gerundet. */
export function average(scenario: Scenario, values: Effects): number {
  const sum = scenario.kpis.reduce((acc, kpi) => acc + (values[kpi.key] ?? kpi.start), 0);
  return Math.round((sum / scenario.kpis.length) * 10) / 10;
}

// Prüft die Bedingung eines Endes. Verglichen wird der gerundete Durchschnitt, damit Anzeige
// und Entscheidung zusammenpassen.
function endingMatches(
  scenario: Scenario,
  ending: ScenarioEnding,
  avg: number,
  decisions: (OptionKey | null)[],
): boolean {
  const when = ending.when;
  if (!when) return true;
  if (when.avgMin !== undefined && !(avg >= when.avgMin)) return false;
  if (when.avgMax !== undefined && !(avg < when.avgMax)) return false;
  const decisionFor = (roundId: number) => {
    const idx = scenario.rounds.findIndex((r) => r.id === roundId);
    return idx < 0 ? null : (decisions[idx] ?? null);
  };
  if (when.chose?.some((c) => decisionFor(c.round) !== c.option)) return false;
  if (when.notChose?.some((c) => decisionFor(c.round) === c.option)) return false;
  return true;
}

/** Bilanz am Ende: Endwerte, Durchschnitt, erstes passendes Ende und die Entscheidungen der Gruppe. */
export function evaluateFinal(scenario: Scenario, decisions: (OptionKey | null)[]): FinalView {
  const { values } = computeTimeline(scenario, decisions);
  const avg = average(scenario, values);
  const endings = scenario.final.endings;
  const ending = endings.find((e) => endingMatches(scenario, e, avg, decisions)) ?? endings[endings.length - 1]!;

  const path: (OptionKey | null)[] = [];
  const chosen: DecisionView[] = [];
  scenario.rounds.forEach((round, i) => {
    if (round.practice) return;
    const option = decisions[i] ?? null;
    path.push(option);
    chosen.push({
      number: roundNumber(scenario, i)!,
      option,
      label: option === null ? null : findOption(scenario, i, option).label,
    });
  });

  return {
    values,
    average: avg,
    ending: { title: ending.title, text: ending.text },
    path,
    decisions: chosen,
  };
}
