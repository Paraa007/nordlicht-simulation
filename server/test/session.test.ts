import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseScenario, type OptionKey, type Scenario } from '@nordlicht/shared';
import { ARCHIVE_MAX, ParticipantArchive } from '../src/archive.js';
import { CODE_ALPHABET, MAX_DEVICES, Session } from '../src/session.js';

const scenarioPath = fileURLToPath(new URL('../../content/scenario.json', import.meta.url));
const raw = () => JSON.parse(readFileSync(scenarioPath, 'utf8'));
const scenario = (): Scenario => parseScenario(raw());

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

/** Eine Runde vom intro bis zum Verlassen mit einstimmiger Wahl spielen. */
function playRound(s: Session, option: OptionKey, players: number) {
  expect(s.phase).toBe('intro');
  act(s, 'next'); // voting
  castVotes(s, Array(players).fill(option));
  act(s, 'next'); // klare Mehrheit: Schließen führt direkt in den Verlauf
  expect(s.phase).toBe('revealed');
  expect(s.publicState().votes?.winner).toBe(option);
  act(s, 'next'); // reaction (nur mit showReactions: true) oder nächste Runde
  if (s.phase === 'reaction') act(s, 'next');
}

/** Szenario aus content/scenario.json mit eingeschalteten Reaktionen. */
function withReactions(): Scenario {
  const r = raw();
  r.showReactions = true;
  return parseScenario(r);
}

describe('Session', () => {
  it('spielt B·C·B·B·B komplett bis zur Bilanz', () => {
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
    act(s, 'next'); // Abstimmung schließen: klare Mehrheit, sofort der Verlauf
    expect(s.phase).toBe('revealed');
    expect(s.publicState()).toMatchObject({ votes: { winner: 'A', tie: null, overridden: false }, reveal: { option: 'A' }, reaction: null });
    expect(s.controlState()).toMatchObject({ canNext: true, canOverride: false, nextLabel: 'Nächste Runde' });
    act(s, 'next');
    expect(s.publicState()).toMatchObject({ phase: 'intro', round: { number: 1 } });

    for (const option of ['B', 'C', 'B', 'B'] as OptionKey[]) playRound(s, option, 3);
    // letzte Runde: nach dem Verlauf geht es zur Bilanz
    act(s, 'next');
    castVotes(s, ['B', 'B', 'B']);
    act(s, 'next');
    expect(s.phase).toBe('revealed');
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
    });
    expect(st.final?.decisions).toEqual([
      { number: 1, option: 'B', label: 'Ehrlicher Pilot' },
      { number: 2, option: 'C', label: 'Datenprozess mit Mandant aufbauen' },
      { number: 3, option: 'B', label: 'Mandanten sofort informieren' },
      { number: 4, option: 'B', label: 'Mandant im Rampenlicht' },
      { number: 5, option: 'B', label: 'Mitarbeitende schulen' },
    ]);
    expect(st.final?.ending.title).toContain('Mittelständler');
    expect(st.kpis.map((k) => [k.key, k.value, k.delta])).toEqual([['U', 75, 25], ['P', 65, 15], ['Z', 100, 50]]);
    expect(st.history.map((h) => h.label)).toEqual(['Start', 'Probe', 'Runde 1', 'Runde 2', 'Runde 3', 'Runde 4', 'Runde 5']);
    expect(s.controlState()).toMatchObject({ canNext: false, canBack: true, canSkip: false, canOverride: false });
    expect(s.action({ type: 'next' }).ok).toBe(false);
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
      expect(s.controlState().nextLabel).toBe(s.publicState().round?.number === 5 ? 'Bilanz zeigen' : 'Nächste Runde');
      act(s, 'next');
    }
    expect(phases).toEqual(Array(6).fill('revealed'));
    // Zurück aus der Bilanz führt in den Verlauf der letzten Runde
    act(s, 'back');
    expect(s.publicState()).toMatchObject({ phase: 'revealed', round: { number: 5 }, reaction: null });
  });

  it('mit showReactions: true kommt nach dem Verlauf erst die Reaktion', () => {
    const s = withPlayers(1, withReactions());
    act(s, 'next');
    act(s, 'next');
    castVotes(s, ['A']);
    act(s, 'next');
    expect(s.phase).toBe('revealed');
    expect(s.publicState().reaction).toBeNull();
    expect(s.controlState().nextLabel).toBe('Reaktion zeigen');
    act(s, 'next');
    expect(s.phase).toBe('reaction');
    expect(s.publicState()).toMatchObject({ reaction: { type: 'social_post' }, reveal: { option: 'A' } });
    expect(s.controlState().nextLabel).toBe('Nächste Runde');
    act(s, 'back');
    expect(s.phase).toBe('revealed');
    act(s, 'next');
    act(s, 'next');
    expect(s.publicState()).toMatchObject({ phase: 'intro', round: { number: 1 } });
    act(s, 'back'); // zurück in die Reaktion der Proberunde
    expect(s.phase).toBe('reaction');
    act(s, 'next');

    for (const option of ['B', 'C', 'B', 'B'] as OptionKey[]) playRound(s, option, 1);
    act(s, 'next');
    castVotes(s, ['B']);
    act(s, 'next');
    expect(s.controlState().nextLabel).toBe('Reaktion zeigen');
    act(s, 'next');
    expect(s.phase).toBe('reaction');
    expect(s.controlState().nextLabel).toBe('Bilanz zeigen');
    act(s, 'next');
    expect(s.phase).toBe('final');
    expect(s.publicState().final?.path).toEqual(['B', 'C', 'B', 'B', 'B']);
    act(s, 'back');
    expect(s.phase).toBe('reaction');
  });

  it('mit showReactions: true, aber ohne Reaktions-Text wird die Phase übersprungen', () => {
    const r = raw();
    r.showReactions = true;
    delete r.rounds[1].options[1].reaction;
    const s = withPlayers(1, parseScenario(r));
    act(s, 'next');
    act(s, 'skipRound');
    act(s, 'next');
    castVotes(s, ['B']);
    act(s, 'next');
    expect(s.phase).toBe('revealed');
    expect(s.controlState().nextLabel).toBe('Nächste Runde');
    act(s, 'next');
    expect(s.publicState()).toMatchObject({ phase: 'intro', round: { number: 2 } });
    act(s, 'back');
    expect(s.phase).toBe('revealed');
  });

  it('Proberunde zählt nicht, Verlauf erst nach dem Schließen', () => {
    const s = withPlayers(1);
    act(s, 'next');
    act(s, 'next');
    castVotes(s, ['A']); // Z +5
    expect(s.publicState().kpis.find((k) => k.key === 'Z')?.value).toBe(50); // Abstimmung läuft noch
    expect(s.publicState().history).toHaveLength(1);
    act(s, 'next');
    const revealed = s.publicState();
    expect(revealed.phase).toBe('revealed');
    expect(revealed.kpis.find((k) => k.key === 'Z')).toMatchObject({ value: 55, delta: 5 });
    expect(revealed.history.map((h) => [h.label, h.practice])).toEqual([['Start', false], ['Probe', true]]);
    expect(revealed.reveal).toMatchObject({ option: 'A', after: { U: 50, P: 50, Z: 55 } });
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
    const reveal = s.publicState().reveal!;
    expect(reveal.delayed).toHaveLength(1);
    expect(reveal.delayed[0]).toMatchObject({ fromOption: 'A', fromRoundTitle: 'Angebot', effects: { Z: -10 } });
  });

  it('Gleichstand bleibt in closed, bis die Moderation per Override festlegt, dann direkt der Verlauf', () => {
    const s = withPlayers(4);
    act(s, 'next');
    act(s, 'next');
    castVotes(s, ['A', 'B', 'A', 'B']);
    act(s, 'next');
    expect(s.phase).toBe('closed');
    const v = s.publicState().votes!;
    expect(v).toEqual({ total: 4, counts: { A: 2, B: 2, C: 0 }, winner: null, tie: ['A', 'B'], overridden: false });
    expect(s.publicState()).toMatchObject({ reveal: null, history: [{ label: 'Start' }] });
    expect(s.controlState()).toMatchObject({ canNext: false, canOverride: true, nextLabel: 'Verlauf zeigen' });
    expect(s.controlState()).not.toHaveProperty('canRunoff');
    const r = s.action({ type: 'next' });
    expect(r.ok).toBe(false);
    expect(s.phase).toBe('closed');
    expect(s.action({ type: 'runoff' } as never).ok).toBe(false); // gibt es nicht mehr
    expect(s.phase).toBe('closed');
    expect(s.vote('d1', 'A').ok).toBe(false); // keine neue Abstimmung
    expect(s.action({ type: 'override', option: 'B' })).toEqual({ ok: true });
    expect(s.phase).toBe('revealed'); // ohne weiteren Klick
    expect(s.publicState()).toMatchObject({
      reveal: { option: 'B' },
      votes: { winner: 'B', tie: null, overridden: true, counts: { A: 2, B: 2, C: 0 } },
    });
    expect(s.controlState()).toMatchObject({ canNext: true, canOverride: false, nextLabel: 'Nächste Runde' });
  });

  it('Gleichstand zu dritt', () => {
    const s = withPlayers(3);
    act(s, 'next');
    act(s, 'next');
    castVotes(s, ['C', 'B', 'A']);
    act(s, 'next');
    expect(s.phase).toBe('closed');
    expect(s.publicState().votes?.tie).toEqual(['A', 'B', 'C']);
    expect(s.controlState().canNext).toBe(false);
  });

  it('keine Stimmen: kein Sieger, kein Gleichstand, bleibt in closed, Override führt in den Verlauf', () => {
    const s = withPlayers(1);
    act(s, 'next');
    act(s, 'next');
    act(s, 'next');
    expect(s.phase).toBe('closed');
    expect(s.publicState().votes).toMatchObject({ winner: null, tie: null });
    expect(s.controlState()).toMatchObject({ canNext: false, canOverride: true });
    expect(s.action({ type: 'override', option: 'C' })).toEqual({ ok: true });
    expect(s.publicState()).toMatchObject({ phase: 'revealed', reveal: { option: 'C' } });
  });

  it('Override während voting schließt die Abstimmung und zeigt sofort den Verlauf', () => {
    const s = withPlayers(2);
    act(s, 'next');
    act(s, 'next');
    castVotes(s, ['A', 'A']);
    expect(s.action({ type: 'override', option: 'C' })).toEqual({ ok: true });
    expect(s.phase).toBe('revealed');
    expect(s.publicState().votes).toMatchObject({ winner: 'C', tie: null, overridden: true, counts: { A: 2, C: 0 } });
    expect(s.publicState().reveal?.option).toBe('C');
    expect(s.publicState().history.map((h) => h.label)).toEqual(['Start', 'Probe']);
    expect(s.vote('d1', 'B').ok).toBe(false); // Abstimmung ist zu
    expect(s.action({ type: 'override', option: 'A' }).ok).toBe(false); // nicht im Verlauf
    act(s, 'next');
    expect(s.publicState()).toMatchObject({ phase: 'intro', round: { number: 1 } });
    // Runde 1: Gleichstand, dann festlegen
    act(s, 'next');
    castVotes(s, ['A', 'B']);
    act(s, 'next');
    expect(s.phase).toBe('closed');
    expect(s.action({ type: 'override', option: 'D' }).ok).toBe(false); // gibt es nicht
    expect(s.phase).toBe('closed');
    expect(s.action({ type: 'override', option: 'B' }).ok).toBe(true);
    expect(s.publicState()).toMatchObject({ phase: 'revealed', votes: { winner: 'B', tie: null, overridden: true } });
    expect(s.controlState()).toMatchObject({ canNext: true });
  });

  it('Zurück aus dem Verlauf öffnet die Abstimmung wieder, Stimmen bleiben, die Wirkung verschwindet', () => {
    const s = withPlayers(3);
    act(s, 'next');
    act(s, 'next');
    castVotes(s, ['A', 'A', 'B']);
    act(s, 'next');
    expect(s.publicState()).toMatchObject({ phase: 'revealed', reveal: { option: 'A' } });
    expect(s.publicState().kpis.find((k) => k.key === 'Z')?.value).toBe(55);
    act(s, 'back');
    const st = s.publicState();
    expect(st.phase).toBe('voting');
    expect(st.votes).toEqual({ total: 3, counts: { A: 2, B: 1, C: 0 }, winner: null, tie: null, overridden: false });
    expect(st.reveal).toBeNull();
    expect(st.history.map((h) => h.label)).toEqual(['Start']);
    expect(st.kpis.map((k) => k.value)).toEqual([50, 50, 50]);
    expect(s.meState('d1').vote).toBe('A');
    expect(s.controlState()).toMatchObject({ canOverride: true, nextLabel: 'Abstimmung schließen' });
    // Stimmen ändern und neu schließen: jetzt Gleichstand
    expect(s.vote('d1', 'C').ok).toBe(true);
    act(s, 'next');
    expect(s.publicState()).toMatchObject({ phase: 'closed', votes: { winner: null, tie: ['A', 'B', 'C'] } });
    act(s, 'back'); // aus closed ebenfalls zurück in die Abstimmung
    expect(s.phase).toBe('voting');
    // Override, dann Zurück: auch die Festlegung wird aufgehoben
    expect(s.action({ type: 'override', option: 'C' }).ok).toBe(true);
    expect(s.phase).toBe('revealed');
    act(s, 'back');
    expect(s.publicState()).toMatchObject({ phase: 'voting', reveal: null, votes: { winner: null, overridden: false, total: 3 } });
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
    expect(f.decisions.map((d) => d.label)).toEqual(['Lösung in 2 Wochen versprechen', null, null, 'Mandant im Rampenlicht', null]);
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
    playRound(s, 'A', 2); // Probe bis zum Verlauf, dann intro Runde 1
    expect(s.publicState().round?.number).toBe(1);
    act(s, 'back'); // zurück in den Verlauf der Proberunde
    expect(s.phase).toBe('revealed');
    expect(s.publicState().round?.practice).toBe(true);
    expect(s.publicState().history).toHaveLength(2);
    act(s, 'back'); // Abstimmung wieder offen, Stimmen bleiben
    expect(s.phase).toBe('voting');
    expect(s.publicState().history).toHaveLength(1);
    expect(s.publicState().votes?.total).toBe(2);
    expect(s.meState('d1').vote).toBe('A');
    expect(s.vote('d1', 'B').ok).toBe(true);
    act(s, 'back');
    expect(s.phase).toBe('intro');
    expect(s.vote('d2', 'B').ok).toBe(false);
    act(s, 'next');
    expect(s.publicState().votes?.counts).toEqual({ A: 1, B: 1, C: 0 });
    // Übersprungene Runde: Zurück macht das Überspringen rückgängig
    act(s, 'skipRound');
    expect(s.publicState().round?.number).toBe(1);
    act(s, 'back');
    expect(s.phase).toBe('voting');
    expect(s.publicState().round?.practice).toBe(true);
    expect(s.publicState().votes?.total).toBe(2);
    expect(s.vote('d1', 'A').ok).toBe(true); // Gleichstand A:B auflösen
    // aus final zurück zur letzten Runde
    act(s, 'next'); // Verlauf der Proberunde
    act(s, 'next'); // intro Runde 1
    for (const o of ['B', 'C', 'B', 'B'] as OptionKey[]) playRound(s, o, 2);
    act(s, 'next');
    castVotes(s, ['B', 'B']);
    act(s, 'next');
    act(s, 'next');
    expect(s.phase).toBe('final');
    act(s, 'back');
    expect(s.phase).toBe('revealed');
    expect(s.publicState().round?.number).toBe(5);
    expect(s.publicState().history).toHaveLength(7);
    act(s, 'next');
    expect(s.phase).toBe('final');
  });

  it('Reset mit neuem Code wirft alle Geräte hinaus', () => {
    const s = withPlayers(3);
    act(s, 'next');
    act(s, 'next');
    castVotes(s, ['A', 'B', 'C']);
    const old = s.code;
    expect(s.action({ type: 'reset', newCode: true })).toEqual({ ok: true });
    expect(s.code).not.toBe(old);
    expect(s.code).toMatch(new RegExp(`^[${CODE_ALPHABET}]{4}$`));
    expect(s.publicState()).toMatchObject({ phase: 'lobby', playerCount: 0, votes: null, round: null });
    expect(s.meState('d1')).toEqual({ joined: false, name: null, number: null, vote: null });
    expect(s.controlState().players).toEqual([]);
    const r = raw();
    r.meta.title = 'Neu';
    s.reset(true, parseScenario(r));
    expect(s.publicState().title).toBe('Neu');
    expect(s.join('x', 'Neu').ok).toBe(true);
    expect(s.meState('x').number).toBe(1);
    expect(s.action({ type: 'reset' } as never).ok).toBe(false); // newCode fehlt
  });

  it('Reset ohne neuen Code behält Code und Geräte, Stimmen und Ergebnisse sind weg', () => {
    const s = withPlayers(3);
    act(s, 'next');
    playRound(s, 'A', 3); // Probe
    act(s, 'next');
    castVotes(s, ['A', 'B', 'B']);
    act(s, 'next');
    const code = s.code;
    expect(s.action({ type: 'reset', newCode: false })).toEqual({ ok: true });
    expect(s.code).toBe(code);
    expect(s.publicState()).toMatchObject({ phase: 'lobby', playerCount: 3, round: null, votes: null, reveal: null, final: null });
    expect(s.publicState().history.map((h) => h.label)).toEqual(['Start']);
    expect(s.meState('d2')).toEqual({ joined: true, name: 'Name2', number: 2, vote: null });
    expect(s.controlState().players).toEqual([
      { number: 1, name: 'Name1' },
      { number: 2, name: 'Name2' },
      { number: 3, name: 'Name3' },
    ]);
    // neues Spiel mit denselben Geräten, Stimmen beginnen leer
    act(s, 'next');
    act(s, 'next');
    expect(s.publicState().votes).toMatchObject({ total: 0, winner: null });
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
    expect(s.vote('d1', 'D').ok).toBe(false); // Proberunde hat nur A bis C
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
    playRound(s, 'A', 3);
    playRound(s, 'A', 3); // Runde 1 A
    act(s, 'next');
    castVotes(s, ['C', 'C', 'B']);
    const copy = Session.fromJSON(sc, JSON.parse(JSON.stringify(s)), ParticipantArchive.fromJSON(JSON.parse(JSON.stringify(s.archive))));
    expect(copy.publicState()).toEqual(s.publicState());
    expect(copy.controlState()).toEqual(s.controlState());
    expect(copy.meState('d2')).toEqual(s.meState('d2'));
    act(copy, 'next');
    expect(copy.publicState()).toMatchObject({ phase: 'revealed', reveal: { option: 'C' } });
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
});
