import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseScenario, type OptionKey, type Scenario } from '@nordlicht/shared';
import { ARCHIVE_MAX, ParticipantArchive } from '../src/archive.js';
import { CODE_ALPHABET, MAX_DEVICES, Session } from '../src/session.js';

const scenarioPath = fileURLToPath(new URL('../../content/scenario.json', import.meta.url));
const raw = () => JSON.parse(readFileSync(scenarioPath, 'utf8'));
/** Szenario wie in content/scenario.json: Proberunde abgeschaltet (practiceRound: false). */
const scenario = (): Scenario => parseScenario(raw());
/** Szenario mit eingeschalteter Proberunde und optional mit Reaktionen. */
function variant(opts: { practice?: boolean; reactions?: boolean }): Scenario {
  const r = raw();
  if (opts.practice !== undefined) r.practiceRound = opts.practice;
  if (opts.reactions !== undefined) r.showReactions = opts.reactions;
  return parseScenario(r);
}

function act(s: Session, type: 'next' | 'back' | 'skipRound' | 'clearParticipants') {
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

/** Stimmen als Liste: { A: 7, B: 3 } → ['A' × 7, 'B' × 3]. */
const spread = (plan: Partial<Record<OptionKey, number>>): OptionKey[] =>
  (Object.entries(plan) as [OptionKey, number][]).flatMap(([k, n]) => Array<OptionKey>(n).fill(k));

/** Eine Runde vom intro bis zum Verlassen spielen. */
function playRound(s: Session, votes: OptionKey[]) {
  expect(s.phase).toBe('intro');
  act(s, 'next'); // voting
  castVotes(s, votes);
  act(s, 'next'); // Schließen führt immer direkt in den Verlauf
  expect(s.phase).toBe('revealed');
  act(s, 'next'); // reaction (nur mit showReactions: true) oder nächste Runde
  if (s.phase === 'reaction') act(s, 'next');
}

const kpis = (s: Session) => Object.fromEntries(s.publicState().kpis.map((k) => [k.key, k.value]));
const labels = (s: Session) => s.publicState().history.map((h) => h.label);

describe('Session', () => {
  it('spielt einstimmig B·C·B·B·B ohne Proberunde komplett bis zur Bilanz', () => {
    const s = withPlayers(3);
    expect(s.code).toMatch(new RegExp(`^[${CODE_ALPHABET}]{4}$`));
    expect(s.controlState().nextLabel).toBe('Spiel starten');
    expect(s.publicState()).toMatchObject({ phase: 'lobby', round: null, votes: null, playerCount: 3, hasPractice: false });

    act(s, 'next'); // nach der Lobby direkt Runde 1
    expect(s.publicState().round).toMatchObject({ index: 1, number: 1, practice: false, total: 5 });
    expect(s.controlState().nextLabel).toBe('Frage zeigen'); // intro zeigt nur das Szenario
    act(s, 'next');
    expect(s.controlState().nextLabel).toBe('Abstimmung schließen');
    expect(s.publicState().votes).toEqual({ total: 0, counts: { A: 0, B: 0, C: 0 } });
    castVotes(s, ['B', 'B', 'B']);
    act(s, 'next');
    expect(s.phase).toBe('revealed');
    expect(s.publicState().reveal).toMatchObject({ effects: { U: 5, P: 0, Z: 10 }, after: { U: 55, P: 50, Z: 60 } });
    expect(s.controlState()).toMatchObject({ canNext: true, nextLabel: 'Nächste Runde' });
    expect(s.controlState()).not.toHaveProperty('canOverride');
    act(s, 'next');

    for (const option of ['C', 'B', 'B'] as OptionKey[]) playRound(s, [option, option, option]);
    act(s, 'next');
    castVotes(s, ['B', 'B', 'B']);
    act(s, 'next');
    expect(s.controlState().nextLabel).toBe('Bilanz zeigen');
    act(s, 'next');

    const st = s.publicState();
    expect(st.phase).toBe('final');
    expect([st.round, st.votes, st.reveal]).toEqual([null, null, null]);
    expect(st.final).toMatchObject({ values: { U: 75, P: 65, Z: 100 }, average: 80 });
    expect(st.final?.ending.title).toContain('Mittelständler');
    expect(st.final?.rounds.map((r) => [r.number, r.skipped, r.shares.find((x) => x.percent === 100)?.key])).toEqual([
      [1, false, 'B'],
      [2, false, 'C'],
      [3, false, 'B'],
      [4, false, 'B'],
      [5, false, 'B'],
    ]);
    expect(st.final).not.toHaveProperty('path');
    expect(st.final).not.toHaveProperty('decisions');
    expect(st.kpis.map((k) => [k.key, k.value, k.delta])).toEqual([['U', 75, 25], ['P', 65, 15], ['Z', 100, 50]]);
    expect(labels(s)).toEqual(['Start', 'Runde 1', 'Runde 2', 'Runde 3', 'Runde 4', 'Runde 5']);
    expect(s.controlState()).toMatchObject({ canNext: false, canBack: true, canSkip: false });
    expect(s.action({ type: 'next' }).ok).toBe(false);
  });

  it('practiceRound: false: kein Probe-Punkt, Zurück aus Runde 1 führt in die Lobby', () => {
    const s = withPlayers(1);
    act(s, 'next');
    expect(s.publicState()).toMatchObject({ phase: 'intro', hasPractice: false, round: { index: 1, number: 1 } });
    act(s, 'back');
    expect(s.publicState()).toMatchObject({ phase: 'lobby', round: null });
    act(s, 'next');
    playRound(s, ['A']);
    expect(labels(s)).toEqual(['Start', 'Runde 1']);
    expect(s.publicState().history.some((h) => h.practice)).toBe(false);
  });

  it('practiceRound: true: Proberunde anteilig, zählt nicht, danach wieder Startwerte', () => {
    const s = withPlayers(12, variant({ practice: true }));
    expect(s.publicState().hasPractice).toBe(true);
    act(s, 'next');
    expect(s.publicState().round).toMatchObject({ index: 0, number: null, practice: true, total: 5 });
    act(s, 'next');
    castVotes(s, spread({ A: 7, B: 3, C: 2 }));
    expect(kpis(s)).toEqual({ U: 50, P: 50, Z: 50 }); // Abstimmung läuft noch
    act(s, 'next');
    // Probe: A Z+5, B U+5, C P+5 → Z 2,92; U 1,25; P 0,83
    expect(kpis(s)).toEqual({ U: 51, P: 51, Z: 53 });
    expect(s.publicState().reveal?.shares.map((x) => x.percent)).toEqual([58, 25, 17]);
    expect(s.publicState().history.map((h) => [h.label, h.practice])).toEqual([['Start', false], ['Probe', true]]);
    act(s, 'next');
    expect(s.publicState()).toMatchObject({ phase: 'intro', round: { number: 1 }, reveal: null });
    expect(kpis(s)).toEqual({ U: 50, P: 50, Z: 50 });
    act(s, 'back'); // zurück in den Verlauf der Proberunde
    expect(s.publicState()).toMatchObject({ phase: 'revealed', round: { practice: true } });
    act(s, 'back');
    act(s, 'back');
    act(s, 'back'); // intro der Proberunde → Lobby
    expect(s.phase).toBe('lobby');
  });

  it('6 zu 6 geteilt: Rundung 0,5 weg von null', () => {
    const s = withPlayers(12);
    act(s, 'next');
    act(s, 'next');
    castVotes(s, spread({ A: 6, C: 6 }));
    act(s, 'next');
    const st = s.publicState();
    expect(st.reveal).toMatchObject({ effects: { U: 13, P: 3, Z: -3 }, before: { U: 50, P: 50, Z: 50 }, after: { U: 63, P: 53, Z: 47 } });
    expect(st.reveal?.shares.map((x) => [x.key, x.percent])).toEqual([['A', 50], ['B', 0], ['C', 50]]);
    expect(st.votes).toEqual({ total: 12, counts: { A: 6, B: 0, C: 6 } });
  });

  it('1/1/1 zu dritt', () => {
    const s = withPlayers(3);
    act(s, 'next');
    act(s, 'next');
    castVotes(s, ['A', 'B', 'C']);
    act(s, 'next');
    expect(s.publicState().reveal).toMatchObject({ effects: { U: 10, P: 2, Z: 2 }, after: { U: 60, P: 52, Z: 52 } });
    expect(s.publicState().reveal?.shares.map((x) => x.percent)).toEqual([34, 33, 33]);
  });

  it('keine Stimme: Schließen führt direkt in den Verlauf, Wirkung 0, kein Stillstand', () => {
    const s = withPlayers(2);
    act(s, 'next');
    act(s, 'next');
    act(s, 'next');
    expect(s.phase).toBe('revealed');
    expect(s.publicState()).toMatchObject({ votes: { total: 0 }, reveal: { effects: { U: 0, P: 0, Z: 0 } } });
    expect(s.publicState().reveal?.shares.map((x) => x.percent)).toEqual([0, 0, 0]);
    expect(kpis(s)).toEqual({ U: 50, P: 50, Z: 50 });
    expect(labels(s)).toEqual(['Start', 'Runde 1']);
    expect(s.controlState()).toMatchObject({ canNext: true, nextLabel: 'Nächste Runde' });
    act(s, 'next');
    expect(s.publicState()).toMatchObject({ phase: 'intro', round: { number: 2 } });
  });

  it('Spätfolge wirkt mit dem Anteil der auslösenden Option', () => {
    const s = withPlayers(12);
    act(s, 'next');
    playRound(s, spread({ A: 7, B: 3, C: 2 })); // Runde 1: 60/53/54, Spätfolge 1A in Runde 3
    playRound(s, spread({ B: 12 })); // Runde 2: U −5
    act(s, 'next');
    castVotes(s, spread({ B: 4, C: 3 }));
    act(s, 'next');
    const reveal = s.publicState().reveal!;
    expect(reveal.delayed).toEqual([
      { fromRoundTitle: 'Angebot', fromOption: 'A', fromLabel: 'Lösung in 2 Wochen versprechen', text: 'Zeitdruck: Der KI-Fehler trifft härter', effects: { Z: -6 }, percent: 58 },
    ]);
    expect(reveal).toMatchObject({ effects: { U: -2, P: 0, Z: -4 }, before: { U: 55, P: 53, Z: 54 }, after: { U: 53, P: 53, Z: 50 } });
  });

  it('Zurück aus dem Verlauf öffnet die Abstimmung wieder, Stimmen bleiben, die Wirkung wird zurückgenommen', () => {
    const s = withPlayers(3);
    act(s, 'next');
    act(s, 'next');
    castVotes(s, ['A', 'A', 'B']);
    act(s, 'next');
    // U (20+5)/3 = 8,33; P 10/3 = 3,33; Z (10+10)/3 = 6,67
    expect(kpis(s)).toEqual({ U: 58, P: 53, Z: 57 });
    act(s, 'back');
    const st = s.publicState();
    expect(st.phase).toBe('voting');
    expect(st.votes).toEqual({ total: 3, counts: { A: 2, B: 1, C: 0 } });
    expect(st.reveal).toBeNull();
    expect(labels(s)).toEqual(['Start']);
    expect(kpis(s)).toEqual({ U: 50, P: 50, Z: 50 });
    expect(s.meState('d1').vote).toBe('A');
    expect(s.controlState().nextLabel).toBe('Abstimmung schließen');
    // Stimme ändern und neu schließen
    expect(s.vote('d1', 'C').ok).toBe(true);
    act(s, 'next');
    // A, B, C je 1 → 60/52/52
    expect(kpis(s)).toEqual({ U: 60, P: 52, Z: 52 });
    expect(labels(s)).toEqual(['Start', 'Runde 1']);
  });

  it('Runde überspringen: ändert nichts, Spätfolgen auf sie verfallen, Bilanz zeigt skipped', () => {
    const s = withPlayers(1);
    act(s, 'next');
    playRound(s, ['A']); // Runde 1 A, Spätfolge auf Runde 3
    act(s, 'next');
    castVotes(s, ['B']);
    act(s, 'skipRound'); // Runde 2 in voting überspringen
    expect(s.publicState().round?.number).toBe(3);
    expect(labels(s)).toEqual(['Start', 'Runde 1']);
    act(s, 'skipRound'); // Runde 3: Ziel der Spätfolge
    playRound(s, ['B']);
    act(s, 'next');
    castVotes(s, ['B']);
    act(s, 'skipRound'); // letzte Runde → final
    const f = s.publicState().final!;
    expect(s.phase).toBe('final');
    expect(f.rounds.map((r) => [r.number, r.skipped, r.shares.length])).toEqual([
      [1, false, 3],
      [2, true, 0],
      [3, true, 0],
      [4, false, 3],
      [5, true, 0],
    ]);
    expect(f.values).toEqual({ U: 60, P: 65, Z: 65 });
    // Zurück aus final macht das Überspringen der letzten Runde rückgängig
    act(s, 'back');
    expect(s.publicState()).toMatchObject({ phase: 'voting', round: { number: 5 }, votes: { total: 1 } });
  });

  it('Zurück in mehreren Phasen', () => {
    const s = withPlayers(2);
    expect(s.controlState().canBack).toBe(false);
    expect(s.action({ type: 'back' }).ok).toBe(false);
    act(s, 'next');
    playRound(s, ['A', 'B']); // Runde 1 bis zum Verlauf, dann intro Runde 2
    expect(s.publicState().round?.number).toBe(2);
    act(s, 'back'); // zurück in den Verlauf von Runde 1
    expect(s.phase).toBe('revealed');
    expect(labels(s)).toEqual(['Start', 'Runde 1']);
    act(s, 'back'); // Abstimmung wieder offen, Stimmen bleiben
    expect(s.phase).toBe('voting');
    expect(labels(s)).toEqual(['Start']);
    expect(s.publicState().votes?.total).toBe(2);
    act(s, 'back');
    expect(s.phase).toBe('intro');
    expect(s.vote('d2', 'B').ok).toBe(false);
    act(s, 'next');
    act(s, 'skipRound');
    expect(s.publicState().round?.number).toBe(2);
    act(s, 'back'); // Überspringen rückgängig
    expect(s.publicState()).toMatchObject({ phase: 'voting', round: { number: 1 }, votes: { total: 2 } });
    act(s, 'next');
    act(s, 'next');
    for (let i = 0; i < 3; i++) playRound(s, ['B', 'B']);
    act(s, 'next');
    castVotes(s, ['B', 'B']);
    act(s, 'next');
    act(s, 'next');
    expect(s.phase).toBe('final');
    act(s, 'back');
    expect(s.publicState()).toMatchObject({ phase: 'revealed', round: { number: 5 } });
    expect(labels(s)).toHaveLength(6);
    act(s, 'next');
    expect(s.phase).toBe('final');
  });

  it('override gibt es nicht mehr: unbekannte Aktion wird sauber abgelehnt', () => {
    const s = withPlayers(2);
    act(s, 'next');
    act(s, 'next');
    castVotes(s, ['A', 'B']);
    expect(s.action({ type: 'override', option: 'A' } as never)).toEqual({ ok: false, error: 'Unbekannte Aktion' });
    expect(s.action({ type: 'runoff' } as never)).toEqual({ ok: false, error: 'Unbekannte Aktion' });
    expect(s.action(undefined as never)).toEqual({ ok: false, error: 'Unbekannte Aktion' });
    expect(s.phase).toBe('voting');
    expect(s.publicState().votes?.total).toBe(2);
  });

  it('ohne Schalter showReactions: nach dem Verlauf kommt die nächste Runde, nie eine Reaktion', () => {
    const s = withPlayers(1);
    expect(s.scenario.showReactions).toBe(false);
    act(s, 'next');
    const phases: string[] = [];
    while (s.phase !== 'final') {
      expect(s.phase).toBe('intro');
      act(s, 'next');
      castVotes(s, ['A']);
      act(s, 'next');
      phases.push(s.phase);
      expect(s.publicState().reaction).toBeNull();
      act(s, 'next');
    }
    expect(phases).toEqual(Array(5).fill('revealed'));
    act(s, 'back');
    expect(s.publicState()).toMatchObject({ phase: 'revealed', round: { number: 5 }, reaction: null });
  });

  it('mit showReactions: true zeigt die Reaktion der Option mit den meisten Stimmen, ohne Stimme keine', () => {
    const s = withPlayers(3, variant({ reactions: true }));
    act(s, 'next');
    act(s, 'next');
    castVotes(s, ['C', 'C', 'A']);
    act(s, 'next');
    expect(s.controlState().nextLabel).toBe('Reaktion zeigen');
    act(s, 'next');
    expect(s.publicState()).toMatchObject({ phase: 'reaction', reaction: { title: 'Alles neu im Kundenservice?' } });
    act(s, 'back');
    expect(s.phase).toBe('revealed');
    act(s, 'next');
    act(s, 'next');
    // Runde 2: gleich viele für A und C → die frühere Option A
    act(s, 'next');
    castVotes(s, ['C', 'A']);
    act(s, 'next');
    act(s, 'next');
    expect(s.publicState().reaction?.text).toContain('Daten vorher geprüft');
    act(s, 'next');
    // Runde 3 ohne Stimme: keine Reaktion, direkt weiter
    act(s, 'next');
    act(s, 'next');
    expect(s.controlState().nextLabel).toBe('Nächste Runde');
    act(s, 'next');
    expect(s.publicState()).toMatchObject({ phase: 'intro', round: { number: 4 } });
  });

  it('Reset mit neuem Code wirft alle Geräte hinaus', () => {
    const s = withPlayers(3);
    act(s, 'next');
    act(s, 'next');
    castVotes(s, ['A', 'B', 'C']);
    const old = s.code;
    expect(s.action({ type: 'reset', newCode: true })).toEqual({ ok: true });
    expect(s.code).not.toBe(old);
    expect(s.publicState()).toMatchObject({ phase: 'lobby', playerCount: 0, votes: null, round: null });
    expect(s.meState('d1')).toEqual({ joined: false, name: null, number: null, vote: null });
    expect(s.controlState().players).toEqual([]);
    const r = raw();
    r.meta.title = 'Neu';
    r.practiceRound = true;
    s.reset(true, parseScenario(r));
    expect(s.publicState()).toMatchObject({ title: 'Neu', hasPractice: true });
    expect(s.join('x', 'Neu').ok).toBe(true);
    expect(s.meState('x').number).toBe(1);
    expect(s.action({ type: 'reset' } as never).ok).toBe(false); // newCode fehlt
  });

  it('Reset ohne neuen Code behält Code und Geräte, Stimmen und Ergebnisse sind weg', () => {
    const s = withPlayers(3);
    act(s, 'next');
    playRound(s, ['A', 'A', 'A']);
    act(s, 'next');
    castVotes(s, ['A', 'B', 'B']);
    act(s, 'next');
    const code = s.code;
    expect(s.action({ type: 'reset', newCode: false })).toEqual({ ok: true });
    expect(s.code).toBe(code);
    expect(s.publicState()).toMatchObject({ phase: 'lobby', playerCount: 3, round: null, votes: null, reveal: null, final: null });
    expect(labels(s)).toEqual(['Start']);
    expect(s.meState('d2')).toEqual({ joined: true, name: 'Name2', number: 2, vote: null });
    act(s, 'next');
    act(s, 'next');
    expect(s.publicState().votes).toEqual({ total: 0, counts: { A: 0, B: 0, C: 0 } });
    expect(s.vote('d3', 'C').ok).toBe(true);
    expect(s.join('d4', 'Neu').ok).toBe(true);
    expect(s.meState('d4').number).toBe(4);
    expect(s.controlState().participants.filter((p) => p.code === code)).toHaveLength(4);
  });

  it('Namensarchiv: zwei Codes, Namensänderung, Löschen bis auf den laufenden Durchgang', () => {
    const s = withPlayers(2);
    const first = s.code;
    expect(s.join('d1', 'Anne').ok).toBe(true); // Namensänderung aktualisiert den Eintrag
    expect(s.action({ type: 'reset', newCode: true }).ok).toBe(true);
    const second = s.code;
    expect(s.join('d1', 'Anna').ok).toBe(true); // dasselbe Gerät im neuen Durchgang: eigener Eintrag
    expect(s.join('z', 'Zoe').ok).toBe(true);
    const list = s.controlState().participants;
    expect(list.map((p) => [p.code, p.number, p.name])).toEqual([
      [second, 2, 'Zoe'],
      [second, 1, 'Anna'],
      [first, 2, 'Name2'],
      [first, 1, 'Anne'],
    ]);
    for (const p of list) expect(Object.keys(p).sort()).toEqual(['code', 'joinedAt', 'name', 'number']);
    expect(s.controlState().players).toHaveLength(2);
    // Reset ohne neuen Code ändert das Archiv nicht
    expect(s.action({ type: 'reset', newCode: false }).ok).toBe(true);
    expect(s.controlState().participants).toHaveLength(4);
    act(s, 'clearParticipants');
    expect(s.controlState().participants.map((p) => [p.code, p.name])).toEqual([[second, 'Zoe'], [second, 'Anna']]);
    expect(s.controlState().players).toHaveLength(2);
    // neuer Code nie aus dem Archiv
    expect(s.archive.codes().has(second)).toBe(true);
    expect(s.archive.codes().has(first)).toBe(false);
  });

  it('Namensarchiv: höchstens 2000 Einträge, älteste fallen heraus', () => {
    const a = new ParticipantArchive();
    for (let i = 0; i < ARCHIVE_MAX + 5; i++) a.record(`C${Math.floor(i / 100)}`, `g${i}`, (i % 100) + 1, `N${i}`, new Date(i).toISOString());
    expect(a.size).toBe(ARCHIVE_MAX);
    expect(a.list()[0]!.name).toBe(`N${ARCHIVE_MAX + 4}`);
    expect(a.list().at(-1)!.name).toBe('N5');
    const copy = ParticipantArchive.fromJSON(JSON.parse(JSON.stringify(a)));
    expect(copy.list()).toEqual(a.list());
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
    expect(s.vote('d1', 'D').ok).toBe(false); // Runde 1 hat nur A bis C
    expect(s.vote('d1', 'A').ok).toBe(true);
    expect(s.vote('d1', 'C').ok).toBe(true);
    expect(s.meState('d1').vote).toBe('C');
    expect(s.publicState().votes).toMatchObject({ total: 1, counts: { A: 0, C: 1 } });
    act(s, 'next');
    expect(s.vote('d1', 'A').ok).toBe(false); // geschlossen, Verlauf läuft
    expect(s.action({ type: 'unsinn' } as never).ok).toBe(false);
  });

  it('Speichern und Laden mitten im Spiel', () => {
    const sc = scenario();
    const s = withPlayers(3, sc);
    act(s, 'next');
    playRound(s, ['A', 'A', 'A']); // Runde 1
    act(s, 'next');
    castVotes(s, ['C', 'C', 'B']);
    const saved = JSON.parse(JSON.stringify(s));
    expect(saved.rounds[0]).toEqual({ votes: {}, skipped: false, left: null });
    const copy = Session.fromJSON(sc, saved, ParticipantArchive.fromJSON(JSON.parse(JSON.stringify(s.archive))));
    expect(copy.publicState()).toEqual(s.publicState());
    expect(copy.controlState()).toEqual(s.controlState());
    expect(copy.meState('d2')).toEqual(s.meState('d2'));
    act(copy, 'next');
    act(s, 'next');
    expect(copy.publicState()).toEqual(s.publicState());
    expect(copy.join('d4', 'Neu').ok).toBe(true);
    expect(copy.meState('d4').number).toBe(4);

    // älterer Stand mit Feldern der früheren Stichwahl lädt weiter
    const older = JSON.parse(JSON.stringify(s));
    for (const r of older.rounds) Object.assign(r, { allowed: ['A', 'B'], runoff: true });
    expect(Session.fromJSON(sc, older).publicState()).toEqual(s.publicState());

    expect(() => Session.fromJSON(sc, { v: 1 })).toThrow();
    const broken = JSON.parse(JSON.stringify(s));
    broken.rounds.pop();
    expect(() => Session.fromJSON(sc, broken)).toThrow(/Runden/);
  });

  it('lädt einen alten Stand mit Phase closed als voting, alte Felder werden ignoriert, Stimmen bleiben', () => {
    const sc = scenario();
    const oldRound = { votes: {}, winner: null, tie: null, overridden: false, skipped: false, left: null };
    const old = {
      v: 1,
      code: 'K7Q2',
      phase: 'closed',
      round: 2,
      players: [
        { device: 'd1', number: 1, name: 'Anna', joinedAt: '2026-12-10T10:00:00.000Z' },
        { device: 'd2', number: 2, name: 'Ben', joinedAt: '2026-12-10T10:00:01.000Z' },
      ],
      rounds: [
        { ...oldRound },
        { ...oldRound, votes: { d1: 'B', d2: 'B' }, winner: 'B', left: 'revealed' },
        { ...oldRound, votes: { d1: 'A', d2: 'C' }, tie: ['A', 'C'] },
        { ...oldRound },
        { ...oldRound },
        { ...oldRound },
      ],
    };
    const s = Session.fromJSON(sc, old);
    expect(s.phase).toBe('voting');
    expect(s.publicState()).toMatchObject({ phase: 'voting', round: { number: 2 }, votes: { total: 2, counts: { A: 1, B: 0, C: 1 } }, reveal: null });
    expect(s.publicState().votes).not.toHaveProperty('tie');
    expect(kpis(s)).toEqual({ U: 55, P: 50, Z: 60 }); // Runde 1: B einstimmig
    expect(s.meState('d2').vote).toBe('C');
    // Spiel läuft weiter: Schließen führt in den Verlauf, 1/1 für A und C
    act(s, 'next');
    expect(s.publicState().reveal).toMatchObject({ effects: { U: 8, P: 0, Z: 8 } });
    // Neu gespeichert ohne die alten Felder
    expect(JSON.parse(JSON.stringify(s)).rounds[2]).toEqual({ votes: { d1: 'A', d2: 'C' }, skipped: false, left: null });

    // Eine Runde, die in closed verlassen wurde, kehrt beim Zurück nach voting zurück
    const left = { ...old, phase: 'intro', round: 3, rounds: old.rounds.map((r, i) => (i === 2 ? { ...r, left: 'closed' } : r)) as unknown[] };
    const t = Session.fromJSON(sc, left);
    act(t, 'back');
    expect(t.phase).toBe('voting');
  });

  it('roster nennt die Beigetretenen nach Nummer, lastExport steht im ControlState und übersteht Speichern und Laden', () => {
    const sc = scenario();
    const s = withPlayers(3, sc);
    expect(s.join('d2', 'Neuer Name').ok).toBe(true);
    expect(s.roster().map((p) => [p.code, p.number, p.name])).toEqual([[s.code, 1, 'Name1'], [s.code, 2, 'Neuer Name'], [s.code, 3, 'Name3']]);
    expect(typeof s.roster()[0]!.joinedAt).toBe('string');
    expect(s.controlState().lastExport).toBeNull();
    s.lastExport = { file: `nordlicht-namen-${s.code}-2026-12-11_101500.csv`, count: 3 };
    expect(s.controlState().lastExport).toEqual({ file: `nordlicht-namen-${s.code}-2026-12-11_101500.csv`, count: 3 });
    s.reset(true);
    expect(s.roster()).toEqual([]);
    expect(s.controlState().lastExport).toMatchObject({ count: 3 }); // Reset ändert lastExport nicht, das macht der Server
    const copy = Session.fromJSON(sc, JSON.parse(JSON.stringify(s)));
    expect(copy.controlState().lastExport).toEqual(s.controlState().lastExport);
    // ältere Stände ohne lastExport laden mit null
    const { lastExport: _drop, ...older } = JSON.parse(JSON.stringify(s));
    expect(Session.fromJSON(sc, older).controlState().lastExport).toBeNull();
  });

  it('gespeicherter Stand in der abgeschalteten Proberunde wird abgelehnt (der Server startet dann frisch)', () => {
    const on = variant({ practice: true });
    const s = withPlayers(1, on);
    act(s, 'next');
    act(s, 'next');
    const saved = JSON.parse(JSON.stringify(s));
    expect(Session.fromJSON(on, saved).phase).toBe('voting');
    expect(() => Session.fromJSON(scenario(), saved)).toThrow(/Proberunde/);
  });
});
