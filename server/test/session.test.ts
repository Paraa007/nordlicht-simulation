import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { maxMessagesAt, parseScenario, shieldTotals, type OptionKey, type PhishingConfig, type Phase, type Scenario } from '@nordlicht/shared';
import { legacyRaw } from '../../shared/test/legacy.js';
import { ARCHIVE_MAX, ParticipantArchive } from '../src/archive.js';
import { CODE_ALPHABET, GAME_MSGS_PER_SEC, MAX_DEVICES, Session } from '../src/session.js';

// Ablauf der Mission (content/scenario.json, R5 abgeschaltet):
// 0 Probe (media, voting, revealed) · 1 R1 · 2 R2 · 3 Spiel 1 (tap) · 4 R3 (Hinweise) · 5 Spiel 2 (phishing) · 6 R4 · 7 R6 (Hinweise)

const scenarioPath = fileURLToPath(new URL('../../content/scenario.json', import.meta.url));
const raw = () => JSON.parse(readFileSync(scenarioPath, 'utf8'));
const scenario = (): Scenario => parseScenario(raw());
function variant(change: (r: any) => void): Scenario {
  const r = raw();
  change(r);
  return parseScenario(r);
}
const legacy = (change: (r: any) => void = () => {}): Scenario => {
  const r = legacyRaw();
  change(r);
  return parseScenario(r);
};

const T0 = 1_800_000_000_000;
beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
});
afterEach(() => {
  vi.useRealTimers();
});

function act(s: Session, type: 'next' | 'back' | 'skipRound' | 'clearParticipants') {
  const r = s.action({ type });
  expect(r, `${type} in ${s.phase}`).toEqual({ ok: true });
}

/** Weiter, bis die Phase erreicht ist (höchstens 10 Schritte). */
function nextUntil(s: Session, phase: Phase) {
  for (let i = 0; i < 10 && s.phase !== phase; i++) act(s, 'next');
  expect(s.phase).toBe(phase);
}

function withPlayers(n: number, sc = scenario()): Session {
  const s = new Session(sc);
  for (let i = 1; i <= n; i++) expect(s.join(`d${i}`, `Name${i}`).ok).toBe(true);
  return s;
}

function castVotes(s: Session, votes: OptionKey[]) {
  votes.forEach((o, i) => expect(s.vote(`d${i + 1}`, o)).toEqual({ ok: true }));
}

/** Eine Abstimmungsrunde ab ihrer ersten Phase spielen und verlassen. */
function playVote(s: Session, votes: OptionKey[]) {
  const index = s.publicState().round!.index;
  nextUntil(s, 'voting');
  castVotes(s, votes);
  act(s, 'next');
  expect(s.phase).toBe('revealed');
  while (s.publicState().round?.index === index) act(s, 'next');
}

const kpis = (s: Session) => Object.fromEntries(s.publicState().kpis.map((k) => [k.key, k.value]));
const labels = (s: Session) => s.publicState().history.map((h) => h.label);

/** Spiel 1 ab game_intro starten, jedes Gerät meldet `each` Taps nach 5 s, dann auswerten. */
function playTap(s: Session, n: number, each: number) {
  expect(s.phase).toBe('game_intro');
  act(s, 'next');
  const g = s.publicState().game!;
  vi.setSystemTime(g.startsAt! + 5000);
  for (let i = 1; i <= n; i++) s.taps(`d${i}`, { taps: each });
  act(s, 'next');
  expect(s.phase).toBe('game_result');
}

/** Phishing-Welle aus der Datei; die Tests rechnen mit ihren Zahlen, damit sich die Vorgaben nachstellen lassen. */
const PH = scenario().rounds.flatMap((r) => (r.type === 'game' && r.game.kind === 'phishing' ? [r.game] : []))[0] as PhishingConfig;
const R = PH.redCount;
/** Gültiger, vollständiger Lauf: closed rote abgewehrt (je 500 ms), Rest durchgekommen (je kürzeste Flugzeit). */
const run = (closed: number, extraMs = 0) => ({ totalMs: closed * 500 + (R - closed) * PH.redFlightMinMs + extraMs, closed, leaked: R - closed, greenTapped: 0 });

describe('Ablauf der Mission', () => {
  it('spielt alle Phasen mit B überall und beiden Spielen erfolgreich bis zur Bilanz', () => {
    const s = withPlayers(3);
    expect(s.code).toMatch(new RegExp(`^[${CODE_ALPHABET}]{4}$`));
    const c0 = s.controlState();
    expect(c0).toMatchObject({ nextLabel: 'Nachricht zeigen', nextHint: null, stepIndex: -1, canSkip: false, canBack: false });
    expect(c0.steps.map((st) => st.label)).toEqual(['Probe', 'Runde 1', 'Runde 2', 'Spiel 1', 'Runde 3', 'Spiel 2', 'Runde 4', 'Runde 5']);
    expect(s.publicState()).toMatchObject({ phase: 'lobby', round: null, game: null, media: null, votes: null, playerCount: 3, hasPractice: true, mediaPlay: { playing: false, token: 0 } });

    // Proberunde: media → voting → revealed (ohne situation kein intro)
    act(s, 'next');
    expect(s.publicState()).toMatchObject({ phase: 'media', round: { index: 0, number: null, practice: true, hasMedia: true, situation: null }, media: { kind: 'teams' }, votes: null });
    expect(s.controlState()).toMatchObject({ nextLabel: 'Frage zeigen', nextHint: 'öffnet zugleich die Abstimmung', stepIndex: 0, media: { kind: 'teams', label: 'Nachricht', src: null, canPlay: true } });
    playVote(s, ['A', 'A', 'A']);
    expect(labels(s)).toEqual(['Start', 'Probe']);
    expect(kpis(s)).toEqual({ U: 50, P: 50, Z: 50 }); // Probe zählt nicht

    // R1: media (Video) → intro → voting → revealed → resolution
    expect(s.publicState()).toMatchObject({ phase: 'media', media: { kind: 'video' }, round: { number: 1, total: 5 } });
    expect(s.controlState().nextLabel).toBe('Szenario zeigen');
    act(s, 'next');
    expect(s.publicState()).toMatchObject({ phase: 'intro', media: null, votes: null });
    expect(s.controlState().media).toMatchObject({ kind: 'video', canPlay: false });
    act(s, 'next');
    castVotes(s, ['B', 'B', 'B']);
    expect(s.controlState().nextLabel).toBe('Abstimmung schließen');
    act(s, 'next');
    expect(s.publicState()).toMatchObject({ phase: 'revealed', resolution: null, reveal: { effects: { U: 5, P: 0, Z: 10 } } });
    expect(s.controlState().nextLabel).toBe('Auflösung zeigen');
    act(s, 'next');
    const res = s.publicState();
    expect(res.phase).toBe('resolution');
    expect(res.resolution?.text).toBeTruthy();
    expect(res.reveal).not.toBeNull();
    expect(res.votes?.total).toBe(3);
    expect(kpis(s)).toEqual({ U: 55, P: 50, Z: 60 });
    expect(s.meState('d1').vote).toBe('B');

    // R2: Auflösung nur mit Ständen
    act(s, 'next');
    playVote(s, ['B', 'B', 'B']);
    expect(kpis(s)).toEqual({ U: 60, P: 55, Z: 65 });

    // Spiel 1
    expect(s.publicState()).toMatchObject({ phase: 'game_intro', round: null, game: { number: 1, total: 2, kind: 'tap', participants: 3, target: 90, startsAt: null, result: null } });
    expect(s.publicState().game!.texts.intro).not.toContain('[Ziel]');
    expect(s.controlState()).toMatchObject({ nextLabel: 'Spiel starten', stepIndex: 3, game: { participants: 3, target: 90, value: 0 } });
    expect(s.meState('d1').game).toBeNull();
    playTap(s, 3, 30);
    const tap = s.publicState().game!.result!;
    expect(tap).toMatchObject({ success: true, value: 90, target: 90, effects: { U: 0, P: 0, Z: 5 } });
    expect(tap.top.map((t) => t.number)).toEqual([1, 2, 3]);
    expect(labels(s)).toEqual(['Start', 'Probe', 'Runde 1', 'Runde 2', 'Spiel 1']);
    expect(kpis(s)).toEqual({ U: 60, P: 55, Z: 70 });
    expect(s.meState('d2').game).toEqual({ kind: 'tap', playing: true, taps: 30, rank: 2 });

    // R3 mit Rollenhinweisen
    act(s, 'next');
    expect(s.publicState().round).toMatchObject({ hasHints: true, month: 'Mai' });
    const me = s.meState('d1');
    expect(me.hint).not.toBeNull();
    playVote(s, ['B', 'B', 'B']);
    expect(kpis(s)).toEqual({ U: 65, P: 60, Z: 75 });

    // Spiel 2: alle drei wehren alle roten Meldungen ab
    const drei = shieldTotals(PH, 3);
    expect(s.publicState().game).toMatchObject({ kind: 'phishing', participants: 3, target: drei.needed, redTotal: 3 * R });
    act(s, 'next');
    const g = s.publicState().game!;
    vi.setSystemTime(g.startsAt! + 10_000);
    for (let i = 1; i <= 3; i++) expect(s.phishDone(`d${i}`, run(R, i * 100), Date.now()).ack).toEqual({ ok: true });
    expect(s.gameAllDone()).toBe(true);
    expect(s.finishGame()).toBe(true);
    const ph = s.publicState().game!.result!;
    expect(ph).toMatchObject({ success: true, value: 3 * R, missed: 0, redTotal: 3 * R, target: drei.needed, effects: { P: 5, Z: 5 } });
    expect(ph.top.map((t) => t.number)).toEqual([1, 2, 3]);
    expect(s.meState('d3').game).toMatchObject({ kind: 'phishing', done: true, ranked: true, rank: 3, totalMs: R * 500 + 300 });
    expect(kpis(s)).toEqual({ U: 65, P: 65, Z: 80 });

    // R4 und R6
    act(s, 'next');
    playVote(s, ['B', 'B', 'B']);
    expect(s.publicState()).toMatchObject({ phase: 'media', media: { kind: 'video' }, round: { number: 5, hasHints: true } });
    playVote(s, ['B', 'B', 'B']);

    const fin = s.publicState();
    expect(fin.phase).toBe('final');
    expect(fin.media).toMatchObject({ kind: 'video' });
    expect(fin.final).toMatchObject({ values: { U: 70, P: 80, Z: 90 }, ending: null, headline: { kpi: 'Z' } });
    expect(fin.final!.rounds.map((r) => r.number)).toEqual([1, 2, 3, 4, 5]);
    expect(fin.final!.games.map((x) => [x.number, x.skipped, x.winner?.number])).toEqual([[1, false, 1], [2, false, 1]]);
    expect(labels(s)).toEqual(['Start', 'Probe', 'Runde 1', 'Runde 2', 'Spiel 1', 'Runde 3', 'Spiel 2', 'Runde 4', 'Runde 5']);
    expect(s.controlState()).toMatchObject({ canNext: false, stepIndex: 8, media: { canPlay: true } });
    expect(s.action({ type: 'next' }).ok).toBe(false);
  });

  it('back und skipRound in allen Phasen nach der Tabelle', () => {
    const s = withPlayers(2);
    act(s, 'next'); // Probe media
    act(s, 'back');
    expect(s.phase).toBe('lobby');
    expect(s.action({ type: 'back' })).toEqual({ ok: false, error: 'Weiter zurück geht es nicht' });
    expect(s.action({ type: 'skipRound' }).ok).toBe(false);
    act(s, 'next');
    playVote(s, ['A', 'C']); // Probe
    // R1 media → back → Probe in revealed (Verlassens-Phase)
    act(s, 'back');
    expect(s.publicState()).toMatchObject({ phase: 'revealed', round: { index: 0 } });
    act(s, 'next');
    nextUntil(s, 'voting');
    castVotes(s, ['A', 'A']);
    act(s, 'back');
    expect(s.phase).toBe('intro');
    act(s, 'back');
    expect(s.phase).toBe('media');
    nextUntil(s, 'revealed');
    expect(kpis(s)).toEqual({ U: 60, P: 60, Z: 45 });
    act(s, 'back'); // revealed → voting, Wirkung verschwindet, Stimmen bleiben
    expect(s.phase).toBe('voting');
    expect(kpis(s)).toEqual({ U: 50, P: 50, Z: 50 });
    expect(s.publicState().votes?.total).toBe(2);
    nextUntil(s, 'resolution');
    act(s, 'back');
    expect(s.phase).toBe('revealed');
    act(s, 'skipRound'); // aus revealed: Wirkung verschwindet
    expect(s.publicState().round?.index).toBe(2);
    expect(kpis(s)).toEqual({ U: 50, P: 50, Z: 50 });
    act(s, 'back'); // Überspringen rückgängig: zurück in revealed mit Wirkung
    expect(s.phase).toBe('revealed');
    expect(kpis(s)).toEqual({ U: 60, P: 60, Z: 45 });
    act(s, 'skipRound');
    act(s, 'skipRound'); // R2 aus media
    expect(s.phase).toBe('game_intro');
    // Spiel überspringen aus game_live
    act(s, 'next');
    act(s, 'skipRound');
    expect(s.publicState().round?.index).toBe(4);
    act(s, 'back'); // zurück in die Spielrunde: ohne Ergebnis wieder game_intro
    expect(s.phase).toBe('game_intro');
    expect(s.publicState().game?.startsAt).toBeNull();
    nextUntil(s, 'game_result');
    act(s, 'next'); // R3 media
    act(s, 'back'); // zurück: game_result, Ergebnis bleibt
    expect(s.phase).toBe('game_result');
    expect(s.publicState().game?.result).not.toBeNull();
    act(s, 'skipRound'); // aus game_result: Wirkung weg, Spieldaten weg
    act(s, 'back');
    expect(s.phase).toBe('game_intro');
    // bis zum Ende überspringen, final → back
    for (let i = 0; i < 5; i++) act(s, 'skipRound');
    expect(s.phase).toBe('final');
    const fin = s.publicState().final!;
    expect(fin.games.map((x) => x.skipped)).toEqual([true, true]);
    expect(fin.rounds.map((x) => x.skipped)).toEqual([true, true, true, true, true]);
    act(s, 'back');
    expect(s.publicState().round?.index).toBe(7);
    expect(s.phase).toBe('media'); // dort übersprungen
  });

  it('Spiel 1: Ziel, Plausibilität, Countdown, back aus game_result, Misserfolg', () => {
    const s = withPlayers(12);
    act(s, 'next');
    act(s, 'skipRound');
    act(s, 'skipRound');
    act(s, 'skipRound');
    expect(s.publicState().game).toMatchObject({ target: 360, participants: 12 });
    act(s, 'next');
    const g = s.publicState().game!;
    expect(g.startsAt).toBe(T0 + 3000);
    expect(g.endsAt).toBe(T0 + 23000);
    expect(s.controlState()).toMatchObject({ nextLabel: 'Spiel beenden', nextHint: 'beendet das Spiel vorzeitig und wertet aus' });
    expect(s.gameDeadline()).toBe(T0 + 24000);
    // im Countdown zählt nichts
    expect(s.taps('d1', { taps: 5 })).toBe(false);
    vi.setSystemTime(T0 + 4000); // 1 s Spielzeit: höchstens 25
    expect(s.taps('d1', { taps: 100 })).toBe(true);
    expect(s.gameLive()!.value).toBe(25);
    // unplausible und kaputte Werte
    for (const bad of [{ taps: -1 }, { taps: 1.5 }, { taps: '30' }, null, 7, { taps: 1e12 }, {}]) expect(s.taps('d2', bad)).toBe(false);
    expect(s.taps('fremd', { taps: 3 })).toBe(false);
    expect(s.taps('d1', { taps: 10 })).toBe(false); // sinkt nie
    // mehr als 10 Meldungen pro Sekunde werden ignoriert
    vi.setSystemTime(T0 + 13000);
    let accepted = 0;
    for (let i = 1; i <= 15; i++) if (s.taps('d3', { taps: i })) accepted++;
    expect(accepted).toBe(GAME_MSGS_PER_SEC);
    // Beitritt während des Spiels: spielt nicht mit
    expect(s.join('spaet', 'Spät').ok).toBe(true);
    expect(s.meState('spaet').game).toEqual({ kind: 'tap', playing: false, taps: 0, rank: null });
    expect(s.taps('spaet', { taps: 5 })).toBe(false);
    expect(s.gameLive()).toMatchObject({ participants: 12, target: 360 });
    expect(s.meState('d1')).toMatchObject({ group: expect.any(Number), game: { kind: 'tap', playing: true, taps: 25, rank: null } });
    act(s, 'next');
    const r = s.publicState().game!.result!;
    expect(r).toMatchObject({ success: false, value: 35, target: 360, effects: { U: -5, P: 0, Z: 0 } });
    expect(r.message).toContain('35');
    expect(r.message).toContain('360');
    expect(kpis(s).U).toBe(45);
    expect(s.meState('d1').game).toMatchObject({ rank: 1 });
    // back aus game_result: alles weg, neuer Start mit neuer Teilnehmerzahl
    act(s, 'back');
    expect(s.publicState()).toMatchObject({ phase: 'game_intro', game: { participants: 13, target: 390, result: null } });
    expect(kpis(s).U).toBe(50);
    expect(labels(s)).not.toContain('Spiel 1');
    act(s, 'next');
    act(s, 'next'); // next im Countdown: sofort ausgewertet mit Stand 0
    expect(s.publicState().game!.result).toMatchObject({ success: false, value: 0, participants: 13 });
    // back aus game_live verwirft das Spiel
    act(s, 'back');
    act(s, 'next');
    act(s, 'back');
    expect(s.publicState().game).toMatchObject({ startsAt: null, result: null });
  });

  it('0 Teilnehmende: Spiel 1 verfehlt mit Ziel 30, Spiel 2 bricht mit redTotal 0', () => {
    const s = new Session(scenario());
    act(s, 'next');
    for (let i = 0; i < 3; i++) act(s, 'skipRound');
    act(s, 'next');
    expect(s.publicState().game).toMatchObject({ participants: 0, target: 30 });
    act(s, 'next');
    expect(s.publicState().game!.result).toMatchObject({ success: false, value: 0, target: 30, top: [], effects: { U: -5 } });
    act(s, 'next');
    act(s, 'skipRound');
    act(s, 'next');
    expect(s.gameAllDone()).toBe(false); // ohne Teilnehmende nie "alle fertig"
    act(s, 'next');
    const r = s.publicState().game!.result!;
    expect(r).toMatchObject({ success: false, redTotal: 0, value: 0, missed: 0, effects: { P: -5, Z: -5 } });
    expect(r.target === 0).toBe(true); // shieldTotals liefert hier -0, in JSON wird daraus 0
  });

  it('Spiel 2: Zwischenstände, Läufe, Rangliste nur vollständig und plausibel, Fehler nach Spielende', () => {
    const s = withPlayers(4);
    act(s, 'next');
    for (let i = 0; i < 5; i++) act(s, 'skipRound');
    expect(s.publicState().game?.kind).toBe('phishing');
    expect(s.phishDone('d1', run(R)).ack).toEqual({ ok: false, error: 'Gerade läuft keine Phishing-Welle' });
    act(s, 'next');
    const start = s.publicState().game!.startsAt!;
    vi.setSystemTime(start + 2000);
    const moeglich = maxMessagesAt(PH, 2000); // so viele Meldungen kann ein Gerät nach 2 s gesehen haben
    expect(moeglich).toBeGreaterThan(2);
    expect(moeglich).toBeLessThan(R);
    expect(s.phish('d1', { closed: moeglich - 1, leaked: 1 })).toBe(true);
    expect(s.phish('d1', { closed: moeglich + 1, leaked: 0 })).toBe(false); // mehr als möglich
    expect(s.phish('d1', { closed: moeglich - 2, leaked: 0 })).toBe(false); // sinkt nie
    expect(s.phish('d2', { closed: -1, leaked: 0 })).toBe(false);
    expect(s.phish('d2', 'x')).toBe(false);
    expect(s.gameLive()).toMatchObject({ value: moeglich - 1, leaked: 1, done: 0 });
    vi.setSystemTime(start + 12_000);
    // d1 vollständig und plausibel, d2 unvollständig, d3 zu schnell, d4 ungültig
    expect(s.phishDone('d1', run(R - 1)).ack).toEqual({ ok: true });
    expect(s.phishDone('d1', run(R)).ack).toEqual({ ok: true }); // zweites Senden ändert nichts
    expect(s.phishDone('d2', { totalMs: 3000, closed: 6, leaked: 0, greenTapped: 0 }).ack).toEqual({ ok: true });
    expect(s.phishDone('d3', { totalMs: 500, closed: R, leaked: 0, greenTapped: 0 }).ack).toEqual({ ok: true });
    expect(s.phishDone('d4', { totalMs: 10, closed: 0, leaked: R, greenTapped: 0 }).ack).toEqual({ ok: false, error: 'Ungültiges Ergebnis' });
    expect(s.phishDone('d4', 'kaputt').ack).toEqual({ ok: false, error: 'Ungültiges Ergebnis' });
    expect(s.phishDone('fremd', run(R)).ack).toMatchObject({ ok: false });
    expect(s.gameLive()).toMatchObject({ value: R - 1 + 6 + R, done: 3 });
    expect(s.meState('d3').game).toMatchObject({ done: true, ranked: false, rank: null });
    expect(s.controlState().game!.top.map((t) => t.number)).toEqual([1]);
    expect(s.gameAllDone()).toBe(false);
    act(s, 'next');
    const r = s.publicState().game!.result!;
    const value = R - 1 + 6 + R;
    expect(r).toMatchObject({ value, redTotal: 4 * R, target: shieldTotals(PH, 4).needed, missed: 4 * R - value, success: false });
    expect(r.top.map((t) => t.number)).toEqual([1]);
    expect(r.message).toContain(String(4 * R - value));
    expect(s.meState('d1').game).toMatchObject({ ranked: true, rank: 1, closed: R - 1, leaked: 1 });
    expect(s.meState('d2').game).toMatchObject({ ranked: false, rank: null });
    expect(s.phishDone('d4', run(R)).ack).toEqual({ ok: false, error: 'Das Spiel ist schon ausgewertet' });
    act(s, 'next');
    expect(s.phishDone('d4', run(R)).ack).toEqual({ ok: false, error: 'Das Spiel ist schon ausgewertet' });
  });

  it('Spiel 2 endet, wenn alle fertig sind; Meldungen nach endsAt + graceMs zählen nicht', () => {
    const s = withPlayers(2);
    act(s, 'next');
    for (let i = 0; i < 5; i++) act(s, 'skipRound');
    act(s, 'next');
    const { startsAt, endsAt } = s.publicState().game!;
    vi.setSystemTime(startsAt! + 9000);
    expect(s.phishDone('d1', run(R)).ack).toEqual({ ok: true });
    expect(s.gameAllDone()).toBe(false);
    vi.setSystemTime(endsAt! + 1001);
    expect(s.phishDone('d2', run(R)).ack).toEqual({ ok: false, error: 'Das Spiel ist schon ausgewertet' });
    expect(s.phish('d2', { closed: 1, leaked: 0 })).toBe(false);
    vi.setSystemTime(startsAt! + 9500);
    expect(s.phishDone('d2', run(R)).allDone).toBe(true);
  });

  it('Medien: play und stop nur in media und final, Phasenwechsel hält an, token zählt weiter', () => {
    const s = withPlayers(1);
    expect(s.action({ type: 'media', cmd: 'play' })).toEqual({ ok: false, error: 'Gerade gibt es kein Medium zum Abspielen' });
    act(s, 'next');
    expect(s.action({ type: 'media', cmd: 'play' })).toEqual({ ok: true });
    expect(s.publicState().mediaPlay).toEqual({ playing: true, token: 1 });
    expect(s.controlState().media?.playing).toBe(true);
    expect(s.action({ type: 'media', cmd: 'play' }).ok).toBe(true);
    expect(s.publicState().mediaPlay).toEqual({ playing: true, token: 2 });
    expect(s.action({ type: 'media', cmd: 'stop' }).ok).toBe(true);
    expect(s.publicState().mediaPlay).toEqual({ playing: false, token: 2 });
    expect(s.action({ type: 'media', cmd: 'laut' } as never).ok).toBe(false);
    s.action({ type: 'media', cmd: 'play' });
    act(s, 'next'); // voting
    expect(s.publicState().mediaPlay).toEqual({ playing: false, token: 3 });
    expect(s.action({ type: 'media', cmd: 'play' }).ok).toBe(false);
    act(s, 'back');
    s.action({ type: 'media', cmd: 'play' });
    s.reset(false);
    expect(s.publicState().mediaPlay).toEqual({ playing: false, token: 4 });
  });

  it('Rollengruppen: gleich verteilt, stabil bei Namensänderung und Reset ohne neuen Code, Hinweise nur in media, intro, voting', () => {
    const s = withPlayers(10);
    expect(s.controlState().groups.slice().sort()).toEqual([3, 3, 4]);
    const g1 = s.meState('d1').group;
    s.join('d1', 'Anders');
    expect(s.meState('d1').group).toBe(g1);
    s.reset(false);
    expect(s.meState('d1').group).toBe(g1);
    expect(s.controlState().players.find((p) => p.number === 1)?.group).toBe(g1);
    // R3 hat Hinweise
    act(s, 'next');
    for (let i = 0; i < 4; i++) act(s, 'skipRound');
    expect(s.publicState().round?.hasHints).toBe(true);
    const seen = new Set<string>();
    for (const phase of ['media', 'intro', 'voting'] as const) {
      expect(s.phase).toBe(phase);
      for (let i = 1; i <= 10; i++) {
        const me = s.meState(`d${i}`);
        expect(me.hint).not.toBeNull();
        seen.add(`${me.group}:${me.hint!.label}`);
      }
      act(s, 'next');
    }
    expect(new Set([...seen].map((x) => x.split(':')[0])).size).toBe(3);
    expect(s.meState('d1').hint).toBeNull(); // revealed
    expect(JSON.stringify(s.publicState())).not.toContain(s.meState('d1').group !== null ? 'hints' : '');
    s.reset(true);
    expect(s.meState('d1')).toMatchObject({ joined: false, group: null, hint: null, game: null });
  });

  it('Speichern und Laden: Gruppen, Spielstand in game_live, Ergebnis; alte Stände ohne Gruppe', () => {
    const sc = scenario();
    const s = withPlayers(3, sc);
    act(s, 'next');
    for (let i = 0; i < 3; i++) act(s, 'skipRound');
    act(s, 'next');
    vi.setSystemTime(s.publicState().game!.startsAt! + 2000);
    s.taps('d1', { taps: 20 });
    const saved = JSON.parse(JSON.stringify(s));
    expect(saved.v).toBe(2);
    expect(saved.rounds[3].game).toMatchObject({ participants: ['d1', 'd2', 'd3'], taps: { d1: 20, d2: 0, d3: 0 }, result: null });
    const copy = Session.fromJSON(sc, saved, ParticipantArchive.fromJSON(JSON.parse(JSON.stringify(s.archive))));
    expect(copy.publicState()).toEqual(s.publicState());
    expect(copy.controlState()).toEqual(s.controlState());
    expect(copy.meState('d1')).toEqual(s.meState('d1'));
    expect(copy.gameDeadline()).toBe(s.gameDeadline());
    expect(copy.finishGame()).toBe(true);
    expect(copy.publicState().game!.result).toMatchObject({ value: 20 });
    // game_result ohne Ergebnis wird beim Laden ausgewertet, game_live ohne Spiel wird game_intro
    const noResult = JSON.parse(JSON.stringify(copy));
    noResult.rounds[3].game.result = null;
    expect(Session.fromJSON(sc, noResult).publicState().game!.result).toMatchObject({ value: 20 });
    const noGame = JSON.parse(JSON.stringify(s));
    noGame.rounds[3].game = null;
    expect(Session.fromJSON(sc, noGame).phase).toBe('game_intro');
    // ältere Stände ohne Gruppe bekommen eine
    const older = JSON.parse(JSON.stringify(s));
    for (const p of older.players) delete p.group;
    older.v = 1;
    expect(Session.fromJSON(sc, older).controlState().groups.slice().sort()).toEqual([1, 1, 1]);
    // unpassende Stände
    expect(() => Session.fromJSON(sc, { v: 1 })).toThrow();
    const broken = JSON.parse(JSON.stringify(s));
    broken.rounds.pop();
    expect(() => Session.fromJSON(sc, broken)).toThrow(/Runden/);
    const wrongPhase = { ...JSON.parse(JSON.stringify(s)), phase: 'voting' };
    expect(() => Session.fromJSON(sc, wrongPhase)).toThrow(/Phase/);
    const before = { ...JSON.parse(JSON.stringify(s)), rounds: saved.rounds.slice(0, 6) };
    expect(() => Session.fromJSON(sc, before)).toThrow(/Runden/); // Stand vor dem Umbau
  });

  it('Reset im Spiel räumt die Spieldaten weg', () => {
    const s = withPlayers(2);
    act(s, 'next');
    for (let i = 0; i < 3; i++) act(s, 'skipRound');
    act(s, 'next');
    expect(s.action({ type: 'reset', newCode: false }).ok).toBe(true);
    expect(s.phase).toBe('lobby');
    expect(s.gameDeadline()).toBeNull();
    expect(JSON.parse(JSON.stringify(s)).rounds.every((r: { game: unknown }) => r.game === null)).toBe(true);
  });
});

describe('Mechanik mit festen Testdaten (Spätfolgen, Reaktionen, Proberunde aus)', () => {
  it('Spätfolge wirkt mit dem Anteil der auslösenden Option, Reaktion nur mit showReactions', () => {
    const s = withPlayers(2, legacy((r) => (r.showReactions = true)));
    act(s, 'next');
    expect(s.publicState().round?.number).toBe(1); // Proberunde aus
    nextUntil(s, 'voting');
    castVotes(s, ['A', 'B']);
    act(s, 'next');
    // Runde 1 der Testdaten hat keine Reaktionstexte: nach dem Verlauf geht es direkt weiter
    act(s, 'next');
    expect(s.publicState().round?.index).toBe(2);
    while (s.publicState().round?.index !== 3) act(s, 'next');
    nextUntil(s, 'revealed');
    const delayed = s.publicState().reveal!.delayed;
    expect(delayed.map((d) => [d.fromOption, d.percent])).toEqual([['A', 50]]);
    expect(delayed[0]!.effects).toEqual({ Z: -5 });
  });

  it('Proberunde abgeschaltet: Zurück aus Runde 1 führt in die Lobby, gespeicherter Stand in der Proberunde wird abgelehnt', () => {
    const on = variant((r) => (r.practiceRound = true));
    const off = variant((r) => (r.practiceRound = false));
    const s = withPlayers(1, off);
    act(s, 'next');
    expect(s.publicState()).toMatchObject({ hasPractice: false, round: { index: 1 } });
    expect(s.controlState().steps[0]!.label).toBe('Runde 1');
    act(s, 'back');
    expect(s.phase).toBe('lobby');
    const t = withPlayers(1, on);
    act(t, 'next');
    const saved = JSON.parse(JSON.stringify(t));
    expect(Session.fromJSON(on, saved).phase).toBe('media');
    expect(() => Session.fromJSON(off, saved)).toThrow(/Proberunde/);
  });
});

describe('Teilnehmende und Namensarchiv', () => {
  it('Stimmen nur in voting, nur beigetreten, nur erlaubte Optionen, änderbar', () => {
    const s = withPlayers(1);
    expect(s.vote('d1', 'A').ok).toBe(false); // lobby
    act(s, 'next');
    expect(s.vote('d1', 'A').ok).toBe(false); // media
    act(s, 'next');
    expect(s.vote('fremd', 'A').ok).toBe(false);
    expect(s.vote('d1', 'D').ok).toBe(false);
    expect(s.vote('d1', { x: 1 }).ok).toBe(false);
    expect(s.vote('d1', 'A').ok).toBe(true);
    expect(s.vote('d1', 'C').ok).toBe(true);
    expect(s.meState('d1').vote).toBe('C');
    expect(s.publicState().votes).toMatchObject({ total: 1, counts: { A: 0, C: 1 } });
    act(s, 'next');
    expect(s.vote('d1', 'A').ok).toBe(false);
    expect(s.action({ type: 'unsinn' } as never).ok).toBe(false);
    expect(s.action(null as never).ok).toBe(false);
    expect(s.action({ type: 'override' } as never)).toEqual({ ok: false, error: 'Unbekannte Aktion' });
  });

  it('Reset mit neuem Code wirft alle Geräte hinaus, ohne neuen Code bleiben sie', () => {
    const s = withPlayers(3);
    const code = s.code;
    act(s, 'next');
    s.reset(false);
    expect(s.code).toBe(code);
    expect(s.meState('d2')).toMatchObject({ joined: true, number: 2 });
    s.reset(true);
    expect(s.code).not.toBe(code);
    expect(s.meState('d2').joined).toBe(false);
    expect(s.publicState().playerCount).toBe(0);
  });

  it('Namensarchiv: zwei Codes, Namensänderung, Löschen bis auf den laufenden Durchgang', () => {
    const s = withPlayers(2);
    const first = s.code;
    expect(s.join('d1', 'Anne').ok).toBe(true);
    expect(s.action({ type: 'reset', newCode: true }).ok).toBe(true);
    const second = s.code;
    expect(s.join('d1', 'Anna').ok).toBe(true);
    expect(s.join('z', 'Zoe').ok).toBe(true);
    const list = s.controlState().participants;
    expect(list.map((p) => [p.code, p.number, p.name])).toEqual([
      [second, 2, 'Zoe'],
      [second, 1, 'Anna'],
      [first, 2, 'Name2'],
      [first, 1, 'Anne'],
    ]);
    expect(s.action({ type: 'reset', newCode: false }).ok).toBe(true);
    expect(s.controlState().participants).toHaveLength(4);
    act(s, 'clearParticipants');
    expect(s.controlState().participants.map((p) => [p.code, p.name])).toEqual([[second, 'Zoe'], [second, 'Anna']]);
    expect(s.archive.codes().has(first)).toBe(false);
  });

  it('Namensarchiv: höchstens 2000 Einträge, älteste fallen heraus', () => {
    const a = new ParticipantArchive();
    for (let i = 0; i < ARCHIVE_MAX + 5; i++) a.record(`C${Math.floor(i / 100)}`, `g${i}`, (i % 100) + 1, `N${i}`, new Date(i).toISOString());
    expect(a.size).toBe(ARCHIVE_MAX);
    expect(a.list()[0]!.name).toBe(`N${ARCHIVE_MAX + 4}`);
    const copy = ParticipantArchive.fromJSON(JSON.parse(JSON.stringify(a)));
    expect(copy.list()).toEqual(a.list());
  });

  it('Namensregeln, Nummern, Geräte-Kennung', () => {
    const s = new Session(scenario());
    expect(s.join('a', '  Anna  ').ok).toBe(true);
    expect(s.meState('a')).toMatchObject({ joined: true, name: 'Anna', number: 1 });
    expect(s.join('b', 'Bo\u0000b\n').ok).toBe(true);
    expect(s.meState('b')).toMatchObject({ name: 'Bob', number: 2 });
    expect(s.join('c', '   ').ok).toBe(false);
    expect(s.join('c', 'x'.repeat(21)).ok).toBe(false);
    expect(s.join('d', 42).ok).toBe(false);
    expect(s.join('__proto__', 'Hack').ok).toBe(false);
    expect(s.join('a', 'Anne').ok).toBe(true);
    expect(s.controlState().players.map((p) => [p.number, p.name])).toEqual([[1, 'Anne'], [2, 'Bob']]);
    for (let i = 3; i <= MAX_DEVICES; i++) expect(s.join(`p${i}`, `P${i}`).ok).toBe(true);
    expect(s.join('zuviel', 'Zoe').ok).toBe(false);
    expect(s.publicState().playerCount).toBe(MAX_DEVICES);
  });

  it('roster und lastExport überstehen Speichern und Laden', () => {
    const sc = scenario();
    const s = withPlayers(3, sc);
    expect(s.roster().map((p) => p.number)).toEqual([1, 2, 3]);
    s.lastExport = { file: `nordlicht-namen-${s.code}-2026-12-11_101500.csv`, count: 3 };
    s.reset(true);
    expect(s.controlState().lastExport).toMatchObject({ count: 3 });
    const copy = Session.fromJSON(sc, JSON.parse(JSON.stringify(s)));
    expect(copy.controlState().lastExport).toEqual(s.controlState().lastExport);
    const { lastExport: _drop, ...older } = JSON.parse(JSON.stringify(s));
    expect(Session.fromJSON(sc, older).controlState().lastExport).toBeNull();
  });
});
