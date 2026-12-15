import type {
  DelayedHit,
  Effects,
  FinalView,
  GameResultView,
  GameSummaryView,
  GameTexts,
  HeadlineView,
  HintView,
  HistoryPoint,
  KpiView,
  MediaKind,
  OptionKey,
  PhishingConfig,
  PhishRun,
  RevealView,
  RoundPhase,
  RoundResultView,
  RoundType,
  ShareView,
  StepView,
  TapConfig,
  TopEntry,
} from './protocol.js';
import type { Scenario, ScenarioEnding, ScenarioGameRound, ScenarioRound, ScenarioVoteRound } from './schema.js';
import { WELLE_DEHNUNG_MAX, welleAnzahl, welleMinAbstand } from './welle.js';

// Spiellogik nach Spezifikation, Abschnitte 5 und 11. Reine Funktionen ohne Ein- und Ausgabe.
//
// Es gibt keinen Gewinner: Jede Stimme zählt anteilig. Die Wirkung einer Runde ist je Kennzahl die
// Summe über alle Optionen aus Stimmenanteil mal Punkte der Option. Spielrunden wirken mit festen
// Punkten je nach Erfolg.

/** Stimmen je Option. Fehlende Optionen zählen als 0. */
export type Counts = Partial<Record<OptionKey, number>>;

/**
 * Stimmen einer Runde für die Wertung. null heißt: Die Runde wird nicht gewertet, weil ihr Verlauf
 * noch nicht gezeigt wurde, weil sie übersprungen wurde oder weil sie eine abgeschaltete Proberunde ist.
 * Ein Objekt ohne Stimmen (alles 0) ist eine gewertete Runde mit Wirkung 0.
 */
export type RoundVotes = Counts | null;

/**
 * Ergebnis einer Spielrunde für die Wertung, Eintrag pro Runde wie bei den Stimmen.
 * null: Spiel noch nicht ausgewertet, übersprungen oder keine Spielrunde.
 */
export type RoundGame = GameResultView | null;

export const isVoteRound = (r: ScenarioRound | undefined): r is ScenarioVoteRound => r?.type === 'vote';
export const isGameRound = (r: ScenarioRound | undefined): r is ScenarioGameRound => r?.type === 'game';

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
export function totalVotes(round: ScenarioVoteRound, counts: Counts): number {
  return round.options.reduce((sum, o) => sum + countOf(counts, o.key), 0);
}

/** Anteile für die Anzeige: eine Zeile pro Option in der Reihenfolge der Inhaltsdatei, ganze Prozent mit Summe 100. */
export function shareViews(round: ScenarioVoteRound, counts: Counts): ShareView[] {
  const percent = percentShares(round.options.map((o) => countOf(counts, o.key)));
  return round.options.map((o, i) => ({ key: o.key, label: o.label, percent: percent[i]! }));
}

const isPractice = (r: ScenarioRound | undefined) => isVoteRound(r) && r.practice === true;

/** Ist die Runde im Spiel? Proberunden fallen mit `practiceRound: false` vollständig heraus. */
export function isActiveRound(scenario: Scenario, index: number): boolean {
  const round = scenario.rounds[index];
  if (!round) return false;
  return !(isPractice(round) && scenario.practiceRound === false);
}

/** Gibt es im Ablauf eine Proberunde? */
export function hasPractice(scenario: Scenario): boolean {
  return scenario.practiceRound !== false && scenario.rounds.some(isPractice);
}

export interface RoundOutcome {
  index: number;               // Position in rounds[]
  id: number;
  kind: RoundType;
  number: number | null;       // 1..n für gewertete Abstimmungsrunden, sonst null
  gameNumber: number | null;   // 1..m für Spielrunden, sonst null
  practice: boolean;
  counted: boolean;            // false: noch offen, übersprungen oder abgeschaltet; die Runde ändert dann nichts
  counts: Counts;              // Stimmen je Option der Runde (alle Optionen, ohne Stimmen 0; Spielrunde leer)
  shares: ShareView[];         // Anteile in ganzen Prozent, leer, wenn nicht gewertet oder Spielrunde
  before: Effects;             // Werte vor der Runde (Proberunde und Runde 1: Startwerte)
  after: Effects;              // Werte nach der Runde, begrenzt auf 0 bis 100; nicht gewertet gleich before
  effects: Effects;            // gerundete Gesamtänderung der Runde je Kennzahl (mit Spätfolgen, ohne Begrenzung)
  delayed: DelayedHit[];       // in dieser Runde ausgelöste Spätfolgen mit Anteil über 0
  reveal: RevealView | null;   // fertig für PublicState.reveal, null bei nicht gewerteten und Spielrunden
  success: boolean | null;     // Spielrunde: Erfolg; sonst null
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

/** Nummer einer Abstimmungsrunde für die Anzeige: 1..n für gewertete Runden, null für Proberunde und Spiele. */
export function roundNumber(scenario: Scenario, index: number): number | null {
  const round = scenario.rounds[index];
  if (!isVoteRound(round) || round.practice) return null;
  return scenario.rounds.slice(0, index + 1).filter((r) => isVoteRound(r) && !r.practice).length;
}

/** Anzahl der gewerteten Abstimmungsrunden (ohne Proberunde, ohne Spiele). */
export function scoredRoundCount(scenario: Scenario): number {
  return scenario.rounds.filter((r) => isVoteRound(r) && !r.practice).length;
}

/** Nummer einer Spielrunde: 1..m, sonst null. */
export function gameNumber(scenario: Scenario, index: number): number | null {
  if (!isGameRound(scenario.rounds[index])) return null;
  return scenario.rounds.slice(0, index + 1).filter(isGameRound).length;
}

/** Anzahl der Spielrunden. */
export function gameCount(scenario: Scenario): number {
  return scenario.rounds.filter(isGameRound).length;
}

const clamp = (v: number) => Math.min(100, Math.max(0, v));

/** Wendet ganze Änderungen auf einen Stand an, begrenzt auf 0 bis 100. Fehlende Schlüssel zählen als 0. */
export function applyEffects(values: Effects, effects: Effects): Effects {
  const out: Effects = {};
  for (const [key, value] of Object.entries(values)) out[key] = clamp(value + (effects[key] ?? 0));
  return out;
}

/** Wirkung eines Spiels laut Inhaltsdatei, mit allen KPI-Schlüsseln (fehlende 0). */
export function gameEffects(scenario: Scenario, round: ScenarioGameRound, success: boolean): Effects {
  const source = success ? round.game.effects.success : round.game.effects.failure;
  const out: Effects = {};
  for (const kpi of scenario.kpis) out[kpi.key] = source[kpi.key] ?? 0;
  return out;
}

function checkCounts(round: ScenarioVoteRound, counts: Counts): void {
  for (const key of Object.keys(counts) as OptionKey[]) {
    if ((counts[key] ?? 0) > 0 && !round.options.some((o) => o.key === key)) {
      throw new Error(`Runde ${round.id} „${round.title}“ hat keine Option ${key}`);
    }
  }
}

/** Stimmen einer Runde für die Wertung, mit Rücksicht auf abgeschaltete Proberunden. */
function votesFor(scenario: Scenario, votes: RoundVotes[], index: number): Counts | null {
  if (!isActiveRound(scenario, index) || !isVoteRound(scenario.rounds[index])) return null;
  return votes[index] ?? null;
}

/**
 * Rechnet alle Runden durch. `votes` und `games` haben je einen Eintrag pro Runde in `scenario.rounds`
 * (fehlende Einträge zählen als null). Proberunden zählen mit `practiceRound: false` immer als null.
 *
 * Wirkung einer gewerteten Abstimmungsrunde je Kennzahl:
 *   Summe über alle Optionen aus (Stimmen der Option / alle Stimmen) mal Punkte der Option
 *   plus alle Spätfolgen, die auf diese Runde zeigen, jeweils mal dem Stimmenanteil, den die
 *   auslösende Option in ihrer eigenen Runde hatte.
 * Diese Summe wird als Kommazahl gebildet und erst dann einmal je Kennzahl kaufmännisch auf eine ganze
 * Zahl gerundet (`effects`). Danach: Stand + effects, begrenzt auf 0 bis 100.
 * Ohne Stimmen ist der eigene Anteil der Runde 0; Spätfolgen früherer Runden wirken trotzdem.
 * Übersprungene Runden ändern nichts, Spätfolgen, die auf sie zeigen, verfallen.
 *
 * Wirkung einer Spielrunde: `game.effects.success` bzw. `failure` aus der Inhaltsdatei je nach
 * `games[i].success`. Ohne Eintrag (null) ändert das Spiel nichts.
 *
 * Verlauf (`history`) für das Diagramm:
 * - Erster Punkt ist immer "Start" mit den Startwerten.
 * - Ist die Proberunde gewertet, folgt ein Punkt "Probe" mit `practice: true` (Abstecher).
 * - Danach ein Punkt pro gewerteter Runde: "Runde <n>" bzw. "Spiel <m>".
 *   Übersprungene Runden und Spiele bekommen keinen Punkt.
 */
export function computeTimeline(scenario: Scenario, votes: RoundVotes[], games: RoundGame[] = []): Timeline {
  const start = startValues(scenario);
  const keys = scenario.kpis.map((k) => k.key);
  const history: HistoryPoint[] = [{ label: 'Start', practice: false, values: { ...start } }];
  const rounds: RoundOutcome[] = [];
  let running: Effects = { ...start };

  scenario.rounds.forEach((round, i) => {
    if (round.type === 'game') {
      const n = gameNumber(scenario, i)!;
      const before: Effects = { ...running };
      const base = { index: i, id: round.id, kind: 'game' as const, number: null, gameNumber: n, practice: false, counts: {}, shares: [], before, delayed: [], reveal: null };
      const result = games[i] ?? null;
      if (!result) {
        rounds.push({ ...base, counted: false, after: { ...before }, effects: {}, success: null });
        return;
      }
      const effects = gameEffects(scenario, round, result.success);
      const after = applyEffects(before, effects);
      rounds.push({ ...base, counted: true, after, effects, success: result.success });
      history.push({ label: `Spiel ${n}`, practice: false, values: { ...after } });
      running = after;
      return;
    }

    const practice = round.practice === true;
    const number = roundNumber(scenario, i);
    const raw = votesFor(scenario, votes, i);
    const counts: Counts = {};
    for (const o of round.options) counts[o.key] = raw ? countOf(raw, o.key) : 0;
    const before: Effects = practice ? { ...start } : { ...running };
    const base = { index: i, id: round.id, kind: 'vote' as const, number, gameNumber: null, practice, counts, before, success: null };

    if (raw === null) {
      rounds.push({ ...base, counted: false, shares: [], after: { ...before }, effects: {}, delayed: [], reveal: null });
      return;
    }
    checkCounts(round, raw);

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
      const source = scenario.rounds[j]!;
      if (earlier === null || !isVoteRound(source)) continue;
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
 * Schlagzeile der Bilanz: Text der stärksten Kennzahl (höchster Endwert). Bei Gleichstand gilt die
 * Reihenfolge der Kennzahlen in der Datei (U, P, Z). null, wenn die Datei keine Schlagzeilen hat.
 */
export function headlineFor(scenario: Scenario, values: Effects): HeadlineView | null {
  const h = scenario.final.headlines;
  if (!h) return null;
  let best = scenario.kpis[0]!;
  for (const kpi of scenario.kpis) {
    if ((values[kpi.key] ?? kpi.start) > (values[best.key] ?? best.start)) best = kpi;
  }
  return { source: h.source, kpi: best.key, title: h.titles[best.key] ?? '' };
}

/**
 * Hatte die Option in der Runde mindestens die Hälfte der Stimmen? Übersprungene Runden und Runden
 * ohne Stimmen: nein.
 */
function hadHalf(scenario: Scenario, votes: RoundVotes[], roundId: number, option: OptionKey): boolean {
  const idx = scenario.rounds.findIndex((r) => r.id === roundId);
  const round = scenario.rounds[idx];
  if (idx < 0 || !isVoteRound(round)) return false;
  const counts = votesFor(scenario, votes, idx);
  if (!counts) return false;
  const total = totalVotes(round, counts);
  return total > 0 && 2 * countOf(counts, option) >= total;
}

// Prüft die Bedingung eines Endes. Verglichen wird der gerundete Durchschnitt, damit Anzeige
// und Entscheidung zusammenpassen.
function endingMatches(scenario: Scenario, ending: ScenarioEnding, avg: number, votes: RoundVotes[]): boolean {
  const when = ending.when;
  if (!when) return true;
  if (when.avgMin !== undefined && !(avg >= when.avgMin)) return false;
  if (when.avgMax !== undefined && !(avg < when.avgMax)) return false;
  if (when.chose?.some((c) => !hadHalf(scenario, votes, c.round, c.option))) return false;
  if (when.notChose?.some((c) => hadHalf(scenario, votes, c.round, c.option))) return false;
  return true;
}

/**
 * Bilanz am Ende: Endwerte, Durchschnitt, erstes passendes Ende (falls die Datei welche hat), Schlagzeile,
 * Stimmenverteilung je gewerteter Abstimmungsrunde, Ergebnis je Spiel und das Abschluss-Medium.
 */
export function evaluateFinal(scenario: Scenario, votes: RoundVotes[], games: RoundGame[] = []): FinalView {
  const tl = computeTimeline(scenario, votes, games);
  const avg = average(scenario, tl.values);
  const endings = scenario.final.endings;
  const ending = endings.length === 0 ? null : (endings.find((e) => endingMatches(scenario, e, avg, votes)) ?? endings[endings.length - 1]!);

  const rounds: RoundResultView[] = [];
  const gameRows: GameSummaryView[] = [];
  tl.rounds.forEach((r) => {
    const round = scenario.rounds[r.index]!;
    if (round.type === 'game') {
      const result = games[r.index] ?? null;
      gameRows.push({
        index: r.index,
        number: r.gameNumber!,
        title: round.title,
        kind: round.game.kind,
        skipped: !result,
        result,
        winner: result?.top[0] ?? null,
      });
      return;
    }
    if (r.practice) return;
    rounds.push({ number: r.number!, skipped: !r.counted, shares: r.counted ? r.shares : [] });
  });

  return {
    values: tl.values,
    average: avg,
    ending: ending ? { title: ending.title, text: ending.text } : null,
    headline: headlineFor(scenario, tl.values),
    rounds,
    games: gameRows,
    media: scenario.final.media ?? null,
  };
}

// ---- Ablauf: Phasen, Beschriftungen, Schritte (Abschnitt 11.2) ----

/** Anzeigename je Medienart, z. B. für "Video zeigen". */
export const MEDIA_LABELS: Record<MediaKind, string> = {
  teams: 'Nachricht',
  news: 'Zeitung',
  call: 'Anruf',
  video: 'Video',
  board: 'Einblendung',
};

/**
 * Phasen einer Runde in ihrer Reihenfolge. Abstimmungsrunde:
 * [media] → [intro] → voting → revealed → [reaction] → [resolution]
 * (media nur mit Medium, intro nur mit situation, reaction nur mit opts.reaction, resolution nur mit Auflösung).
 * Spielrunde: game_intro → game_live → game_result.
 */
export function roundPhases(scenario: Scenario, index: number, opts: { reaction?: boolean } = {}): RoundPhase[] {
  const round = scenario.rounds[index];
  if (!round) return [];
  if (round.type === 'game') return ['game_intro', 'game_live', 'game_result'];
  const phases: RoundPhase[] = [];
  if (round.media) phases.push('media');
  if (round.situation) phases.push('intro');
  phases.push('voting', 'revealed');
  if (opts.reaction) phases.push('reaction');
  if (round.resolution) phases.push('resolution');
  return phases;
}

/**
 * Text im Weiter-Knopf: beschreibt, was der nächste Klick zeigt. target null heißt Bilanz.
 * Beispiele: "Video zeigen", "Szenario zeigen", "Frage zeigen", "Abstimmung schließen",
 * "Auflösung zeigen", "Spiel 1 ankündigen", "Spiel starten", "Spiel beenden", "Bilanz zeigen".
 */
export function nextLabel(scenario: Scenario, target: { index: number; phase: RoundPhase } | null): string {
  if (!target) return 'Bilanz zeigen';
  const round = scenario.rounds[target.index];
  switch (target.phase) {
    case 'media': {
      const kind = isVoteRound(round) ? round.media?.kind : undefined;
      return `${kind ? MEDIA_LABELS[kind] : 'Medium'} zeigen`;
    }
    case 'intro': return 'Szenario zeigen';
    case 'voting': return 'Frage zeigen';
    case 'revealed': return 'Abstimmung schließen';
    case 'reaction': return 'Reaktion zeigen';
    case 'resolution': return 'Auflösung zeigen';
    case 'game_intro': return `Spiel ${gameNumber(scenario, target.index) ?? ''} ankündigen`;
    case 'game_live': return 'Spiel starten';
    case 'game_result': return 'Spiel beenden';
  }
}

/** Kleine Zeile unter dem Weiter-Knopf, sonst null. */
export function nextHint(target: { phase: RoundPhase } | null): string | null {
  switch (target?.phase) {
    case 'voting': return 'öffnet zugleich die Abstimmung';
    case 'game_live': return 'Countdown 3, 2, 1, dann läuft das Spiel';
    case 'game_result': return 'beendet das Spiel vorzeitig und wertet aus';
    default: return null;
  }
}

/** Ablauf für den Rundenfortschritt der Moderation: aktive Runden mit "Probe", "Runde n", "Spiel m". */
export function stepViews(scenario: Scenario): StepView[] {
  const steps: StepView[] = [];
  scenario.rounds.forEach((round, i) => {
    if (!isActiveRound(scenario, i)) return;
    if (round.type === 'game') steps.push({ index: i, kind: 'game', label: `Spiel ${gameNumber(scenario, i)}`, title: round.title });
    else if (round.practice) steps.push({ index: i, kind: 'practice', label: 'Probe', title: round.title });
    else steps.push({ index: i, kind: 'vote', label: `Runde ${roundNumber(scenario, i)}`, title: round.title });
  });
  return steps;
}

// ---- Rollenhinweise (Abschnitt 11.5) ----

/**
 * Gruppe für eine neue Person: eine der Gruppen mit den wenigsten Mitgliedern, bei Gleichstand zufällig.
 * counts hat einen Eintrag je Gruppe. random liefert Zahlen in [0, 1).
 */
export function pickGroup(counts: number[], random: () => number = Math.random): number {
  const min = Math.min(...counts);
  const candidates = counts.flatMap((c, i) => (c === min ? [i] : []));
  const pick = Math.min(candidates.length - 1, Math.floor(random() * candidates.length));
  return candidates[pick]!;
}

/** Rollenhinweis einer Gruppe in einer Runde, sonst null. */
export function hintFor(round: ScenarioRound | undefined, group: number | null): HintView | null {
  if (!isVoteRound(round) || !round.hints || group === null) return null;
  const h = round.hints[group];
  return h ? { label: h.label, text: h.text } : null;
}

// ---- Texte ----

/** Ganze Zahl mit Tausenderpunkt: 1500 → "1.500", -1500 → "-1.500". */
export function formatNumberDe(n: number): string {
  const r = Math.round(n);
  const s = String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return r < 0 ? `-${s}` : s;
}

/** Setzt [Name] für jeden bekannten Namen ein (Zahlen mit Tausenderpunkt). Unbekannte bleiben stehen. */
export function fillPlaceholders(text: string, values: Record<string, number>): string {
  return text.replace(/\[([^\]]+)\]/g, (all, name: string) => (values[name] === undefined ? all : formatNumberDe(values[name]!)));
}

/** Spieltexte mit eingesetztem [Ziel]. [Anzahl] bleibt stehen. */
export function gameTextsWithTarget(texts: GameTexts, target: number): GameTexts {
  const fill = (t: string) => fillPlaceholders(t, { Ziel: target });
  const out: GameTexts = { intro: fill(texts.intro), success: fill(texts.success), failure: fill(texts.failure) };
  if (texts.headline) out.headline = fill(texts.headline);
  if (texts.rule) out.rule = fill(texts.rule);
  if (texts.pointe) out.pointe = fill(texts.pointe);
  return out;
}

// ---- Ranglisten ----

/** Rangliste nach value, absteigend (desc) oder aufsteigend; Gleichstand nach Spielernummer. Plätze 1, 2, 3 … ohne Lücken. */
function rank(entries: { number: number; name: string; value: number }[], dir: 'asc' | 'desc'): TopEntry[] {
  return [...entries]
    .sort((a, b) => (dir === 'desc' ? b.value - a.value : a.value - b.value) || a.number - b.number)
    .map((e, i) => ({ rank: i + 1, number: e.number, name: e.name, value: e.value }));
}

// ---- Spiel 1: Belege-Marathon (Abschnitt 11.6) ----

export interface TapEntry { number: number; name: string; taps: number }

/** Ziel = Teilnehmende beim Start × tapsPerPlayer, mindestens minTarget. */
export function tapTarget(config: TapConfig, participants: number): number {
  return Math.max(config.minTarget, Math.max(0, Math.floor(participants)) * config.tapsPerPlayer);
}

/**
 * Neuer angenommener Stand eines Geräts. reported ist der gemeldete Gesamtstand seit Spielstart,
 * elapsedMs die Serverzeit seit startsAt. Höchstens maxTapsPerSec je Sekunde Spielzeit
 * (Spielzeit begrenzt auf 0 bis durationSec), der Rest wird verworfen. Der Stand sinkt nie.
 * Ungültige Meldungen (keine ganze Zahl, negativ) ändern nichts.
 */
export function acceptTaps(config: TapConfig, accepted: number, reported: number, elapsedMs: number): number {
  if (!Number.isInteger(reported) || reported < 0) return accepted;
  const played = Math.min(Math.max(0, elapsedMs), config.durationSec * 1000);
  const cap = Math.floor((config.maxTapsPerSec * played) / 1000);
  return Math.max(accepted, Math.min(reported, cap));
}

/** Volle Rangliste des Belege-Marathons: meiste Taps zuerst, nur Geräte mit mindestens einem Tap. */
export function rankTap(entries: TapEntry[]): TopEntry[] {
  return rank(entries.filter((e) => e.taps > 0).map((e) => ({ number: e.number, name: e.name, value: e.taps })), 'desc');
}

/** Ergebnis des Belege-Marathons aus den angenommenen Taps aller Teilnehmenden. */
export function tapResult(scenario: Scenario, round: ScenarioGameRound, participants: number, entries: TapEntry[]): GameResultView {
  const config = round.game as TapConfig;
  const target = tapTarget(config, participants);
  const value = entries.reduce((sum, e) => sum + Math.max(0, e.taps), 0);
  const success = value >= target;
  const text = success ? round.texts.success : round.texts.failure;
  return {
    success,
    participants,
    value,
    target,
    redTotal: null,
    missed: null,
    top: rankTap(entries).slice(0, 3),
    message: fillPlaceholders(text, { Ziel: target, Anzahl: value }),
    effects: gameEffects(scenario, round, success),
  };
}

// ---- Spiel 2: Phishing-Welle (Abschnitt 11.7) ----

export interface PhishEntry {
  number: number;
  name: string;
  closed: number;          // höchster angenommener Zwischenstand bzw. Wert aus dem Ergebnis
  leaked: number;
  run: PhishRun | null;    // gemeldetes Ergebnis, null ohne phishDone
}

/** Alle roten Meldungen im Raum und wie viele davon abgewehrt sein müssen, damit das Schild hält. */
export function shieldTotals(config: PhishingConfig, participants: number): { redTotal: number; needed: number } {
  const redTotal = config.redCount * Math.max(0, Math.floor(participants));
  const needed = Math.ceil(redTotal * config.shieldShare - 1e-9);
  return { redTotal, needed };
}

/** Schild hält, wenn es rote Meldungen gibt und mindestens needed davon abgewehrt wurden. */
export function shieldHolds(config: PhishingConfig, participants: number, closed: number): boolean {
  const { redTotal, needed } = shieldTotals(config, participants);
  return redTotal > 0 && closed >= needed;
}

/**
 * Höchstens so viele Meldungen kann ein Gerät nach elapsedMs schon gesehen haben: Vor jeder Meldung liegt
 * mindestens der kürzeste Abstand (welleMinAbstand), auch vor der ersten.
 */
export function maxMessagesAt(config: PhishingConfig, elapsedMs: number): number {
  const all = welleAnzahl(config);
  const gap = welleMinAbstand(config);
  if (gap <= 0) return all;
  return Math.min(all, Math.max(0, Math.floor(Math.max(0, elapsedMs) / gap)));
}

/**
 * Neuer angenommener Zwischenstand eines Geräts. Gemeldet werden Summen seit Start, keine Zuwächse.
 * Abgelehnt (alter Stand bleibt): keine ganzen Zahlen, negativ, closed + leaked mehr als redCount
 * oder mehr Meldungen, als nach elapsedMs möglich sind. Die Werte sinken nie.
 */
export function acceptPhishProgress(
  config: PhishingConfig,
  prev: { closed: number; leaked: number },
  reported: { closed: number; leaked: number },
  elapsedMs: number,
): { closed: number; leaked: number } {
  const { closed, leaked } = reported;
  if (!Number.isInteger(closed) || !Number.isInteger(leaked) || closed < 0 || leaked < 0) return prev;
  if (closed + leaked > config.redCount) return prev;
  if (closed + leaked > maxMessagesAt(config, elapsedMs)) return prev;
  return { closed: Math.max(prev.closed, closed), leaked: Math.max(prev.leaked, leaked) };
}

export interface PhishCheck {
  valid: boolean;          // Werte in sich stimmig; sonst wird das Ergebnis verworfen
  complete: boolean;       // alle roten Meldungen erledigt (closed + leaked = redCount)
  plausible: boolean;      // nicht unrealistisch schnell
  ranked: boolean;         // valid && complete && plausible: kommt in die Rangliste
  avgReactionMs: number | null; // mittlere Reaktionszeit der abgewehrten Meldungen (obere Schätzung)
}

/**
 * Prüft ein gemeldetes Ergebnis. Reaktionszeit = totalMs − greenTapped × greenPenaltyMs.
 * valid: ganze Zahlen ≥ 0, closed + leaked ≤ redCount, greenTapped ≤ greenCount,
 *   leaked × redFlightMinMs ≤ Reaktionszeit ≤ (closed + leaked) × redFlightMaxMs × WELLE_DEHNUNG_MAX
 *   (durchgekommene zählen mit ihrer vollen Flugzeit, abgewehrte höchstens so lange; lange Wege dauern bis zu
 *   WELLE_DEHNUNG_MAX-mal länger).
 * plausible: mittlere Reaktionszeit der abgewehrten Meldungen ≥ minAvgReactionMs. Die Flugzeiten der
 *   durchgekommenen kennt der Server nicht einzeln; er rechnet sie mit redFlightMinMs heraus, schätzt den
 *   Mittelwert also eher zu hoch (im Zweifel für die Person). Ohne abgewehrte Meldungen: ja.
 *   Ist elapsedMs angegeben (Serverzeit seit startsAt beim Eingang) und ist der Lauf vollständig, müssen
 *   außerdem alle Meldungen gestartet sein können: elapsedMs + 1000 ≥ Meldungen × welleMinAbstand.
 */
export function checkPhishRun(config: PhishingConfig, run: PhishRun, elapsedMs?: number): PhishCheck {
  const bad: PhishCheck = { valid: false, complete: false, plausible: false, ranked: false, avgReactionMs: null };
  const nums = [run.totalMs, run.closed, run.leaked, run.greenTapped];
  if (nums.some((n) => typeof n !== 'number' || !Number.isFinite(n) || n < 0)) return bad;
  if (![run.closed, run.leaked, run.greenTapped].every(Number.isInteger)) return bad;
  if (run.closed + run.leaked > config.redCount || run.greenTapped > config.greenCount) return bad;
  const reaction = run.totalMs - run.greenTapped * config.greenPenaltyMs;
  if (reaction < run.leaked * config.redFlightMinMs || reaction > (run.closed + run.leaked) * config.redFlightMaxMs * WELLE_DEHNUNG_MAX) return bad;
  const complete = run.closed + run.leaked === config.redCount;
  const closedMs = reaction - run.leaked * config.redFlightMinMs;
  const avgReactionMs = run.closed > 0 ? closedMs / run.closed : null;
  let plausible = avgReactionMs === null || avgReactionMs >= config.minAvgReactionMs;
  if (plausible && complete && elapsedMs !== undefined) {
    plausible = elapsedMs + 1000 >= welleAnzahl(config) * welleMinAbstand(config);
  }
  return { valid: true, complete, plausible, ranked: complete && plausible, avgReactionMs };
}

/** Volle Rangliste der Phishing-Welle: kleinste Gesamtzeit zuerst, nur vollständige und plausible Läufe. */
export function rankPhishing(config: PhishingConfig, entries: PhishEntry[]): TopEntry[] {
  const ranked = entries.filter((e) => e.run && checkPhishRun(config, e.run).ranked);
  return rank(ranked.map((e) => ({ number: e.number, name: e.name, value: e.run!.totalMs })), 'asc');
}

/**
 * Ergebnis der Phishing-Welle. value = Summe der abgewehrten roten Meldungen aller Teilnehmenden
 * (je Gerät höchstens redCount). missed = redTotal − value: alles, was nicht abgewehrt wurde,
 * zählt als durchgekommen, auch Meldungen von Geräten, die nichts gemeldet haben.
 */
export function phishingResult(scenario: Scenario, round: ScenarioGameRound, participants: number, entries: PhishEntry[]): GameResultView {
  const config = round.game as PhishingConfig;
  const { redTotal, needed } = shieldTotals(config, participants);
  const value = Math.min(redTotal, entries.reduce((sum, e) => sum + Math.min(config.redCount, Math.max(0, e.closed)), 0));
  const missed = redTotal - value;
  const success = shieldHolds(config, participants, value);
  const text = success ? round.texts.success : round.texts.failure;
  return {
    success,
    participants,
    value,
    target: needed,
    redTotal,
    missed,
    top: rankPhishing(config, entries).slice(0, 3),
    message: fillPlaceholders(text, { Ziel: needed, Anzahl: missed }),
    effects: gameEffects(scenario, round, success),
  };
}
