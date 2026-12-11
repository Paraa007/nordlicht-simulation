import type { DelayedHit, Effects, FinalView, HistoryPoint, KpiView, OptionKey, RevealView, RoundResultView, ShareView } from './protocol.js';
import type { Scenario, ScenarioEnding, ScenarioRound } from './schema.js';

// Spiellogik nach Spezifikation, Abschnitt 5. Reine Funktionen ohne Ein- und Ausgabe.
//
// Es gibt keinen Gewinner: Jede Stimme zählt anteilig. Die Wirkung einer Runde ist je Kennzahl die
// Summe über alle Optionen aus Stimmenanteil mal Punkte der Option.

/** Stimmen je Option. Fehlende Optionen zählen als 0. */
export type Counts = Partial<Record<OptionKey, number>>;

/**
 * Stimmen einer Runde für die Wertung. null heißt: Die Runde wird nicht gewertet, weil ihr Verlauf
 * noch nicht gezeigt wurde, weil sie übersprungen wurde oder weil sie eine abgeschaltete Proberunde ist.
 * Ein Objekt ohne Stimmen (alles 0) ist eine gewertete Runde mit Wirkung 0.
 */
export type RoundVotes = Counts | null;

/**
 * Kaufmännisch auf eine ganze Zahl runden: 0,5 geht weg von null (2,5 → 3, −2,5 → −3).
 * Vorher wird auf 9 Nachkommastellen geglättet, damit Rechenreste wie 2,4999999999 als 2,5 zählen.
 */
export function roundHalfAway(x: number): number {
  const abs = Math.round(Math.abs(x) * 1e9) / 1e9;
  const r = Math.floor(abs + 0.5);
  return r === 0 ? 0 : Math.sign(x) * r;
}

/**
 * Anteile in ganzen Prozent nach dem Verfahren des größten Rests: Jede Zahl wird abgerundet, die
 * fehlenden Prozentpunkte bekommen die größten Reste. So ergibt die Summe immer genau 100
 * (ohne Stimmen alles 0). Bei gleichem Rest geht der Punkt an die größere Zahl, dann an die frühere Position.
 * Gerechnet wird mit ganzen Zahlen (Rest = n · 100 mod Summe), damit gleiche Reste nicht an
 * Kommazahl-Rauschen scheitern (2/8/2 ergibt 17/67/16, nicht 17/66/17).
 */
export function percentShares(counts: number[]): number[] {
  const n = counts.map((c) => Math.max(0, Math.round(c)));
  const total = n.reduce((a, b) => a + b, 0);
  if (total <= 0) return counts.map(() => 0);
  const out = n.map((c) => Math.floor((c * 100) / total));
  let missing = 100 - out.reduce((a, b) => a + b, 0);
  const order = n
    .map((c, i) => ({ i, rest: (c * 100) % total, n: c }))
    .sort((a, b) => b.rest - a.rest || b.n - a.n || a.i - b.i);
  for (const o of order) {
    if (missing <= 0) break;
    if (o.rest <= 0) continue;
    out[o.i]!++;
    missing--;
  }
  return out;
}

const countOf = (counts: Counts, key: OptionKey) => Math.max(0, counts[key] ?? 0);

/** Summe der Stimmen für die Optionen der Runde (Stimmen für fremde Schlüssel zählen nicht). */
export function totalVotes(round: ScenarioRound, counts: Counts): number {
  return round.options.reduce((sum, o) => sum + countOf(counts, o.key), 0);
}

/** Anteile für die Anzeige: eine Zeile pro Option in der Reihenfolge der Inhaltsdatei, ganze Prozent mit Summe 100. */
export function shareViews(round: ScenarioRound, counts: Counts): ShareView[] {
  const percent = percentShares(round.options.map((o) => countOf(counts, o.key)));
  return round.options.map((o, i) => ({ key: o.key, label: o.label, percent: percent[i]! }));
}

/** Ist die Runde im Spiel? Proberunden fallen mit `practiceRound: false` vollständig heraus. */
export function isActiveRound(scenario: Scenario, index: number): boolean {
  const round = scenario.rounds[index];
  if (!round) return false;
  return !(round.practice === true && scenario.practiceRound === false);
}

/** Gibt es im Ablauf eine Proberunde? */
export function hasPractice(scenario: Scenario): boolean {
  return scenario.practiceRound !== false && scenario.rounds.some((r) => r.practice === true);
}

export interface RoundOutcome {
  index: number;               // Position in rounds[]
  id: number;
  number: number | null;       // 1..n für gewertete Runden, null für die Proberunde
  practice: boolean;
  counted: boolean;            // false: noch offen, übersprungen oder abgeschaltet; die Runde ändert dann nichts
  counts: Counts;              // Stimmen je Option der Runde (alle Optionen, ohne Stimmen 0)
  shares: ShareView[];         // Anteile in ganzen Prozent, leer, wenn die Runde nicht gewertet wird
  before: Effects;             // Werte vor der Runde (Proberunde und Runde 1: Startwerte)
  after: Effects;              // Werte nach der Runde, begrenzt auf 0 bis 100; nicht gewertet gleich before
  effects: Effects;            // gerundete Gesamtänderung der Runde je Kennzahl (mit Spätfolgen, ohne Begrenzung)
  delayed: DelayedHit[];       // in dieser Runde ausgelöste Spätfolgen mit Anteil über 0
  reveal: RevealView | null;   // fertig für PublicState.reveal, null, wenn die Runde nicht gewertet wird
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

const clamp = (v: number) => Math.min(100, Math.max(0, v));

function checkCounts(scenario: Scenario, index: number, counts: Counts): void {
  const round = scenario.rounds[index]!;
  for (const key of Object.keys(counts) as OptionKey[]) {
    if ((counts[key] ?? 0) > 0 && !round.options.some((o) => o.key === key)) {
      throw new Error(`Runde ${round.id} „${round.title}“ hat keine Option ${key}`);
    }
  }
}

/** Stimmen einer Runde für die Wertung, mit Rücksicht auf abgeschaltete Proberunden. */
function votesFor(scenario: Scenario, votes: RoundVotes[], index: number): Counts | null {
  if (!isActiveRound(scenario, index)) return null;
  return votes[index] ?? null;
}

/**
 * Rechnet alle Runden durch. `votes` hat einen Eintrag pro Runde in `scenario.rounds`
 * (fehlende Einträge zählen als null). Proberunden zählen mit `practiceRound: false` immer als null.
 *
 * Wirkung einer gewerteten Runde je Kennzahl:
 *   Summe über alle Optionen aus (Stimmen der Option / alle Stimmen) mal Punkte der Option
 *   plus alle Spätfolgen, die auf diese Runde zeigen, jeweils mal dem Stimmenanteil, den die
 *   auslösende Option in ihrer eigenen Runde hatte.
 * Diese Summe wird als Kommazahl gebildet und erst dann einmal je Kennzahl kaufmännisch auf eine ganze
 * Zahl gerundet (`effects`). Danach: Stand + effects, begrenzt auf 0 bis 100.
 * Ohne Stimmen ist der eigene Anteil der Runde 0; Spätfolgen früherer Runden wirken trotzdem.
 * Übersprungene Runden ändern nichts, Spätfolgen, die auf sie zeigen, verfallen.
 *
 * Für die Anzeige: Bevor der Verlauf einer Runde gezeigt wird, gilt `rounds[i].before`, danach `rounds[i].after`.
 * So zeigt die Proberunde ihren Probe-Stand, und Runde 1 beginnt wieder bei den Startwerten.
 *
 * Verlauf (`history`) für das Diagramm:
 * - Erster Punkt ist immer "Start" mit den Startwerten.
 * - Ist die Proberunde gewertet, folgt ein Punkt "Probe" mit `practice: true`. Er ist ein Abstecher:
 *   Die gewertete Linie läuft über alle Punkte mit `practice: false`.
 * - Danach ein Punkt pro gewerteter Runde, Beschriftung "Runde <n>", auch wenn sie ohne Stimmen blieb.
 *   Übersprungene Runden bekommen keinen Punkt.
 */
export function computeTimeline(scenario: Scenario, votes: RoundVotes[]): Timeline {
  const start = startValues(scenario);
  const keys = scenario.kpis.map((k) => k.key);
  const history: HistoryPoint[] = [{ label: 'Start', practice: false, values: { ...start } }];
  const rounds: RoundOutcome[] = [];
  let running: Effects = { ...start };

  scenario.rounds.forEach((round, i) => {
    const practice = round.practice === true;
    const number = roundNumber(scenario, i);
    const raw = votesFor(scenario, votes, i);
    const counts: Counts = {};
    for (const o of round.options) counts[o.key] = raw ? countOf(raw, o.key) : 0;
    const before: Effects = practice ? { ...start } : { ...running };
    const base = { index: i, id: round.id, number, practice, counts, before };

    if (raw === null) {
      rounds.push({ ...base, counted: false, shares: [], after: { ...before }, effects: {}, delayed: [], reveal: null });
      return;
    }
    checkCounts(scenario, i, raw);

    // Eigene Wirkung als Kommazahl
    const total = totalVotes(round, counts);
    const exact: Effects = {};
    for (const key of keys) exact[key] = 0;
    if (total > 0) {
      for (const o of round.options) {
        const n = countOf(counts, o.key);
        if (n === 0) continue;
        for (const key of keys) exact[key]! += (n * (o.effects[key] ?? 0)) / total;
      }
    }

    // Spätfolgen früherer, gewerteter Runden, die auf diese Runde zeigen
    const hits: DelayedHit[] = [];
    for (let j = 0; j < i; j++) {
      const earlier = votesFor(scenario, votes, j);
      if (earlier === null) continue;
      const source = scenario.rounds[j]!;
      const sourceTotal = totalVotes(source, earlier);
      if (sourceTotal <= 0) continue;
      const percent = percentShares(source.options.map((o) => countOf(earlier, o.key)));
      source.options.forEach((o, oi) => {
        const n = countOf(earlier, o.key);
        if (n === 0) return;
        for (const d of o.delayed ?? []) {
          if (d.round !== round.id) continue;
          const shown: Effects = {};
          for (const [key, points] of Object.entries(d.effects)) {
            const weighted = (n * points) / sourceTotal;
            exact[key] = (exact[key] ?? 0) + weighted;
            shown[key] = roundHalfAway(weighted);
          }
          hits.push({ fromRoundTitle: source.title, fromOption: o.key, fromLabel: o.label, text: d.text, effects: shown, percent: percent[oi]! });
        }
      });
    }

    const effects: Effects = {};
    const after: Effects = {};
    for (const key of keys) {
      effects[key] = roundHalfAway(exact[key] ?? 0);
      after[key] = clamp((before[key] ?? 0) + effects[key]!);
    }

    const shares = shareViews(round, counts);
    const reveal: RevealView = { shares, effects, delayed: hits, before, after };
    rounds.push({ ...base, counted: true, shares, after, effects, delayed: hits, reveal });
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

/**
 * Hatte die Option in der Runde mindestens die Hälfte der Stimmen? Übersprungene Runden und Runden
 * ohne Stimmen: nein.
 */
function hadHalf(scenario: Scenario, votes: RoundVotes[], roundId: number, option: OptionKey): boolean {
  const idx = scenario.rounds.findIndex((r) => r.id === roundId);
  if (idx < 0) return false;
  const counts = votesFor(scenario, votes, idx);
  if (!counts) return false;
  const total = totalVotes(scenario.rounds[idx]!, counts);
  return total > 0 && 2 * countOf(counts, option) >= total;
}

// Prüft die Bedingung eines Endes. Verglichen wird der gerundete Durchschnitt, damit Anzeige
// und Entscheidung zusammenpassen.
// chose: erfüllt, wenn die Option in der Runde mindestens die Hälfte der Stimmen hatte.
// notChose: erfüllt, wenn sie weniger als die Hälfte hatte (auch bei übersprungener Runde oder ohne Stimmen).
function endingMatches(scenario: Scenario, ending: ScenarioEnding, avg: number, votes: RoundVotes[]): boolean {
  const when = ending.when;
  if (!when) return true;
  if (when.avgMin !== undefined && !(avg >= when.avgMin)) return false;
  if (when.avgMax !== undefined && !(avg < when.avgMax)) return false;
  if (when.chose?.some((c) => !hadHalf(scenario, votes, c.round, c.option))) return false;
  if (when.notChose?.some((c) => hadHalf(scenario, votes, c.round, c.option))) return false;
  return true;
}

/** Bilanz am Ende: Endwerte, Durchschnitt, erstes passendes Ende und die Stimmenverteilung je gewerteter Runde. */
export function evaluateFinal(scenario: Scenario, votes: RoundVotes[]): FinalView {
  const tl = computeTimeline(scenario, votes);
  const avg = average(scenario, tl.values);
  const endings = scenario.final.endings;
  const ending = endings.find((e) => endingMatches(scenario, e, avg, votes)) ?? endings[endings.length - 1]!;

  const rounds: RoundResultView[] = [];
  tl.rounds.forEach((r) => {
    if (r.practice) return;
    rounds.push({ number: r.number!, skipped: !r.counted, shares: r.counted ? r.shares : [] });
  });

  return {
    values: tl.values,
    average: avg,
    ending: { title: ending.title, text: ending.text },
    rounds,
  };
}
