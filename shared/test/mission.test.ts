import { describe, expect, it } from 'vitest';
import {
  acceptPhishProgress,
  acceptTaps,
  applyEffects,
  checkPhishRun,
  computeTimeline,
  evaluateFinal,
  fillPlaceholders,
  formatNumberDe,
  gameCount,
  gameNumber,
  gameTextsWithTarget,
  headlineFor,
  hintFor,
  isGameRound,
  maxMessagesAt,
  nextHint,
  nextLabel,
  parseScenario,
  phishingResult,
  pickGroup,
  planeWelle,
  rankPhishing,
  roundNumber,
  roundPhases,
  scoredRoundCount,
  shieldHolds,
  shieldTotals,
  stepViews,
  tapResult,
  tapTarget,
  type Counts,
  type GameResultView,
  type PhishEntry,
  type PhishingConfig,
  type RoundGame,
  type RoundVotes,
  type ScenarioGameRound,
  type TapConfig,
  WELLE_DEHNUNG_MAX,
  welleBahn,
  welleDehnung,
  welleEndeMs,
  welleMaxMs,
  welleMinAbstand,
  welleWeg,
} from '../src/index.js';
import { rawScenario } from './load.js';

// Tests zu content/scenario.json ("Mission Nordlicht") und zu den Spielen (Spezifikation, Abschnitt 11).
// Ablauf nach dem Laden (R5 ist abgeschaltet):
// Index 0 Proberunde, 1 R1, 2 R2, 3 Spiel 1, 4 R3, 5 Spiel 2, 6 R4, 7 R6 (angezeigt als "Runde 5").
const s = parseScenario(rawScenario());
const tapRound = s.rounds[3] as ScenarioGameRound;
const phishRound = s.rounds[5] as ScenarioGameRound;
const tap = tapRound.game as TapConfig;
const phish = phishRound.game as PhishingConfig;

const all = (key: 'A' | 'B' | 'C'): Counts => ({ A: 0, B: 0, C: 0, [key]: 12 });
const res = (success: boolean): GameResultView => ({
  success, participants: 12, value: 0, target: 0, redTotal: null, missed: null,
  top: [{ rank: 1, number: 3, name: 'Ada', value: 99 }], message: '', effects: {},
});
/** Stimmen für R1, R2, R3, R4, R6 und Erfolg der beiden Spiele; Proberunde offen. */
function play(r1: RoundVotes, r2: RoundVotes, g1: boolean | null, r3: RoundVotes, g2: boolean | null, r4: RoundVotes, r6: RoundVotes) {
  const votes: RoundVotes[] = [null, r1, r2, null, r3, null, r4, r6];
  const games: RoundGame[] = [];
  games[3] = g1 === null ? null : res(g1);
  games[5] = g2 === null ? null : res(g2);
  return { votes, games };
}

describe('Ablauf der Mission', () => {
  it('Nummern: Spiele zählen nicht in "Runde x von n"', () => {
    expect(scoredRoundCount(s)).toBe(5);
    expect(gameCount(s)).toBe(2);
    expect(s.rounds.map((_, i) => roundNumber(s, i))).toEqual([null, 1, 2, null, 3, null, 4, 5]);
    expect(s.rounds.map((_, i) => gameNumber(s, i))).toEqual([null, null, null, 1, null, 2, null, null]);
  });

  it('Schritte für die Moderation', () => {
    expect(stepViews(s).map((x) => `${x.kind}:${x.label}`)).toEqual([
      'practice:Probe', 'vote:Runde 1', 'vote:Runde 2', 'game:Spiel 1', 'vote:Runde 3', 'game:Spiel 2', 'vote:Runde 4', 'vote:Runde 5',
    ]);
    const off = rawScenario();
    off.practiceRound = false;
    expect(stepViews(parseScenario(off)).map((x) => x.label)[0]).toBe('Runde 1');
  });

  it('Phasen je Runde: media, intro und resolution nur mit Inhalt', () => {
    expect(roundPhases(s, 0)).toEqual(['media', 'voting', 'revealed']);
    expect(roundPhases(s, 1)).toEqual(['media', 'intro', 'voting', 'revealed', 'resolution']);
    expect(roundPhases(s, 2, { reaction: true })).toEqual(['media', 'intro', 'voting', 'revealed', 'reaction', 'resolution']);
    expect(roundPhases(s, 3)).toEqual(['game_intro', 'game_live', 'game_result']);
    expect(roundPhases(s, 99)).toEqual([]);
  });

  it('Beschriftung des Weiter-Knopfs nach Ziel', () => {
    const label = (index: number, phase: any) => nextLabel(s, { index, phase });
    expect([label(0, 'media'), label(1, 'media'), label(4, 'media'), label(6, 'media')]).toEqual([
      'Nachricht zeigen', 'Video zeigen', 'Zeitung zeigen', 'Anruf zeigen',
    ]);
    expect([label(1, 'intro'), label(1, 'voting'), label(1, 'revealed'), label(1, 'resolution')]).toEqual([
      'Szenario zeigen', 'Frage zeigen', 'Abstimmung schließen', 'Auflösung zeigen',
    ]);
    expect([label(3, 'game_intro'), label(5, 'game_intro'), label(3, 'game_live'), label(3, 'game_result')]).toEqual([
      'Spiel 1 ankündigen', 'Spiel 2 ankündigen', 'Spiel starten', 'Spiel beenden',
    ]);
    expect(nextLabel(s, null)).toBe('Bilanz zeigen');
    expect(nextHint({ phase: 'voting' })).toBe('öffnet zugleich die Abstimmung');
    expect(nextHint({ phase: 'intro' })).toBeNull();
    expect(nextHint(null)).toBeNull();
  });
});

describe('Wertung mit Spielen', () => {
  it('einstimmig B, beide Spiele gewonnen: Punkte aus der Tabelle, Spiele als eigene Punkte im Verlauf', () => {
    const { votes, games } = play(all('B'), all('B'), true, all('B'), true, all('B'), all('B'));
    const t = computeTimeline(s, votes, games);
    expect(t.values).toEqual({ U: 70, P: 80, Z: 90 });
    expect(t.history.map((h) => h.label)).toEqual(['Start', 'Runde 1', 'Runde 2', 'Spiel 1', 'Runde 3', 'Spiel 2', 'Runde 4', 'Runde 5']);
    expect(t.rounds[3]).toMatchObject({ kind: 'game', gameNumber: 1, counted: true, success: true, effects: { U: 0, P: 0, Z: 5 }, before: { U: 60, P: 55, Z: 65 }, after: { U: 60, P: 55, Z: 70 }, reveal: null });
    expect(t.rounds[5]!.effects).toEqual({ U: 0, P: 5, Z: 5 });
  });

  it('verlorene Spiele: Belege-Marathon U −5, Phishing-Welle P −5 und Z −5', () => {
    const { votes, games } = play(all('B'), all('B'), false, all('B'), false, null, null);
    const t = computeTimeline(s, votes, games);
    expect(t.rounds[3]!.effects).toEqual({ U: -5, P: 0, Z: 0 });
    expect(t.rounds[5]!.effects).toEqual({ U: 0, P: -5, Z: -5 });
    expect(t.values).toEqual({ U: 60, P: 55, Z: 65 }); // 55·50·60 → 60·55·65 → Spiel 1 55·55·65 → 60·60·70 → Spiel 2 60·55·65
  });

  it('Spiel ohne Ergebnis (offen oder übersprungen) ändert nichts und hat keinen Punkt', () => {
    const { votes, games } = play(all('B'), all('B'), null, all('B'), null, null, null);
    const t = computeTimeline(s, votes, games);
    expect(t.rounds[3]).toMatchObject({ counted: false, success: null, effects: {} });
    expect(t.history.map((h) => h.label)).toEqual(['Start', 'Runde 1', 'Runde 2', 'Runde 3']);
  });

  it('Proberunde zählt nicht, Runde 1 beginnt bei den Startwerten', () => {
    const t = computeTimeline(s, [all('A'), all('A')]);
    expect(t.rounds[0]!.after).toEqual({ U: 50, P: 50, Z: 55 });
    expect(t.rounds[1]!.before).toEqual({ U: 50, P: 50, Z: 50 });
    expect(t.history.map((h) => [h.label, h.practice])).toEqual([['Start', false], ['Probe', true], ['Runde 1', false]]);
  });

  it('jede einstimmige Kombination bleibt zwischen 5 und 100 (Konzept: Punktwerte)', () => {
    const keys = ['A', 'B', 'C'] as const;
    let min = 100;
    let max = 0;
    for (let n = 0; n < 3 ** 5; n++) {
      const pick = [0, 1, 2, 3, 4].map((d) => all(keys[Math.floor(n / 3 ** d) % 3]!));
      for (const g1 of [true, false]) {
        for (const g2 of [true, false]) {
          const { votes, games } = play(pick[0]!, pick[1]!, g1, pick[2]!, g2, pick[3]!, pick[4]!);
          for (const h of computeTimeline(s, votes, games).history) {
            for (const v of Object.values(h.values)) {
              min = Math.min(min, v);
              max = Math.max(max, v);
            }
          }
        }
      }
    }
    expect(min).toBeGreaterThanOrEqual(5);
    expect(max).toBeLessThanOrEqual(100);
  });

  it('applyEffects begrenzt auf 0 bis 100', () => {
    expect(applyEffects({ U: 98, P: 3, Z: 50 }, { U: 5, P: -5 })).toEqual({ U: 100, P: 0, Z: 50 });
  });
});

describe('Bilanz', () => {
  it('Schlagzeile nach stärkster Kennzahl, Spiele mit Sieger:in, Abschluss-Video, kein Ende', () => {
    const { votes, games } = play(all('B'), all('B'), true, all('B'), null, all('B'), all('B'));
    const f = evaluateFinal(s, votes, games);
    expect(f.values).toEqual({ U: 70, P: 75, Z: 85 });
    expect(f.headline).toEqual({ source: 'Wirtschaftsecho', kpi: 'Z', title: 'Kundinnen und Kunden lieben Nordlicht – Service mit KI und Herz' });
    expect(f.ending).toBeNull();
    expect(f.rounds.map((r) => r.number)).toEqual([1, 2, 3, 4, 5]);
    expect(f.games.map((g) => [g.number, g.title, g.kind, g.skipped, g.winner?.name ?? null])).toEqual([
      [1, 'Belege-Marathon', 'tap', false, 'Ada'],
      [2, 'Phishing-Welle', 'phishing', true, null],
    ]);
    expect(f.media?.kind).toBe('video');
  });

  it('Gleichstand: Reihenfolge U, P, Z', () => {
    expect(headlineFor(s, { U: 60, P: 60, Z: 60 })?.kpi).toBe('U');
    expect(headlineFor(s, { U: 60, P: 70, Z: 70 })?.kpi).toBe('P');
    expect(headlineFor(s, { U: 60, P: 70, Z: 71 })?.title).toContain('Kundinnen und Kunden');
  });
});

describe('Rollenhinweise', () => {
  it('pickGroup nimmt eine der kleinsten Gruppen, bei Gleichstand zufällig', () => {
    expect(pickGroup([0, 0, 0], () => 0)).toBe(0);
    expect(pickGroup([0, 0, 0], () => 0.999)).toBe(2);
    expect(pickGroup([1, 0, 0], () => 0)).toBe(1);
    expect(pickGroup([1, 1, 0], () => 0.5)).toBe(2);
  });

  it('verteilt 50 Personen möglichst gleich', () => {
    const counts = [0, 0, 0];
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 50; i++) counts[pickGroup(counts, random)]!++;
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    expect(counts.reduce((a, b) => a + b)).toBe(50);
  });

  it('hintFor liefert den Hinweis der Gruppe, sonst null', () => {
    expect(hintFor(s.rounds[4], 1)).toEqual({ label: 'IT', text: 'Der Bot lässt sich so einstellen, dass Rabatte nur nach menschlicher Freigabe rausgehen.' });
    expect(hintFor(s.rounds[7], 0)?.label).toBe('Transaktion');
    expect(hintFor(s.rounds[1], 0)).toBeNull();
    expect(hintFor(s.rounds[3], 0)).toBeNull();
    expect(hintFor(s.rounds[4], null)).toBeNull();
  });
});

describe('Texte', () => {
  it('Zahlen mit Tausenderpunkt und Platzhalter', () => {
    expect([0, 999, 1500, 1234567, -1500].map(formatNumberDe)).toEqual(['0', '999', '1.500', '1.234.567', '-1.500']);
    expect(fillPlaceholders('Knapp verfehlt: [Anzahl] von [Ziel] Haken.', { Anzahl: 1234, Ziel: 1500 })).toBe('Knapp verfehlt: 1.234 von 1.500 Haken.');
    expect(fillPlaceholders('Noch [Anzahl] offen', {})).toBe('Noch [Anzahl] offen');
    const t = gameTextsWithTarget(tapRound.texts, 1500);
    expect(t.intro).toContain('gemeinsam schaffen wir 1.500 Haken.');
    expect(t.failure).toBe('Knapp verfehlt: [Anzahl] von 1.500 Haken.');
  });
});

describe('Spiel 1: Belege-Marathon', () => {
  it('Ziel = Teilnehmende × 30, mindestens 30', () => {
    expect([tapTarget(tap, 12), tapTarget(tap, 50), tapTarget(tap, 1), tapTarget(tap, 0)]).toEqual([360, 1500, 30, 30]);
  });

  it('acceptTaps: höchstens 25 je Sekunde Spielzeit, Stand sinkt nie, ungültige Meldungen zählen nicht', () => {
    expect(acceptTaps(tap, 0, 100, 1000)).toBe(25);
    expect(acceptTaps(tap, 25, 30, 2000)).toBe(30);
    expect(acceptTaps(tap, 30, 10, 3000)).toBe(30);
    expect(acceptTaps(tap, 0, 9999, 25000)).toBe(500); // Spielzeit endet nach 20 s
    expect(acceptTaps(tap, 0, 5, -300)).toBe(0); // vor dem Start
    expect(acceptTaps(tap, 4, 7.5, 3000)).toBe(4);
    expect(acceptTaps(tap, 4, -1, 3000)).toBe(4);
  });

  it('Ziel erreicht: Z +5, Top 3 nach Taps, Gleichstand nach Spielernummer', () => {
    const r = tapResult(s, tapRound, 12, [
      { number: 4, name: 'Dia', taps: 0 },
      { number: 3, name: 'Cem', taps: 150 },
      { number: 2, name: 'Ben', taps: 150 },
      { number: 1, name: 'Ada', taps: 200 },
      { number: 5, name: 'Eva', taps: 1 },
    ]);
    expect(r).toMatchObject({ success: true, participants: 12, value: 501, target: 360, redTotal: null, missed: null, message: 'Geschafft: 501 Haken!', effects: { U: 0, P: 0, Z: 5 } });
    expect(r.top).toEqual([
      { rank: 1, number: 1, name: 'Ada', value: 200 },
      { rank: 2, number: 2, name: 'Ben', value: 150 },
      { rank: 3, number: 3, name: 'Cem', value: 150 },
    ]);
  });

  it('Ziel verfehlt: U −5; ohne Teilnehmende Ziel 30 und verfehlt', () => {
    const r = tapResult(s, tapRound, 50, [{ number: 1, name: 'Ada', taps: 1234 }]);
    expect(r).toMatchObject({ success: false, target: 1500, message: 'Knapp verfehlt: 1.234 von 1.500 Haken.', effects: { U: -5, P: 0, Z: 0 } });
    const empty = tapResult(s, tapRound, 0, []);
    expect(empty).toMatchObject({ success: false, value: 0, target: 30, top: [] });
  });
});

describe('Spiel 2: Phishing-Welle', () => {
  // Feste Zahlen für die Rechenregeln, unabhängig davon, wie die Datei gerade eingestellt ist
  const w: PhishingConfig = {
    ...phish, redCount: 25, greenCount: 5, gapMinMs: 350, gapMaxMs: 800, gapEndFactor: 0.8,
    redFlightMinMs: 1500, redFlightMaxMs: 2300, greenFlightMs: 2200, greenPenaltyMs: 1000, minAvgReactionMs: 200,
  };
  // Reaktion 20 000 − 1 000 = 19 000, davon 2 × mindestens 1 500 durchgekommen → abgewehrt höchstens 16 000 / 23
  const good = { totalMs: 20000, closed: 23, leaked: 2, greenTapped: 1 };

  it('Datei: 25 rote und 5 grüne Meldungen je Person, kurze Texte', () => {
    expect([phish.redCount, phish.greenCount, phish.red.length, phish.green.length]).toEqual([25, 5, 10, 2]);
    expect(Math.max(...phish.red.map((t) => t.length))).toBeLessThanOrEqual(24);
    expect(phish.maxDurationSec * 1000).toBeGreaterThanOrEqual(welleMaxMs(phish) + 1000);
  });

  it('Schild: 80 % aller roten Meldungen, redTotal = redCount × Teilnehmende', () => {
    expect(shieldTotals(w, 12)).toEqual({ redTotal: 300, needed: 240 });
    expect(shieldTotals(w, 50)).toEqual({ redTotal: 1250, needed: 1000 });
    expect(shieldTotals({ ...w, redCount: 10 }, 12)).toEqual({ redTotal: 120, needed: 96 });
    expect(shieldHolds(w, 12, 240)).toBe(true);
    expect(shieldHolds(w, 12, 239)).toBe(false);
    expect(shieldHolds(w, 0, 0)).toBe(false); // ohne Teilnehmende bricht das Schild
  });

  it('Zwischenstände: Summen, nie sinkend, nur plausibel', () => {
    // kürzester Abstand 350 × 0,8 = 280 ms
    expect(welleMinAbstand(w)).toBe(280);
    expect(maxMessagesAt(w, 2800)).toBe(10);
    expect(maxMessagesAt(w, 60000)).toBe(30);
    expect(acceptPhishProgress(w, { closed: 0, leaked: 0 }, { closed: 8, leaked: 1 }, 5000)).toEqual({ closed: 8, leaked: 1 });
    expect(acceptPhishProgress(w, { closed: 8, leaked: 1 }, { closed: 7, leaked: 1 }, 6000)).toEqual({ closed: 8, leaked: 1 });
    expect(acceptPhishProgress(w, { closed: 0, leaked: 0 }, { closed: 6, leaked: 0 }, 1000)).toEqual({ closed: 0, leaked: 0 }); // zu früh
    expect(acceptPhishProgress(w, { closed: 0, leaked: 0 }, { closed: 24, leaked: 2 }, 30000)).toEqual({ closed: 0, leaked: 0 }); // mehr als 25 rote
    expect(acceptPhishProgress(w, { closed: 1, leaked: 0 }, { closed: 1.5, leaked: 0 }, 30000)).toEqual({ closed: 1, leaked: 0 });
  });

  it('checkPhishRun: vollständig, plausibel, zu schnell, widersprüchlich', () => {
    expect(checkPhishRun(w, good)).toMatchObject({ valid: true, complete: true, plausible: true, ranked: true });
    expect(checkPhishRun(w, good).avgReactionMs).toBeCloseTo(16000 / 23);
    // 25 abgewehrt in 4 s: im Mittel 160 ms, unter 200 ms
    expect(checkPhishRun(w, { totalMs: 4000, closed: 25, leaked: 0, greenTapped: 0 })).toMatchObject({ valid: true, plausible: false, ranked: false });
    expect(checkPhishRun(w, { totalMs: 9000, closed: 18, leaked: 0, greenTapped: 0 })).toMatchObject({ valid: true, complete: false, ranked: false });
    expect(checkPhishRun(w, { totalMs: 4000, closed: 22, leaked: 3, greenTapped: 0 }).valid).toBe(false); // 3 × 1,5 s passen nicht in 4 s
    expect(checkPhishRun(w, { totalMs: 15000, closed: 25, leaked: 0, greenTapped: 6 }).valid).toBe(false); // nur 5 grüne
    expect(checkPhishRun(w, { totalMs: 93000, closed: 25, leaked: 0, greenTapped: 0 }).valid).toBe(false); // mehr als 25 × 2,3 s × 1,6 (längster Weg)
    expect(checkPhishRun(w, { totalMs: 30000, closed: 0, leaked: 25, greenTapped: 0 }).valid).toBe(false); // 25 × 1,5 s passen nicht
    expect(checkPhishRun(w, { totalMs: 45000, closed: 0, leaked: 25, greenTapped: 0 })).toMatchObject({ valid: true, ranked: true, avgReactionMs: null });
    // Ein vollständiger Lauf braucht mindestens 30 × 280 ms = 8,4 s seit dem Start
    expect(checkPhishRun(w, good, 7000).plausible).toBe(false);
    expect(checkPhishRun(w, good, 18000).plausible).toBe(true);
  });

  it('Zeitplan: fest aus dem Startwert, richtige Mengen, Abstände und Flugzeiten', () => {
    const a = planeWelle(w, 42);
    expect(planeWelle(w, 42)).toEqual(a);
    expect(planeWelle(w, 43)).not.toEqual(a);
    expect(a.filter((m) => m.art === 'rot')).toHaveLength(25);
    expect(a.filter((m) => m.art === 'gruen')).toHaveLength(5);
    expect(a.slice(0, 2).every((m) => m.art === 'rot')).toBe(true);
    for (let i = 0; i < a.length; i++) {
      const m = a[i]!;
      const davor = i === 0 ? 0 : a[i - 1]!.startMs;
      expect(m.startMs - davor).toBeGreaterThanOrEqual(welleMinAbstand(w) - 1);
      expect(m.startMs - davor).toBeLessThanOrEqual(w.gapMaxMs + 1);
      if (m.art === 'rot') {
        expect(m.flugMs).toBeGreaterThanOrEqual(w.redFlightMinMs);
        expect(m.flugMs).toBeLessThanOrEqual(w.redFlightMaxMs);
        expect(m.textNr).toBeLessThan(w.red.length);
      } else expect(m.flugMs).toBe(w.greenFlightMs);
    }
    expect(welleEndeMs(a)).toBeLessThanOrEqual(welleMaxMs(w));
    // Mittlerer Abstand rund 0,5 s, gegen Ende dichter
    const abst = a.map((m, i) => m.startMs - (i ? a[i - 1]!.startMs : 0));
    const mittel = (xs: number[]) => xs.reduce((x, y) => x + y, 0) / xs.length;
    expect(mittel(abst)).toBeGreaterThan(400);
    expect(mittel(abst)).toBeLessThan(650);
    expect(mittel(abst.slice(-10))).toBeLessThan(mittel(abst.slice(0, 10)));
  });

  it('Flugbahn: von einem Rand zum gegenüberliegenden, quer immer ganz im Feld', () => {
    const feld = { w: 358, h: 560 };
    const karte = { w: 176, h: 58 };
    for (const m of planeWelle(w, 7)) {
      const start = welleBahn(m, 0, feld, karte);
      const ende = welleBahn(m, 1, feld, karte);
      for (const t of [0, 0.25, 0.5, 0.75, 1]) {
        const p = welleBahn(m, t, feld, karte);
        if (m.von === 'oben' || m.von === 'unten') {
          expect(p.x).toBeGreaterThanOrEqual(karte.w / 2 - 0.01);
          expect(p.x).toBeLessThanOrEqual(feld.w - karte.w / 2 + 0.01);
        } else {
          expect(p.y).toBeGreaterThanOrEqual(karte.h / 2 - 0.01);
          expect(p.y).toBeLessThanOrEqual(feld.h - karte.h / 2 + 0.01);
        }
        expect(Math.abs(p.grad)).toBeLessThanOrEqual(9);
      }
      // Am Anfang ein Streifen im Bild, am Ende ganz draußen
      if (m.von === 'oben') expect([start.y + karte.h / 2, ende.y - karte.h / 2]).toEqual([18, feld.h]);
      if (m.von === 'unten') expect([feld.h - (start.y - karte.h / 2), ende.y + karte.h / 2]).toEqual([18, 0]);
      if (m.von === 'links') expect([start.x + karte.w / 2, ende.x - karte.w / 2]).toEqual([18, feld.w]);
      if (m.von === 'rechts') expect([feld.w - (start.x - karte.w / 2), ende.x + karte.w / 2]).toEqual([18, 0]);
    }
    expect(new Set(planeWelle(w, 7).map((m) => m.von))).toEqual(new Set(['oben', 'unten', 'links', 'rechts']));
  });

  it('Dehnung: alle Meldungen gleich schnell, lange Wege dauern länger, höchstens 1,6-fach', () => {
    const karte = { w: 176, h: 58 };
    const gerade = { von: 'links' as const, a: 0.5, b: 0.5, bogen: 0, dreh: 0, drehZu: 0 };
    expect(welleDehnung(gerade, { w: 358, h: 650 }, karte)).toBeCloseTo(1, 5);
    const senkrecht = { ...gerade, von: 'oben' as const };
    // 390 × 844: Feld etwa 358 × 650; senkrecht 650 + 58 − 18 = 690 px statt 358 + 176 − 18 = 516 px
    expect(welleDehnung(senkrecht, { w: 358, h: 650 }, karte)).toBeCloseTo(690 / 516, 2);
    expect(welleDehnung(senkrecht, { w: 300, h: 1400 }, karte)).toBe(WELLE_DEHNUNG_MAX);
    // gleiche Geschwindigkeit in px/s bei gleicher Feldbreite, egal wie hoch das Feld ist
    const v = (feld: { w: number; h: number }) => welleWeg(senkrecht, feld, karte) / welleDehnung(senkrecht, feld, karte);
    expect(v({ w: 358, h: 650 })).toBeCloseTo(v({ w: 358, h: 500 }), 3);
  });

  const entries = (): PhishEntry[] => [
    { number: 1, name: 'Ada', closed: 23, leaked: 2, run: good },
    { number: 2, name: 'Ben', closed: 20, leaked: 5, run: { totalMs: 24000, closed: 20, leaked: 5, greenTapped: 0 } },
    { number: 4, name: 'Dia', closed: 25, leaked: 0, run: { totalMs: 3000, closed: 25, leaked: 0, greenTapped: 0 } }, // zu schnell
    { number: 5, name: 'Eva', closed: 10, leaked: 0, run: null }, // nicht fertig
  ];

  it('Rangliste: kleinste Gesamtzeit, nur vollständige und plausible Läufe', () => {
    expect(rankPhishing(w, entries())).toEqual([
      { rank: 1, number: 1, name: 'Ada', value: 20000 },
      { rank: 2, number: 2, name: 'Ben', value: 24000 },
    ]);
  });

  it('Schild hält: P +5 und Z +5, Endtext mit durchgekommenen Angriffen', () => {
    const runde = { ...phishRound, game: w };
    const r = phishingResult(s, runde, 4, entries());
    // 23 + 20 + 25 + 10 = 78 von 100, nötig 80 → bricht
    expect(r).toMatchObject({ success: false, value: 78, target: 80, redTotal: 100, missed: 22, message: 'Schild gebrochen: 22 Angriffe sind durchgekommen.', effects: { U: 0, P: -5, Z: -5 } });
    const held = phishingResult(s, runde, 3, entries());
    expect(held).toMatchObject({ success: true, value: 75, target: 60, redTotal: 75, missed: 0, message: 'Schild gehalten! Nur 0 Angriffe sind durchgekommen.', effects: { U: 0, P: 5, Z: 5 } });
    expect(held.top.map((t) => t.name)).toEqual(['Ada', 'Ben']);
  });

  it('ohne Teilnehmende bricht das Schild', () => {
    expect(phishingResult(s, phishRound, 0, [])).toMatchObject({ success: false, redTotal: 0, value: 0, missed: 0 });
  });

  it('beide Spielrunden sind in der Datei', () => {
    expect(s.rounds.filter(isGameRound).map((r) => r.title)).toEqual(['Belege-Marathon', 'Phishing-Welle']);
  });
});
