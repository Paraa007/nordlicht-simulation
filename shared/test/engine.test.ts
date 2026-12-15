import { describe, expect, it } from 'vitest';
import {
  computeTimeline,
  evaluateFinal,
  hasPractice,
  kpiViews,
  parseScenario,
  percentShares,
  roundHalfAway,
  type Counts,
  type RoundVotes,
} from '../src/index.js';
import { legacyRaw } from './legacy.js';

// Mechanik-Tests auf festen Testdaten (test/legacy.ts) mit practiceRound: false. Index 0 ist die (abgeschaltete) Proberunde.
// Tests zum Inhalt von content/scenario.json und zu den Spielen stehen in mission.test.ts.
const rawScenario = legacyRaw;
const scenario = parseScenario(rawScenario());
const withPracticeRaw = () => {
  const r = rawScenario();
  r.practiceRound = true;
  return r;
};
const practiceScenario = parseScenario(withPracticeRaw());

/** Stimmen A/B/C als Counts. */
const v = (A: number, B: number, C: number): Counts => ({ A, B, C });
/** Alle Stimmen auf einer Option (12 Personen). */
const all = (key: 'A' | 'B' | 'C'): Counts => ({ A: 0, B: 0, C: 0, [key]: 12 });
/** Stimmen für die fünf gewerteten Runden, Proberunde offen. */
const scored = (...rounds: RoundVotes[]): RoundVotes[] => [null, ...rounds];

describe('roundHalfAway', () => {
  it('rundet kaufmännisch, 0,5 weg von null', () => {
    expect([2.5, -2.5, 0.5, -0.5, 7.5, -7.5].map(roundHalfAway)).toEqual([3, -3, 1, -1, 8, -8]);
    expect([2.49, -2.49, 9.583, -0.4].map(roundHalfAway)).toEqual([2, -2, 10, 0]);
    expect(Object.is(roundHalfAway(-0.4), 0)).toBe(true); // keine −0
    expect(roundHalfAway(2.4999999999)).toBe(3); // Rechenrest zählt als 2,5
  });
});

describe('percentShares', () => {
  it('rundet nach dem größten Rest, die Summe ist immer 100', () => {
    expect(percentShares([7, 3, 2])).toEqual([58, 25, 17]);
    expect(percentShares([1, 1, 1])).toEqual([34, 33, 33]);
    expect(percentShares([2, 2, 1, 1])).toEqual([33, 33, 17, 17]);
    expect(percentShares([5, 5, 2])).toEqual([42, 42, 16]);
    expect(percentShares([12, 0, 0])).toEqual([100, 0, 0]);
    for (const c of [[4, 4, 4], [3, 7, 2, 1], [11, 6, 5], [1, 2, 3, 4], [13, 6, 4]]) {
      expect(percentShares(c).reduce((a, b) => a + b, 0)).toBe(100);
    }
  });

  it('gibt bei gleichem Rest den Punkt der größeren Zahl', () => {
    expect(percentShares([1, 6])).toEqual([14, 86]);
    expect(percentShares([1, 7])).toEqual([12, 88]);
    // 2/8/2: alle Reste gleich (16,67 / 66,67 / 16,67), ohne Kommazahl-Rauschen geht der erste Punkt an B
    expect(percentShares([2, 8, 2])).toEqual([17, 67, 16]);
    expect(percentShares([1, 4, 1])).toEqual([17, 67, 16]);
  });

  it('liefert ohne Stimmen lauter 0', () => {
    expect(percentShares([0, 0, 0])).toEqual([0, 0, 0]);
    expect(percentShares([])).toEqual([]);
  });
});

describe('computeTimeline: anteilige Wertung', () => {
  it('alle Stimmen auf einer Option: volle Punkte, B·C·B·B·B mit Begrenzung auf 100', () => {
    const t = computeTimeline(scenario, scored(all('B'), all('C'), all('B'), all('B'), all('B')));
    expect(t.values).toEqual({ U: 75, P: 65, Z: 100 });
    expect(t.rounds[1]!.effects).toEqual({ U: 5, P: 0, Z: 10 });
    // Runde 5: Z wäre 105, effects bleibt unbegrenzt, after wird auf 100 begrenzt
    expect(t.rounds[5]!.before).toEqual({ U: 65, P: 60, Z: 90 });
    expect(t.rounds[5]!.reveal).toMatchObject({ effects: { U: 10, P: 5, Z: 15 }, after: { U: 75, P: 65, Z: 100 } });
    expect(t.rounds[1]!.reveal!.shares).toEqual([
      { key: 'A', label: 'Lösung in 2 Wochen versprechen', percent: 0 },
      { key: 'B', label: 'Ehrlicher Pilot', percent: 100 },
      { key: 'C', label: 'Große Transformation verkaufen', percent: 0 },
    ]);
    expect(t.history.map((h) => h.label)).toEqual(['Start', 'Runde 1', 'Runde 2', 'Runde 3', 'Runde 4', 'Runde 5']);
  });

  it('6 zu 6 geteilt: Hälfte der Punkte, 0,5 wird weg von null gerundet', () => {
    // Runde 1: A U10 P5 Z5, C U15 Z−10. U (60+90)/12 = 12,5; P 30/12 = 2,5; Z (30−60)/12 = −2,5
    const t = computeTimeline(scenario, scored(v(6, 0, 6)));
    expect(t.rounds[1]!.effects).toEqual({ U: 13, P: 3, Z: -3 });
    expect(t.rounds[1]!.after).toEqual({ U: 63, P: 53, Z: 47 });
    expect(t.rounds[1]!.shares.map((s) => s.percent)).toEqual([50, 0, 50]);
  });

  it('1/1/1 zu dritt', () => {
    // U (10+5+15)/3 = 10; P 5/3 = 1,67; Z (5+10−10)/3 = 1,67
    const t = computeTimeline(scenario, scored(v(1, 1, 1)));
    expect(t.rounds[1]!.effects).toEqual({ U: 10, P: 2, Z: 2 });
    expect(t.rounds[1]!.after).toEqual({ U: 60, P: 52, Z: 52 });
    expect(t.rounds[1]!.shares.map((s) => s.percent)).toEqual([34, 33, 33]);
  });

  it('7/3/2 in Runde 1 (Handbeispiel)', () => {
    // U (70+15+30)/12 = 9,58; P 35/12 = 2,92; Z (35+30−20)/12 = 3,75
    const t = computeTimeline(scenario, scored(v(7, 3, 2)));
    expect(t.rounds[1]!.effects).toEqual({ U: 10, P: 3, Z: 4 });
    expect(t.values).toEqual({ U: 60, P: 53, Z: 54 });
  });

  it('keine Stimme: Wirkung 0, die Runde gilt trotzdem als gezeigt', () => {
    const t = computeTimeline(scenario, scored(v(0, 0, 0)));
    const r = t.rounds[1]!;
    expect(r.counted).toBe(true);
    expect(r.effects).toEqual({ U: 0, P: 0, Z: 0 });
    expect(r.after).toEqual(r.before);
    expect(r.reveal?.shares.map((s) => s.percent)).toEqual([0, 0, 0]);
    expect(t.history.map((h) => h.label)).toEqual(['Start', 'Runde 1']);
  });

  it('begrenzt bei 0 und 100, effects bleibt unbegrenzt', () => {
    const raw = rawScenario();
    raw.kpis[0].start = 95; // U
    raw.kpis[2].start = 5; // Z
    const s = parseScenario(raw);
    const t = computeTimeline(s, scored(all('C'))); // C: U +15, Z −10
    expect(t.rounds[1]!.reveal).toMatchObject({ effects: { U: 15, P: 0, Z: -10 }, before: { U: 95, P: 50, Z: 5 }, after: { U: 100, P: 50, Z: 0 } });
  });

  it('Spätfolge wirkt mit dem Anteil der auslösenden Option, gerundet wird erst die Summe', () => {
    // Runde 1: 7/12 für A, Spätfolge Z −10 in Runde 3 → −5,83 (Anzeige −6, 58 %)
    // Runde 3: B 4, C 3 → U −15/7 = −2,14; Z (40−30)/7 = 1,43; mit Spätfolge Z −4,40 → −4
    // (einzeln gerundet wäre es 1 − 6 = −5)
    const t = computeTimeline(scenario, scored(v(7, 3, 2), all('B'), v(0, 4, 3)));
    const r3 = t.rounds[3]!;
    expect(r3.delayed).toEqual([
      { fromRoundTitle: 'Angebot', fromOption: 'A', fromLabel: 'Lösung in 2 Wochen versprechen', text: 'Zeitdruck: Der KI-Fehler trifft härter', effects: { Z: -6 }, percent: 58 },
    ]);
    expect(r3.effects).toEqual({ U: -2, P: 0, Z: -4 });
    expect(r3.before).toEqual({ U: 55, P: 53, Z: 54 });
    expect(r3.after).toEqual({ U: 53, P: 53, Z: 50 });
    expect(r3.reveal?.delayed).toBe(r3.delayed);
  });

  it('Spätfolgen aus zwei Runden in Runde 4, auch ohne eigene Stimmen', () => {
    // 2A 6/12: P −10, Z −7,5; 3A 2/12: P −1,67 → P −11,67 → −12, Z −7,5 → −8
    const t = computeTimeline(scenario, scored(all('B'), v(6, 0, 6), v(2, 8, 2), v(0, 0, 0)));
    const r4 = t.rounds[4]!;
    expect(r4.delayed.map((d) => [d.fromRoundTitle, d.fromOption, d.percent, d.effects])).toEqual([
      ['Daten', 'A', 50, { P: -10, Z: -8 }],
      ['KI-Fehler', 'A', 17, { P: -2 }],
    ]);
    expect(r4.effects).toEqual({ U: 0, P: -12, Z: -8 });
  });

  it('Spätfolgen mit Anteil 0 erscheinen nicht', () => {
    const t = computeTimeline(scenario, scored(v(0, 6, 6), all('A'), all('B')));
    expect(t.rounds[3]!.delayed).toEqual([]);
  });

  it('übersprungene Runde ändert nichts, Spätfolgen auf sie verfallen', () => {
    const t = computeTimeline(scenario, scored(all('A'), all('B'), null, all('B'), all('B')));
    const r3 = t.rounds[3]!;
    expect([r3.counted, r3.reveal, r3.shares]).toEqual([false, null, []]);
    expect(r3.after).toEqual(r3.before);
    expect(t.values).toEqual({ U: 65, P: 70, Z: 80 });
    expect(t.rounds.flatMap((r) => r.delayed)).toEqual([]);
    expect(t.history.map((h) => h.label)).toEqual(['Start', 'Runde 1', 'Runde 2', 'Runde 4', 'Runde 5']);
  });

  it('wirft bei Stimmen für eine Option, die es in der Runde nicht gibt', () => {
    expect(() => computeTimeline(scenario, scored({ D: 1 }))).toThrow('hat keine Option D');
  });
});

describe('Proberunde', () => {
  it('practiceRound: false: Stimmen der Proberunde zählen nicht, kein Probe-Punkt', () => {
    expect(scenario.practiceRound).toBe(false);
    expect(hasPractice(scenario)).toBe(false);
    const t = computeTimeline(scenario, [all('A'), all('B')]);
    expect(t.rounds[0]!.counted).toBe(false);
    expect(t.history.map((h) => h.label)).toEqual(['Start', 'Runde 1']);
  });

  it('practiceRound: true: Probe-Stand anteilig, Runde 1 beginnt wieder bei den Startwerten', () => {
    expect(hasPractice(practiceScenario)).toBe(true);
    // Probe: A Z+5, B U+5, C P+5, Stimmen 7/3/2 → Z 2,92; U 1,25; P 0,83
    const t = computeTimeline(practiceScenario, [v(7, 3, 2)]);
    expect(t.rounds[0]!.after).toEqual({ U: 51, P: 51, Z: 53 });
    expect(t.values).toEqual({ U: 50, P: 50, Z: 50 });
    expect(t.rounds[1]!.before).toEqual({ U: 50, P: 50, Z: 50 });
    expect(t.history).toEqual([
      { label: 'Start', practice: false, values: { U: 50, P: 50, Z: 50 } },
      { label: 'Probe', practice: true, values: { U: 51, P: 51, Z: 53 } },
    ]);
    const withP = computeTimeline(practiceScenario, [all('C'), all('B'), all('C')]);
    const without = computeTimeline(scenario, scored(all('B'), all('C')));
    expect(withP.values).toEqual(without.values);
  });
});

describe('kpiViews', () => {
  it('liefert Wert und Veränderung zum Start', () => {
    expect(kpiViews(scenario, { U: 75, P: 45, Z: 100 })).toEqual([
      { key: 'U', label: 'Umsatz', start: 50, value: 75, delta: 25 },
      { key: 'P', label: 'Publicity', start: 50, value: 45, delta: -5 },
      { key: 'Z', label: 'Kundenzufriedenheit', start: 50, value: 100, delta: 50 },
    ]);
  });
});

describe('evaluateFinal', () => {
  const good = 'Nordlicht-Chatbot: Mittelständler zeigt, wie KI-Service geht';
  const bad = 'Kundendaten im Chatbot: Datenschutzpanne bei Nordlicht';
  const neutral = 'Nordlicht testet KI im Kundenservice';

  it('einstimmig B·C·B·B·B: gutes Ende, eine Zeile pro gewerteter Runde mit Anteilen', () => {
    const f = evaluateFinal(practiceScenario, [all('A'), all('B'), all('C'), all('B'), all('B'), all('B')]);
    expect(f.average).toBe(80);
    expect(f.ending?.title).toBe(good);
    expect(f.rounds.map((r) => r.number)).toEqual([1, 2, 3, 4, 5]);
    expect(f.rounds[1]).toEqual({
      number: 2,
      skipped: false,
      shares: [
        { key: 'A', label: 'Trotzdem nutzen, geht schneller', percent: 0 },
        { key: 'B', label: 'Erst anonymisieren (+1 Woche)', percent: 0 },
        { key: 'C', label: 'Datenprozess mit Mandant aufbauen', percent: 100 },
      ],
    });
    expect(f).not.toHaveProperty('path');
    expect(f).not.toHaveProperty('decisions');
  });

  it('notChose: weniger als die Hälfte für 2A erfüllt, genau die Hälfte nicht', () => {
    // 5 von 12 für 2A: Endwerte 73/57/97, Durchschnitt 75,7 → gutes Ende
    const less = evaluateFinal(scenario, scored(all('B'), v(5, 0, 7), all('B'), all('B'), all('B')));
    expect(less.values).toEqual({ U: 73, P: 57, Z: 97 });
    expect(less.ending?.title).toBe(good);
    // 6 von 12 für 2A: Durchschnitt 74,7, aber 2A hatte die Hälfte → neutrales Ende
    const half = evaluateFinal(scenario, scored(all('B'), v(6, 0, 6), all('B'), all('B'), all('B')));
    expect(half.values).toEqual({ U: 73, P: 55, Z: 96 });
    expect(half.ending?.title).toBe(neutral);
  });

  it('notChose ist bei übersprungener Runde und ohne Stimmen erfüllt', () => {
    expect(evaluateFinal(scenario, scored(all('B'), null, all('B'), all('B'), all('B'))).ending?.title).toBe(good);
    expect(evaluateFinal(scenario, scored(all('B'), v(0, 0, 0), all('B'), all('B'), all('B'))).ending?.title).toBe(good);
  });

  it('chose: erfüllt ab der Hälfte der Stimmen', () => {
    const raw = rawScenario();
    raw.final.endings.unshift({ when: { chose: [{ round: 1, option: 'A' }] }, title: 'Tempo', text: 'Schnell.' });
    const s = parseScenario(raw);
    expect(evaluateFinal(s, scored(v(6, 6, 0))).ending?.title).toBe('Tempo');
    expect(evaluateFinal(s, scored(v(5, 7, 0))).ending?.title).not.toBe('Tempo');
    expect(evaluateFinal(s, scored(null)).ending?.title).not.toBe('Tempo');
    expect(evaluateFinal(s, scored(v(0, 0, 0))).ending?.title).not.toBe('Tempo');
  });

  it('einstimmig A·A·A·A·A: schlechtes Ende', () => {
    const f = evaluateFinal(scenario, scored(all('A'), all('A'), all('A'), all('A'), all('A')));
    expect(f.values).toEqual({ U: 80, P: 35, Z: 15 });
    expect(f.average).toBe(43.3);
    expect(f.ending?.title).toBe(bad);
  });

  it('übersprungene Runde: skipped true und keine Anteile; ohne Stimmen: Anteile 0', () => {
    const f = evaluateFinal(scenario, scored(all('B'), v(0, 0, 0), null, all('B'), all('B')));
    expect(f.rounds[1]).toEqual({ number: 2, skipped: false, shares: expect.arrayContaining([expect.objectContaining({ percent: 0 })]) });
    expect(f.rounds[1]!.shares.map((s) => s.percent)).toEqual([0, 0, 0]);
    expect(f.rounds[2]).toEqual({ number: 3, skipped: true, shares: [] });
  });
});
