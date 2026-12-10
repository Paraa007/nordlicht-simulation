import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseScenario, type OptionKey, type Scenario } from '@nordlicht/shared';
import { CODE_ALPHABET, MAX_DEVICES, Session } from '../src/session.js';

const scenarioPath = fileURLToPath(new URL('../../content/scenario.json', import.meta.url));
const raw = () => JSON.parse(readFileSync(scenarioPath, 'utf8'));
const scenario = (): Scenario => parseScenario(raw());

function act(s: Session, type: 'next' | 'back' | 'runoff' | 'skipRound' | 'reset') {
  const r = s.action({ type });
  expect(r, `${type} in ${s.phase}`).toEqual({ ok: true });
}

/** Session mit n Geräten d1…dn, bereits in der Lobby beigetreten. */
function withPlayers(n: number, sc = scenario()): Session {
  const s = new Session(sc);
  for (let i = 1; i <= n; i++) expect(s.join(`d${i}`, `Name${i}`).ok).toBe(true);
  return s;
}

/** Stimmen in der laufenden Abstimmung abgeben: votes[i] gilt für Gerät d(i+1). */
function castVotes(s: Session, votes: OptionKey[]) {
  votes.forEach((o, i) => expect(s.vote(`d${i + 1}`, o)).toEqual({ ok: true }));
}

/** Eine Runde vom intro bis zum Verlassen mit einstimmiger Wahl spielen. */
function playRound(s: Session, option: OptionKey, players: number) {
  expect(s.phase).toBe('intro');
  act(s, 'next'); // voting
  castVotes(s, Array(players).fill(option));
  act(s, 'next'); // closed
  expect(s.publicState().votes?.winner).toBe(option);
  act(s, 'next'); // revealed
  act(s, 'next'); // reaction oder nächste Runde
  if (s.phase === 'reaction') act(s, 'next');
}

describe('Session', () => {
  it('spielt den besten Pfad komplett bis zur Bilanz', () => {
    const s = withPlayers(3);
    expect(s.code).toMatch(new RegExp(`^[${CODE_ALPHABET}]{4}$`));
    expect(s.controlState().nextLabel).toBe('Spiel starten');
    expect(s.publicState()).toMatchObject({ phase: 'lobby', round: null, votes: null, playerCount: 3 });

    act(s, 'next');
    expect(s.publicState().round).toMatchObject({ index: 0, number: null, practice: true, total: 5 });
    expect(s.controlState().nextLabel).toBe('Abstimmung öffnen');
    act(s, 'next');
    expect(s.controlState().nextLabel).toBe('Abstimmung schließen');
    expect(s.publicState().votes).toMatchObject({ total: 0, counts: { A: 0, B: 0, C: 0 }, winner: null });
    castVotes(s, ['A', 'A', 'B']);
    expect(s.publicState().votes?.counts).toEqual({ A: 2, B: 1, C: 0 });
    act(s, 'next');
    expect(s.controlState().nextLabel).toBe('Auflösen');
    act(s, 'next');
    expect(s.phase).toBe('revealed');
    expect(s.controlState().nextLabel).toBe('Reaktion zeigen');
    act(s, 'next');
    expect(s.phase).toBe('reaction');
    expect(s.publicState().reaction?.type).toBe('social_post');
    expect(s.controlState().nextLabel).toBe('Nächste Runde');
    act(s, 'next');

    for (const option of ['B', 'C', 'B', 'B'] as OptionKey[]) playRound(s, option, 3);
    // letzte Runde: Beschriftungen zur Bilanz
    act(s, 'next');
    castVotes(s, ['B', 'B', 'B']);
    act(s, 'next');
    act(s, 'next');
    act(s, 'next');
    expect(s.phase).toBe('reaction');
    expect(s.controlState().nextLabel).toBe('Bilanz zeigen');
    act(s, 'next');

    const st = s.publicState();
    expect(st.phase).toBe('final');
    expect(st.round).toBeNull();
    expect(st.votes).toBeNull();
    expect(st.final).toMatchObject({
      values: { U: 75, P: 65, Z: 100 },
      average: 80,
      path: ['B', 'C', 'B', 'B', 'B'],
      bestPath: ['B', 'C', 'B', 'B', 'B'],
      bestValues: { U: 75, P: 65, Z: 100 },
    });
    expect(st.final?.ending.title).toContain('Mittelständler');
    expect(st.kpis.map((k) => [k.key, k.value, k.delta])).toEqual([['U', 75, 25], ['P', 65, 15], ['Z', 100, 50]]);
    expect(st.history.map((h) => h.label)).toEqual(['Start', 'Probe', 'Runde 1', 'Runde 2', 'Runde 3', 'Runde 4', 'Runde 5']);
    expect(s.controlState()).toMatchObject({ canNext: false, canBack: true, canSkip: false, canOverride: false });
    expect(s.action({ type: 'next' }).ok).toBe(false);
  });

  it('Proberunde zählt nicht, Verlauf nur bis zur aufgelösten Runde', () => {
    const s = withPlayers(1);
    act(s, 'next');
    act(s, 'next');
    castVotes(s, ['A']); // Z +5
    act(s, 'next');
    expect(s.publicState().kpis.find((k) => k.key === 'Z')?.value).toBe(50); // noch nicht aufgelöst
    expect(s.publicState().history).toHaveLength(1);
    act(s, 'next');
    const revealed = s.publicState();
    expect(revealed.kpis.find((k) => k.key === 'Z')).toMatchObject({ value: 55, delta: 5 });
    expect(revealed.history.map((h) => [h.label, h.practice])).toEqual([['Start', false], ['Probe', true]]);
    expect(revealed.reveal).toMatchObject({ option: 'A', after: { U: 50, P: 50, Z: 55 } });
    act(s, 'next');
    act(s, 'next');
    // Runde 1 beginnt wieder bei den Startwerten
    const intro = s.publicState();
    expect(intro.round?.number).toBe(1);
    expect(intro.kpis.map((k) => k.value)).toEqual([50, 50, 50]);
    expect(intro.reveal).toBeNull();
  });

  it('verzögerte Effekte erscheinen in der richtigen Runde', () => {
    const s = withPlayers(1);
    act(s, 'next');
    playRound(s, 'A', 1); // Probe
    playRound(s, 'A', 1); // Runde 1: A, verzögert Z -10 in Runde 3
    playRound(s, 'B', 1); // Runde 2
    act(s, 'next');
    castVotes(s, ['B']);
    act(s, 'next');
    act(s, 'next');
    const reveal = s.publicState().reveal!;
    expect(reveal.delayed).toHaveLength(1);
    expect(reveal.delayed[0]).toMatchObject({ fromOption: 'A', fromRoundTitle: 'Angebot', effects: { Z: -10 } });
  });

  it('Gleichstand mit Stichwahl', () => {
    const s = withPlayers(4);
    act(s, 'next');
    act(s, 'next');
    castVotes(s, ['A', 'B', 'A', 'B']);
    act(s, 'next');
    expect(s.publicState().votes).toMatchObject({ winner: null, tie: ['A', 'B'] });
    expect(s.controlState()).toMatchObject({ canNext: false, canRunoff: true, canOverride: true });
    expect(s.action({ type: 'next' }).ok).toBe(false);
    act(s, 'runoff');
    expect(s.phase).toBe('voting');
    expect(s.publicState().votes).toMatchObject({ total: 0, allowed: ['A', 'B'], runoff: true, counts: { A: 0, B: 0 } });
    expect(s.meState('d1').vote).toBeNull();
    expect(s.vote('d1', 'C').ok).toBe(false);
    castVotes(s, ['B', 'B', 'A']);
    act(s, 'next');
    expect(s.publicState().votes).toMatchObject({ winner: 'B', tie: null, runoff: true });
    expect(s.controlState().canRunoff).toBe(false);
  });

  it('Gleichstand zu dritt', () => {
    const s = withPlayers(3);
    act(s, 'next');
    act(s, 'next');
    castVotes(s, ['C', 'B', 'A']);
    act(s, 'next');
    expect(s.publicState().votes?.tie).toEqual(['A', 'B', 'C']);
    act(s, 'runoff');
    expect(s.publicState().votes?.allowed).toEqual(['A', 'B', 'C']);
  });

  it('keine Stimmen: kein Sieger, keine Stichwahl, aber Override', () => {
    const s = withPlayers(1);
    act(s, 'next');
    act(s, 'next');
    act(s, 'next');
    expect(s.publicState().votes).toMatchObject({ winner: null, tie: null });
    expect(s.controlState()).toMatchObject({ canNext: false, canRunoff: false, canOverride: true });
  });

  it('Override in voting und nach Gleichstand', () => {
    const s = withPlayers(2);
    act(s, 'next');
    act(s, 'next');
    castVotes(s, ['A', 'A']);
    expect(s.action({ type: 'override', option: 'C' })).toEqual({ ok: true });
    expect(s.phase).toBe('closed');
    expect(s.publicState().votes).toMatchObject({ winner: 'C', overridden: true, counts: { A: 2, C: 0 } });
    act(s, 'next');
    expect(s.publicState().reveal?.option).toBe('C');
    expect(s.action({ type: 'override', option: 'A' }).ok).toBe(false); // nicht in revealed
    act(s, 'next');
    act(s, 'next');
    // Runde 1: Gleichstand, dann festlegen
    act(s, 'next');
    castVotes(s, ['A', 'B']);
    act(s, 'next');
    expect(s.action({ type: 'override', option: 'D' }).ok).toBe(false); // gibt es nicht
    expect(s.action({ type: 'override', option: 'B' }).ok).toBe(true);
    expect(s.publicState().votes).toMatchObject({ winner: 'B', tie: null, overridden: true });
    expect(s.controlState()).toMatchObject({ canNext: true, canRunoff: false });
  });

  it('Runde überspringen: keine Entscheidung, verzögerte Effekte verfallen', () => {
    const s = withPlayers(1);
    act(s, 'next');
    act(s, 'skipRound'); // Probe im intro überspringen
    expect(s.publicState()).toMatchObject({ phase: 'intro', round: { number: 1 } });
    playRound(s, 'A', 1); // Runde 1 A, verzögert auf Runde 3
    act(s, 'next');
    castVotes(s, ['B']);
    act(s, 'skipRound'); // Runde 2 in voting überspringen
    expect(s.publicState().round?.number).toBe(3);
    expect(s.publicState().history.map((h) => h.label)).toEqual(['Start', 'Runde 1']);
    act(s, 'skipRound'); // Runde 3: Ziel des verzögerten Effekts
    playRound(s, 'B', 1);
    act(s, 'next');
    castVotes(s, ['B']);
    act(s, 'skipRound'); // letzte Runde → final
    const f = s.publicState().final!;
    expect(s.phase).toBe('final');
    expect(f.path).toEqual(['A', null, null, 'B', null]);
    // 50 + R1 A (U10 P5 Z5) + R4 B (P10 Z10), kein verzögerter Effekt
    expect(f.values).toEqual({ U: 60, P: 65, Z: 65 });
  });

  it('Zurück in mehreren Phasen', () => {
    const s = withPlayers(2);
    expect(s.controlState().canBack).toBe(false);
    expect(s.action({ type: 'back' }).ok).toBe(false);
    act(s, 'next');
    act(s, 'back');
    expect(s.phase).toBe('lobby');
    act(s, 'next');
    playRound(s, 'A', 2); // Probe bis reaction, dann intro Runde 1
    expect(s.publicState().round?.number).toBe(1);
    act(s, 'back'); // zurück in die Reaktion der Proberunde
    expect(s.phase).toBe('reaction');
    expect(s.publicState().round?.practice).toBe(true);
    act(s, 'back');
    expect(s.phase).toBe('revealed');
    act(s, 'back');
    expect(s.phase).toBe('closed');
    expect(s.publicState().history).toHaveLength(1);
    act(s, 'back'); // Abstimmung wieder offen, Stimmen bleiben
    expect(s.phase).toBe('voting');
    expect(s.publicState().votes?.total).toBe(2);
    expect(s.meState('d1').vote).toBe('A');
    expect(s.vote('d1', 'B').ok).toBe(true);
    act(s, 'back');
    expect(s.phase).toBe('intro');
    expect(s.vote('d2', 'B').ok).toBe(false);
    act(s, 'next');
    expect(s.publicState().votes?.counts).toEqual({ A: 1, B: 1, C: 0 });
    // Override wird beim Zurück aufgehoben
    expect(s.action({ type: 'override', option: 'C' }).ok).toBe(true);
    act(s, 'back');
    expect(s.publicState().votes).toMatchObject({ winner: null, overridden: false });
    // Übersprungene Runde: Zurück macht das Überspringen rückgängig
    act(s, 'skipRound');
    expect(s.publicState().round?.number).toBe(1);
    act(s, 'back');
    expect(s.phase).toBe('voting');
    expect(s.publicState().round?.practice).toBe(true);
    expect(s.publicState().votes?.total).toBe(2);
    expect(s.vote('d1', 'A').ok).toBe(true); // Gleichstand A:B auflösen
    // aus final zurück zur letzten Runde
    act(s, 'next');
    act(s, 'next');
    act(s, 'next');
    act(s, 'next');
    for (const o of ['B', 'C', 'B', 'B'] as OptionKey[]) playRound(s, o, 2);
    act(s, 'next');
    castVotes(s, ['B', 'B']);
    act(s, 'next');
    act(s, 'next');
    act(s, 'next');
    act(s, 'next');
    expect(s.phase).toBe('final');
    act(s, 'back');
    expect(s.phase).toBe('reaction');
    expect(s.publicState().round?.number).toBe(5);
    expect(s.publicState().history).toHaveLength(7);
    act(s, 'next');
    expect(s.phase).toBe('final');
  });

  it('Reaktion fehlt: Phase wird übersprungen', () => {
    const r = raw();
    delete r.rounds[1].options[1].reaction;
    const s = withPlayers(1, parseScenario(r));
    act(s, 'next');
    act(s, 'skipRound');
    act(s, 'next');
    castVotes(s, ['B']);
    act(s, 'next');
    act(s, 'next');
    expect(s.controlState().nextLabel).toBe('Nächste Runde');
    act(s, 'next');
    expect(s.publicState()).toMatchObject({ phase: 'intro', round: { number: 2 } });
    act(s, 'back');
    expect(s.phase).toBe('revealed');
  });

  it('Reset mit neuem Code und neuem Szenario', () => {
    const s = withPlayers(3);
    act(s, 'next');
    act(s, 'next');
    castVotes(s, ['A', 'B', 'C']);
    const old = s.code;
    act(s, 'reset');
    expect(s.code).not.toBe(old);
    expect(s.code).toMatch(new RegExp(`^[${CODE_ALPHABET}]{4}$`));
    expect(s.publicState()).toMatchObject({ phase: 'lobby', playerCount: 0, votes: null, round: null });
    expect(s.meState('d1')).toEqual({ joined: false, name: null, number: null, vote: null });
    const r = raw();
    r.meta.title = 'Neu';
    s.reset(parseScenario(r));
    expect(s.publicState().title).toBe('Neu');
    expect(s.join('x', 'Neu').ok).toBe(true);
    expect(s.meState('x').number).toBe(1);
  });

  it('Namensregeln und Nummern', () => {
    const s = new Session(scenario());
    expect(s.join('a', '  Anna  ').ok).toBe(true);
    expect(s.meState('a')).toMatchObject({ joined: true, name: 'Anna', number: 1 });
    expect(s.join('b', 'Bo\u0000b\n').ok).toBe(true);
    expect(s.meState('b')).toMatchObject({ name: 'Bob', number: 2 });
    expect(s.join('c', '   ').ok).toBe(false);
    expect(s.join('c', '\u0007').ok).toBe(false);
    expect(s.join('c', 'x'.repeat(21)).ok).toBe(false);
    expect(s.join('c', 'Ä'.repeat(20)).ok).toBe(true);
    expect(s.join('d', 42 as unknown as string).ok).toBe(false);
    expect(s.join('a', 'Anne').ok).toBe(true); // Namensänderung behält die Nummer
    expect(s.meState('a')).toMatchObject({ name: 'Anne', number: 1 });
    expect(s.controlState().players).toEqual([
      { number: 1, name: 'Anne' },
      { number: 2, name: 'Bob' },
      { number: 3, name: 'Ä'.repeat(20) },
    ]);
    for (let i = 4; i <= MAX_DEVICES; i++) expect(s.join(`p${i}`, `P${i}`).ok).toBe(true);
    expect(s.join('zuviel', 'Zoe').ok).toBe(false);
    expect(s.join('a', 'Anna').ok).toBe(true); // Bekannte Geräte dürfen weiter umbenennen
    expect(s.publicState().playerCount).toBe(MAX_DEVICES);
  });

  it('Stimmen nur in voting, nur beigetreten, nur erlaubte Optionen, änderbar', () => {
    const s = withPlayers(1);
    expect(s.vote('d1', 'A').ok).toBe(false); // lobby
    act(s, 'next');
    expect(s.vote('d1', 'A').ok).toBe(false); // intro
    act(s, 'next');
    expect(s.vote('fremd', 'A').ok).toBe(false);
    expect(s.vote('d1', 'D').ok).toBe(false); // Proberunde hat nur A bis C
    expect(s.vote('d1', 'A').ok).toBe(true);
    expect(s.vote('d1', 'C').ok).toBe(true);
    expect(s.meState('d1').vote).toBe('C');
    expect(s.publicState().votes).toMatchObject({ total: 1, counts: { A: 0, C: 1 } });
    act(s, 'next');
    expect(s.vote('d1', 'A').ok).toBe(false); // closed
    expect(s.action({ type: 'unsinn' } as never).ok).toBe(false);
  });

  it('Speichern und Laden mitten im Spiel', () => {
    const sc = scenario();
    const s = withPlayers(3, sc);
    act(s, 'next');
    playRound(s, 'A', 3);
    playRound(s, 'A', 3); // Runde 1 A
    act(s, 'next');
    castVotes(s, ['C', 'C', 'B']);
    const copy = Session.fromJSON(sc, JSON.parse(JSON.stringify(s)));
    expect(copy.publicState()).toEqual(s.publicState());
    expect(copy.controlState()).toEqual(s.controlState());
    expect(copy.meState('d2')).toEqual(s.meState('d2'));
    act(copy, 'next');
    act(copy, 'next');
    expect(copy.publicState().reveal?.option).toBe('C');
    expect(copy.join('d4', 'Neu').ok).toBe(true);
    expect(copy.meState('d4').number).toBe(4);

    expect(() => Session.fromJSON(sc, { v: 1 })).toThrow();
    const broken = JSON.parse(JSON.stringify(s));
    broken.rounds.pop();
    expect(() => Session.fromJSON(sc, broken)).toThrow(/Runden/);
  });
});
