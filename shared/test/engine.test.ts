import { describe, expect, it } from 'vitest';
import { computeTimeline, evaluateFinal, kpiViews, parseScenario, percentShares, tally, type OptionKey } from '../src/index.js';
import { rawScenario } from './load.js';

const scenario = parseScenario(rawScenario());

// Entscheidungen für die fünf gewerteten Runden, Proberunde offen.
const scored = (...keys: (OptionKey | null)[]): (OptionKey | null)[] => [null, ...keys];

describe('tally', () => {
  const all: OptionKey[] = ['A', 'B', 'C'];

  it('findet einen eindeutigen Sieger', () => {
    expect(tally({ A: 3, B: 5, C: 1 }, all)).toEqual({ winner: 'B', tie: null });
  });

  it('meldet Gleichstand zu zweit', () => {
    expect(tally({ A: 4, B: 2, C: 4 }, all)).toEqual({ winner: null, tie: ['A', 'C'] });
  });

  it('meldet Gleichstand zu dritt', () => {
    expect(tally({ A: 2, B: 2, C: 2 }, all)).toEqual({ winner: null, tie: ['A', 'B', 'C'] });
  });

  it('liefert ohne Stimmen weder Sieger noch Gleichstand', () => {
    expect(tally({}, all)).toEqual({ winner: null, tie: null });
    expect(tally({ A: 0, B: 0 }, all)).toEqual({ winner: null, tie: null });
  });

  it('zählt bei eingeschränktem allowed nur die erlaubten Optionen', () => {
    expect(tally({ A: 9, B: 3, C: 2 }, ['B', 'C'])).toEqual({ winner: 'B', tie: null });
    expect(tally({ A: 9, B: 3, C: 3 }, ['B', 'C'])).toEqual({ winner: null, tie: ['B', 'C'] });
    expect(tally({ A: 9 }, ['B', 'C'])).toEqual({ winner: null, tie: null });
  });
});

describe('percentShares', () => {
  it('rundet nach dem größten Rest, die Summe ist immer 100', () => {
    expect(percentShares([7, 3, 2])).toEqual([58, 25, 17]); // 58,3 / 25 / 16,7
    expect(percentShares([1, 1, 1])).toEqual([34, 33, 33]);
    expect(percentShares([2, 2, 1, 1])).toEqual([33, 33, 17, 17]); // 33,3 / 33,3 / 16,7 / 16,7
    expect(percentShares([5, 5, 2])).toEqual([42, 42, 16]);
    expect(percentShares([12, 0, 0])).toEqual([100, 0, 0]);
    for (const c of [[4, 4, 4], [3, 7, 2, 1], [11, 6, 5], [1, 2, 3, 4], [13, 6, 4]]) {
      expect(percentShares(c).reduce((a, b) => a + b, 0)).toBe(100);
    }
  });

  it('gibt bei gleichem Rest den Punkt der größeren Zahl', () => {
    // 1/7 = 14,29 und 6/7 = 85,71: Reste 0,29 und 0,71, also ohne Gleichstand 14 / 86
    expect(percentShares([1, 6])).toEqual([14, 86]);
    // 1/8 und 7/8: 12,5 und 87,5, gleicher Rest, der Punkt geht an die größere Zahl
    expect(percentShares([1, 7])).toEqual([12, 88]);
  });

  it('liefert ohne Stimmen lauter 0', () => {
    expect(percentShares([0, 0, 0])).toEqual([0, 0, 0]);
    expect(percentShares([])).toEqual([]);
  });
});

describe('computeTimeline', () => {
  it('rechnet B·C·B·B·B mit Begrenzung auf 100', () => {
    const t = computeTimeline(scenario, scored('B', 'C', 'B', 'B', 'B'));
    expect(t.values).toEqual({ U: 75, P: 65, Z: 100 });
    // Runde 5: Z wäre 105, wird auf 100 begrenzt
    expect(t.rounds[5]!.before).toEqual({ U: 65, P: 60, Z: 90 });
    expect(t.rounds.every((r) => r.delayed.length === 0)).toBe(true);
    expect(t.history.map((h) => h.label)).toEqual(['Start', 'Runde 1', 'Runde 2', 'Runde 3', 'Runde 4', 'Runde 5']);
    expect(t.history[0]!.values).toEqual({ U: 50, P: 50, Z: 50 });
  });

  it('löst verzögerte Effekte für A·A·B·B·B in Runde 3 und 4 aus', () => {
    const t = computeTimeline(scenario, scored('A', 'A', 'B', 'B', 'B'));
    expect(t.values).toEqual({ U: 75, P: 50, Z: 70 });

    const r3 = t.rounds[3]!;
    expect(r3.delayed).toEqual([
      { fromRoundTitle: 'Angebot', fromOption: 'A', fromLabel: 'Lösung in 2 Wochen versprechen', text: 'Zeitdruck: Der KI-Fehler trifft härter', effects: { Z: -10 } },
    ]);
    expect(r3.before).toEqual({ U: 65, P: 55, Z: 60 });
    expect(r3.after).toEqual({ U: 65, P: 55, Z: 60 }); // Z +10 aus 3B, Z −10 verzögert

    const r4 = t.rounds[4]!;
    expect(r4.delayed.map((d) => d.fromRoundTitle)).toEqual(['Daten']);
    expect(r4.delayed[0]!.effects).toEqual({ P: -20, Z: -15 });
    expect(r4.after).toEqual({ U: 65, P: 45, Z: 55 });
    expect(r4.reveal).toMatchObject({ option: 'B', label: 'Mandant im Rampenlicht', effects: { P: 10, Z: 10 } });

    expect(t.rounds[1]!.delayed).toEqual([]);
    expect(t.rounds[2]!.delayed).toEqual([]);
    expect(t.rounds[5]!.delayed).toEqual([]);
  });

  it('lässt verzögerte Effekte auf eine übersprungene Runde verfallen', () => {
    const t = computeTimeline(scenario, scored('A', 'B', null, 'B', 'B'));
    const r3 = t.rounds[3]!;
    expect(r3.decision).toBeNull();
    expect(r3.reveal).toBeNull();
    expect(r3.after).toEqual(r3.before);
    // 1A: U 60 P 55 Z 55; 2B: U 55; 3 übersprungen; 4B: P 65 Z 65; 5B: U 65 P 70 Z 80
    expect(t.values).toEqual({ U: 65, P: 70, Z: 80 });
    expect(t.rounds.flatMap((r) => r.delayed)).toEqual([]);
    expect(t.history.map((h) => h.label)).toEqual(['Start', 'Runde 1', 'Runde 2', 'Runde 4', 'Runde 5']);
  });

  it('rechnet die Proberunde, ohne dass sie weiterzählt', () => {
    const onlyPractice = computeTimeline(scenario, ['A']);
    expect(onlyPractice.rounds[0]!.after).toEqual({ U: 50, P: 50, Z: 55 });
    expect(onlyPractice.values).toEqual({ U: 50, P: 50, Z: 50 });
    expect(onlyPractice.rounds[1]!.before).toEqual({ U: 50, P: 50, Z: 50 });
    expect(onlyPractice.history).toEqual([
      { label: 'Start', practice: false, values: { U: 50, P: 50, Z: 50 } },
      { label: 'Probe', practice: true, values: { U: 50, P: 50, Z: 55 } },
    ]);

    const withPractice = computeTimeline(scenario, ['C', 'B', 'C', 'B', 'B', 'B']);
    const without = computeTimeline(scenario, scored('B', 'C', 'B', 'B', 'B'));
    expect(withPractice.values).toEqual(without.values);
    expect(withPractice.rounds[1]!.before).toEqual({ U: 50, P: 50, Z: 50 });
    expect(withPractice.history.filter((h) => !h.practice)).toEqual(without.history);
  });

  it('wirft bei einer Option, die es in der Runde nicht gibt', () => {
    expect(() => computeTimeline(scenario, scored('D'))).toThrow('hat keine Option D');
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

  it('wählt für B·C·B·B·B das gute Ende und listet die Entscheidungen ohne Proberunde', () => {
    const f = evaluateFinal(scenario, ['A', 'B', 'C', 'B', 'B', 'B']);
    expect(f.average).toBe(80);
    expect(f.ending.title).toBe(good);
    expect(f.path).toEqual(['B', 'C', 'B', 'B', 'B']);
    expect(f.decisions).toEqual([
      { number: 1, option: 'B', label: 'Ehrlicher Pilot' },
      { number: 2, option: 'C', label: 'Datenprozess mit Mandant aufbauen' },
      { number: 3, option: 'B', label: 'Mandanten sofort informieren' },
      { number: 4, option: 'B', label: 'Mandant im Rampenlicht' },
      { number: 5, option: 'B', label: 'Mitarbeitende schulen' },
    ]);
    expect(f).not.toHaveProperty('bestPath');
    expect(f).not.toHaveProperty('bestValues');
  });

  it('wählt für A·A·B·B·B trotz Durchschnitt 65 nicht das gute Ende (notChose 2A)', () => {
    const f = evaluateFinal(scenario, scored('A', 'A', 'B', 'B', 'B'));
    expect(f.average).toBe(65);
    expect(f.ending.title).toBe(neutral);
  });

  it('wählt für A·A·A·A·A das schlechte Ende', () => {
    const f = evaluateFinal(scenario, scored('A', 'A', 'A', 'A', 'A'));
    // 1A 60/55/55, 2A 65/55/60, 3A Z −10 → 65/55/50, 4A P +10 −20 −10, Z −10 −15 → 65/35/25, 5A → 80/35/15
    expect(f.values).toEqual({ U: 80, P: 35, Z: 15 });
    expect(f.average).toBe(43.3);
    expect(f.ending.title).toBe(bad);
  });

  it('führt übersprungene Runden im Pfad und in den Entscheidungen als null', () => {
    const f = evaluateFinal(scenario, scored('B', 'C', null, 'B', 'B'));
    expect(f.path).toEqual(['B', 'C', null, 'B', 'B']);
    expect(f.decisions[2]).toEqual({ number: 3, option: null, label: null });
    expect(f.decisions.map((d) => d.number)).toEqual([1, 2, 3, 4, 5]);
  });
});
