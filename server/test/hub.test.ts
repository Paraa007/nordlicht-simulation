import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseScenario, type ControlState, type GameLive, type PhishingConfig, type PublicState, type Scenario } from '@nordlicht/shared';
import { Hub, type Outbound, type Saver } from '../src/hub.js';
import { Session } from '../src/session.js';

// Zeitverhalten mit vitest-Fake-Timern: Drosselung des Kanals `game`, Spielende per Zeit oder wenn alle
// fertig sind, Moderation höchstens einmal pro Sekunde, Aufräumen bei Reset, Wiederanlauf nach Neustart.

const scenarioPath = fileURLToPath(new URL('../../content/scenario.json', import.meta.url));
const scenario = (): Scenario => parseScenario(JSON.parse(readFileSync(scenarioPath, 'utf8')));
const T0 = 1_800_000_000_000;

interface Log {
  state: PublicState[];
  control: ControlState[];
  game: { at: number; g: GameLive }[];
  me: string[];
  meAll: number;
  saves: number;
}

function setup(n: number, session?: Session) {
  const s = session ?? new Session(scenario());
  if (!session) for (let i = 1; i <= n; i++) s.join(`d${i}`, `Name${i}`);
  const log: Log = { state: [], control: [], game: [], me: [], meAll: 0, saves: 0 };
  const out: Outbound = {
    state: (x) => log.state.push(x),
    control: (x) => log.control.push(x),
    me: (d) => log.me.push(d),
    meAll: () => log.meAll++,
    game: (g) => log.game.push({ at: Date.now(), g }),
  };
  const saver: Saver = { saveNow: () => log.saves++, saveSoon: () => {}, flush: () => {} };
  const hub = new Hub(s, saver, out);
  hub.start();
  return { s, hub, log };
}

const ok = { ok: true };

/** Mit der Moderation bis zum game_intro eines Spiels (1 oder 2). */
function toGame(hub: Hub, s: Session, game: 1 | 2) {
  expect(hub.action({ type: 'next' })).toEqual(ok);
  const skips = game === 1 ? 3 : 5;
  for (let i = 0; i < skips; i++) expect(hub.action({ type: 'skipRound' })).toEqual(ok);
  expect(s.phase).toBe('game_intro');
}

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Hub: Spieltakt', () => {
  it('Spiel 1: game beim Start, höchstens alle 200 ms, Herzschlag alle 2 s, kein state pro Tipp, Ende bei endsAt + graceMs', () => {
    const { s, hub, log } = setup(3);
    toGame(hub, s, 1);
    log.game.length = 0;
    const states = log.state.length;
    expect(hub.action({ type: 'next' })).toEqual(ok);
    expect(s.phase).toBe('game_live');
    expect(log.game).toHaveLength(1); // sofort beim Start
    expect(log.game[0]!.g).toMatchObject({ participants: 3, target: 90, value: 0, over: false });
    expect(log.state.length).toBe(states + 1); // Phasenwechsel
    // Countdown ohne Änderung: nur Herzschlag
    vi.advanceTimersByTime(2_999);
    expect(log.game).toHaveLength(2);
    // Tipps: 50 Meldungen in 1 s ändern viel, gesendet wird höchstens 5-mal
    vi.advanceTimersByTime(2_001); // 2 s gespielt
    const before = log.game.length;
    const control = log.control.length;
    for (let k = 1; k <= 10; k++) {
      for (let i = 1; i <= 3; i++) hub.taps(`d${i}`, { taps: k * 3 });
      vi.advanceTimersByTime(100);
    }
    const during = log.game.slice(before);
    expect(during.length).toBeGreaterThanOrEqual(4);
    expect(during.length).toBeLessThanOrEqual(6);
    for (let i = 1; i < during.length; i++) expect(during[i]!.at - during[i - 1]!.at).toBeGreaterThanOrEqual(200);
    expect(during.at(-1)!.g.value).toBe(90);
    expect(log.state.length).toBe(states + 1); // kein state pro Tipp
    expect(log.control.length - control).toBeLessThanOrEqual(1); // Moderation höchstens 1-mal pro Sekunde
    expect(log.me).toEqual([]);
    // Zeit um: over, dann nach graceMs game_result
    const live = s.gameLive()!;
    vi.advanceTimersByTime(live.endsAt - 50 - Date.now());
    expect(log.game.at(-1)!.g.over).toBe(false);
    vi.advanceTimersByTime(250);
    expect(log.game.at(-1)!.g.over).toBe(true);
    expect(s.phase).toBe('game_live');
    vi.advanceTimersByTime(1_000);
    expect(s.phase).toBe('game_result');
    expect(s.publicState().game!.result).toMatchObject({ success: true, value: 90 });
    const after = log.game.length;
    vi.advanceTimersByTime(10_000);
    expect(log.game.length).toBe(after); // Takt gestoppt
  });

  it('Spiel 2 endet, sobald alle fertig sind; over: true kommt vor dem Ergebnis; me an das Gerät', () => {
    const { s, hub, log } = setup(2);
    toGame(hub, s, 2);
    hub.action({ type: 'next' });
    vi.advanceTimersByTime(13_000);
    const R = (s.publicState().game!.config as PhishingConfig).redCount;
    const run = { totalMs: R * 400, closed: R, leaked: 0, greenTapped: 0 };
    expect(hub.phishDone('d1', run)).toEqual(ok);
    expect(log.me).toEqual(['d1']);
    expect(s.phase).toBe('game_live');
    const meAll = log.meAll;
    expect(hub.phishDone('d2', run)).toEqual(ok);
    expect(s.phase).toBe('game_result');
    expect(log.game.at(-1)!.g).toMatchObject({ over: true, done: 2, value: 2 * R });
    expect(log.meAll).toBe(meAll + 1);
    expect(s.publicState().game!.result).toMatchObject({ success: true, missed: 0 });
    expect(hub.phishDone('d2', run)).toEqual({ ok: false, error: 'Das Spiel ist schon ausgewertet' });
  });

  it('Spiel beenden von Hand sendet over: true; back aus game_live stoppt den Takt', () => {
    const { s, hub, log } = setup(1);
    toGame(hub, s, 1);
    hub.action({ type: 'next' });
    hub.action({ type: 'back' });
    expect(s.phase).toBe('game_intro');
    const n = log.game.length;
    vi.advanceTimersByTime(60_000);
    expect(log.game.length).toBe(n);
    hub.action({ type: 'next' });
    vi.advanceTimersByTime(5_000);
    hub.action({ type: 'next' });
    expect(log.game.at(-1)!.g.over).toBe(true);
    expect(s.phase).toBe('game_result');
  });

  it('Reset während eines Spiels räumt die Zeitgeber auf', () => {
    const { s, hub, log } = setup(2);
    toGame(hub, s, 2);
    hub.action({ type: 'next' });
    hub.reset(false);
    expect(s.phase).toBe('lobby');
    const n = log.game.length;
    vi.advanceTimersByTime(120_000);
    expect(log.game.length).toBe(n);
    expect(s.phase).toBe('lobby');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('Neustart mitten in game_live: Spiel läuft weiter, nach Ablauf der Zeit wird sofort ausgewertet', () => {
    const { s, hub } = setup(2);
    toGame(hub, s, 1);
    hub.action({ type: 'next' });
    vi.advanceTimersByTime(5_000);
    hub.taps('d1', { taps: 40 });
    const saved = JSON.parse(JSON.stringify(s));
    hub.close();

    // Neustart nach 1 s: läuft weiter, endet von selbst
    vi.advanceTimersByTime(1_000);
    const a = setup(0, Session.fromJSON(scenario(), saved));
    expect(a.s.phase).toBe('game_live');
    expect(a.log.game).toHaveLength(1);
    expect(a.log.game[0]!.g.value).toBe(40);
    vi.advanceTimersByTime(30_000);
    expect(a.s.phase).toBe('game_result');
    a.hub.close();

    // Neustart nach Ablauf: sofort ausgewertet mit dem Stand bis dahin
    const b = setup(0, Session.fromJSON(scenario(), saved));
    expect(b.s.phase).toBe('game_result');
    expect(b.s.publicState().game!.result).toMatchObject({ value: 40, success: false });
    expect(b.log.saves).toBeGreaterThan(0);
  });

  it('Beitritt in game_live: state gedrosselt, Moderation über den Takt höchstens einmal pro Sekunde', () => {
    const { s, hub, log } = setup(2);
    toGame(hub, s, 1);
    hub.action({ type: 'next' });
    const c = log.control.length;
    for (let i = 0; i < 5; i++) hub.join(`neu${i}`, `Neu${i}`);
    vi.advanceTimersByTime(300);
    expect(log.state.at(-1)!.playerCount).toBe(7);
    expect(log.state.at(-1)!.game!.participants).toBe(2);
    expect(log.control.length - c).toBeLessThanOrEqual(1);
    vi.advanceTimersByTime(1_000);
    expect(log.control.at(-1)!.players).toHaveLength(7);
  });

  it('Medien-Aktion sendet sofort state, ohne zu speichern', () => {
    const { s, hub, log } = setup(1);
    hub.action({ type: 'next' });
    const saves = log.saves;
    expect(hub.action({ type: 'media', cmd: 'play' })).toEqual(ok);
    expect(log.state.at(-1)!.mediaPlay).toEqual({ playing: true, token: 1 });
    expect(log.control.at(-1)!.media).toMatchObject({ playing: true, canPlay: true });
    expect(log.saves).toBe(saves);
    expect(s.phase).toBe('media');
  });
});
