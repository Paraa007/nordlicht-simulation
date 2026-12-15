import { randomInt } from 'node:crypto';
import { z } from 'zod';
import {
  HINT_GROUPS,
  MEDIA_LABELS,
  acceptPhishProgress,
  acceptTaps,
  checkPhishRun,
  computeTimeline,
  evaluateFinal,
  gameCount,
  gameNumber,
  gameTextsWithTarget,
  hasPractice,
  hintFor,
  isActiveRound,
  isGameRound,
  isVoteRound,
  kpiViews,
  nextHint,
  nextLabel,
  phishingResult,
  pickGroup,
  rankPhishing,
  rankTap,
  roundNumber,
  roundPhases,
  scoredRoundCount,
  shieldTotals,
  startValues,
  stepViews,
  tapResult,
  tapTarget,
  type Ack,
  type ControlAction,
  type ControlGameView,
  type ControlMediaView,
  type ControlState,
  type Effects,
  type GameLive,
  type GameResultView,
  type GameView,
  type MediaPlay,
  type MediaView,
  type MeState,
  type MyGameState,
  type OptionKey,
  type Phase,
  type PhishEntry,
  type PhishingConfig,
  type PhishRun,
  type PublicState,
  type ResolutionView,
  type RoundGame,
  type RoundPhase,
  type RoundView,
  type RoundVotes,
  type Scenario,
  type ScenarioGameRound,
  type ScenarioVoteRound,
  type TapEntry,
  type TopEntry,
  type VoteView,
} from '@nordlicht/shared';
import { ParticipantArchive } from './archive.js';

// Spielzustand einer Session (Spezifikation, Abschnitte 5, 6, 8 und 11). Keine Ein- und Ausgabe,
// keine Zeitgeber: Countdown, Spielende und Drosselung der Live-Nachrichten steuert hub.ts.
// Zeiten sind Serverzeit in ms (Date.now()).

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const MAX_DEVICES = 150;
const NAME_MAX = 20;
/** Spielmeldungen je Gerät und Sekunde; was darüber liegt, wird ignoriert (Abschnitt 11.6). */
export const GAME_MSGS_PER_SEC = 10;
/** Obergrenze für gemeldete Zahlen, damit Unsinn gar nicht erst gerechnet wird. */
const MAX_REPORTED = 1_000_000;

const VOTE_PHASES: readonly Phase[] = ['media', 'intro', 'voting', 'revealed', 'reaction', 'resolution'];
const GAME_PHASES: readonly Phase[] = ['game_intro', 'game_live', 'game_result'];
/** Ab diesen Phasen gilt der Stand nach der Runde (Abschnitt 11.2, Kennzahlen). */
const AFTER_PHASES: readonly Phase[] = ['revealed', 'reaction', 'resolution', 'game_result'];
const RESOLVED_PHASES: readonly Phase[] = ['revealed', 'reaction', 'resolution'];
const HINT_PHASES: readonly Phase[] = ['media', 'intro', 'voting'];

export const NOT_JOINED: MeState = { joined: false, name: null, number: null, vote: null, group: null, hint: null, game: null };

interface PhishProgress {
  closed: number;
  leaked: number;
}
/** Gemeldeter Lauf der Phishing-Welle. ranked wird beim Eingang mit der Serverzeit geprüft und festgehalten. */
interface StoredRun extends PhishRun {
  ranked: boolean;
}

/** Spieldaten einer Spielrunde ab dem Start (next aus game_intro). */
interface GameState {
  participants: string[]; // Geräte beim Start, nach Spielernummer
  startsAt: number;
  endsAt: number;
  target: number;
  redTotal: number | null;
  taps: Map<string, number>; // Belege-Marathon: angenommener Stand je Gerät (alle Teilnehmenden, Start 0)
  phish: Map<string, PhishProgress>; // Phishing-Welle: Zwischenstand je Gerät (alle Teilnehmenden)
  runs: Map<string, StoredRun>; // Phishing-Welle: gemeldete Läufe (nur der erste gilt)
  result: GameResultView | null; // gesetzt ab game_result
}

interface RoundState {
  votes: Record<string, OptionKey>; // Gerät → Option
  skipped: boolean;
  left: RoundPhase | null; // Phase, in der die Runde verlassen wurde; Ziel für `back` aus der Folgerunde
  game: GameState | null; // nur Spielrunden
}

interface Player {
  device: string;
  number: number;
  name: string;
  joinedAt: string;
  group: number;
}

const ok: Ack = { ok: true };
const fail = (error: string): Ack => ({ ok: false, error });

/** Neuer Session-Code, verschieden vom bisherigen und von allen Codes im Namensarchiv. */
export function newCode(previous?: string, taken?: Set<string>): string {
  let code = '';
  do {
    code = Array.from({ length: 4 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
  } while (code === previous || taken?.has(code));
  return code;
}

/** Vorname bereinigen: Steuerzeichen raus, trimmen, 1 bis 20 Zeichen. null, wenn ungültig. */
export function cleanName(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const s = name.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, '').trim();
  const len = [...s].length;
  return len >= 1 && len <= NAME_MAX ? s : null;
}

// "__proto__" taugt nicht als Schlüssel in einfachen Objekten (Stimmen), deshalb ausgeschlossen.
export const validDevice = (d: unknown): d is string => typeof d === 'string' && d.length >= 1 && d.length <= 100 && d !== '__proto__';

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= MAX_REPORTED;

// ---- Schema für gespeicherte Sessions (data/session.json) ----
// Felder älterer Stände (allowed, runoff, winner, tie, overridden) werden ignoriert. Die frühere Phase
// `closed` wird als `voting` geladen. mediaPlay wird nicht gespeichert.
const optionKey = z.enum(['A', 'B', 'C', 'D']);
const fromClosed = <T extends string>(p: T | 'closed') => (p === 'closed' ? 'voting' : p);
const roundPhaseNames = ['media', 'intro', 'voting', 'closed', 'revealed', 'reaction', 'resolution', 'game_intro', 'game_live', 'game_result'] as const;
const roundPhase = z.enum(roundPhaseNames).transform(fromClosed);
const int0 = z.number().int().min(0);
const deviceKey = z.string().min(1).max(100);
const topSchema = z.object({ rank: z.number().int().min(1), number: z.number().int().min(0), name: z.string(), value: z.number() });
const resultSchema = z.object({
  success: z.boolean(),
  participants: int0,
  value: z.number(),
  target: z.number(),
  redTotal: z.number().nullable(),
  missed: z.number().nullable(),
  top: z.array(topSchema).max(3),
  message: z.string(),
  effects: z.record(z.string(), z.number()),
});
const gameSchema = z.object({
  participants: z.array(deviceKey).max(MAX_DEVICES),
  startsAt: z.number(),
  endsAt: z.number(),
  target: int0,
  redTotal: int0.nullable(),
  taps: z.record(deviceKey, int0),
  phish: z.record(deviceKey, z.object({ closed: int0, leaked: int0 })),
  runs: z.record(deviceKey, z.object({ totalMs: z.number().min(0), closed: int0, leaked: int0, greenTapped: int0, ranked: z.boolean() })),
  result: resultSchema.nullable(),
});
const dataSchema = z.object({
  v: z.union([z.literal(1), z.literal(2)]),
  code: z.string().regex(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/),
  phase: z.enum(['lobby', 'final', ...roundPhaseNames]).transform(fromClosed),
  round: z.number().int(),
  players: z
    .array(
      z.object({
        device: deviceKey,
        number: z.number().int().min(1),
        name: z.string(),
        joinedAt: z.string(),
        group: z.number().int().min(0).max(HINT_GROUPS - 1).optional(), // fehlt in älteren Ständen
      }),
    )
    .max(MAX_DEVICES),
  rounds: z.array(
    z.object({
      votes: z.record(z.string(), optionKey),
      skipped: z.boolean(),
      left: roundPhase.nullable(),
      game: gameSchema.nullable().optional(),
    }),
  ),
  // Zuletzt beim Reset gespeicherte Namensliste; fehlt in älteren Ständen
  lastExport: z.object({ file: z.string().min(1).max(200), count: z.number().int().min(0) }).nullable().optional(),
});
export type SessionData = z.input<typeof dataSchema>;

export class Session {
  code: string;
  private _phase: Phase = 'lobby';
  private round = -1; // Index in scenario.rounds; -1 in der Lobby, in final die letzte Runde
  private players = new Map<string, Player>();
  private rounds: RoundState[];
  private play: MediaPlay = { playing: false, token: 0 };
  /** Spielmeldungen je Gerät in der laufenden Sekunde (nur im Arbeitsspeicher). */
  private msgRate = new Map<string, { start: number; n: number }>();

  /** Zuletzt beim Reset gespeicherte Namensliste (Dateiname, Zahl der Namen); setzt der Server. */
  lastExport: ControlState['lastExport'] = null;

  /** Namensarchiv über alle Durchgänge; übersteht Reset und wird getrennt gespeichert. */
  readonly archive: ParticipantArchive;

  constructor(public scenario: Scenario, code?: string, archive?: ParticipantArchive) {
    this.archive = archive ?? new ParticipantArchive();
    this.code = code ?? newCode(undefined, this.archive.codes());
    this.rounds = this.freshRounds();
  }

  get phase(): Phase {
    return this._phase;
  }

  /** Jeder Phasenwechsel hält das Medium an (Abschnitt 11.4). token zählt nie zurück. */
  private setPhase(p: Phase): void {
    this._phase = p;
    this.play.playing = false;
  }

  private freshRounds(): RoundState[] {
    return this.scenario.rounds.map(() => ({ votes: {}, skipped: false, left: null, game: null }));
  }

  private get inVoteRound(): boolean {
    return VOTE_PHASES.includes(this._phase);
  }

  private get inGameRound(): boolean {
    return GAME_PHASES.includes(this._phase);
  }

  private get inRound(): boolean {
    return this.inVoteRound || this.inGameRound;
  }

  private voteRound(): ScenarioVoteRound | null {
    const r = this.scenario.rounds[this.round];
    return this.inVoteRound && isVoteRound(r) ? r : null;
  }

  private gameRound(): ScenarioGameRound | null {
    const r = this.scenario.rounds[this.round];
    return this.inGameRound && isGameRound(r) ? r : null;
  }

  /** Spieldaten der laufenden Spielrunde (ab game_live), sonst null. */
  private game(): GameState | null {
    return this.inGameRound ? (this.rounds[this.round]!.game ?? null) : null;
  }

  /** Phasen einer Runde; reaction nur mit showReactions und Text. */
  private phasesOf(index: number): RoundPhase[] {
    return roundPhases(this.scenario, index, { reaction: this.showsReaction(index) });
  }

  /** Nächste Runde im Ablauf nach `index` (abgeschaltete Proberunden fallen heraus), sonst null. */
  private nextActive(index: number): number | null {
    for (let i = index + 1; i < this.scenario.rounds.length; i++) if (isActiveRound(this.scenario, i)) return i;
    return null;
  }

  /** Vorige Runde im Ablauf vor `index`, sonst null. */
  private prevActive(index: number): number | null {
    for (let i = index - 1; i >= 0; i--) if (isActiveRound(this.scenario, i)) return i;
    return null;
  }

  // ---- Teilnehmende ----

  private groupCounts(): number[] {
    const counts = Array<number>(HINT_GROUPS).fill(0);
    for (const p of this.players.values()) counts[p.group]!++;
    return counts;
  }

  join(device: string, name: unknown): Ack {
    if (!validDevice(device)) return fail('Ungültige Geräte-Kennung');
    const clean = cleanName(name);
    if (!clean) return fail(`Bitte geben Sie einen Vornamen mit 1 bis ${NAME_MAX} Zeichen ein`);
    let p = this.players.get(device);
    if (p) {
      p.name = clean; // Namensänderung, Nummer und Gruppe bleiben
    } else {
      if (this.players.size >= MAX_DEVICES) return fail(`Die Session ist voll (höchstens ${MAX_DEVICES} Geräte)`);
      p = { device, number: this.players.size + 1, name: clean, joinedAt: new Date().toISOString(), group: pickGroup(this.groupCounts()) };
      this.players.set(device, p);
    }
    this.archive.record(this.code, device, p.number, p.name, p.joinedAt);
    return ok;
  }

  isJoined(device: string): boolean {
    return this.players.has(device);
  }

  vote(device: string, option: unknown): Ack {
    const sr = this.voteRound();
    if (this._phase !== 'voting' || !sr) return fail('Die Abstimmung ist gerade nicht offen');
    if (!this.players.has(device)) return fail('Bitte treten Sie zuerst mit Ihrem Vornamen bei');
    if (!sr.options.some((o) => o.key === option)) return fail('Diese Option steht nicht zur Wahl');
    this.rounds[this.round]!.votes[device] = option as OptionKey;
    return ok;
  }

  /** Beigetretene des laufenden Durchgangs mit Code, nach Spielernummer aufsteigend (für die Namensliste beim Reset). */
  roster(): { code: string; number: number; name: string; joinedAt: string }[] {
    return [...this.players.values()]
      .sort((a, b) => a.number - b.number)
      .map((p) => ({ code: this.code, number: p.number, name: p.name, joinedAt: p.joinedAt }));
  }

  // ---- Spiele: Meldungen der Handys ----

  /** Höchstens GAME_MSGS_PER_SEC Meldungen je Gerät und Sekunde. */
  private rateOk(device: string, now: number): boolean {
    const w = this.msgRate.get(device);
    if (!w || now - w.start >= 1000 || now < w.start) {
      this.msgRate.set(device, { start: now, n: 1 });
      return true;
    }
    w.n++;
    return w.n <= GAME_MSGS_PER_SEC;
  }

  /** Laufendes Spiel, solange Meldungen noch zählen (bis endsAt + graceMs), sonst null. */
  private acceptingGame(now: number): { g: GameState; sr: ScenarioGameRound } | null {
    const sr = this.gameRound();
    const g = this.game();
    if (this._phase !== 'game_live' || !sr || !g) return null;
    if (now > g.endsAt + sr.game.graceMs) return null;
    return { g, sr };
  }

  /** 'game:taps': Gesamtstand eines Geräts. true, wenn sich der angenommene Stand geändert hat. */
  taps(device: string, p: unknown, now: number = Date.now()): boolean {
    const live = this.acceptingGame(now);
    if (!live || live.sr.game.kind !== 'tap' || !live.g.taps.has(device)) return false;
    if (!this.rateOk(device, now)) return false;
    const reported = isRecord(p) ? p.taps : undefined;
    if (!isCount(reported)) return false;
    const prev = live.g.taps.get(device)!;
    const next = acceptTaps(live.sr.game, prev, reported, now - live.g.startsAt);
    if (next === prev) return false;
    live.g.taps.set(device, next);
    return true;
  }

  /** 'game:phish': Zwischenstand eines Geräts. true, wenn er sich geändert hat. */
  phish(device: string, p: unknown, now: number = Date.now()): boolean {
    const live = this.acceptingGame(now);
    if (!live || live.sr.game.kind !== 'phishing' || !live.g.phish.has(device)) return false;
    if (!this.rateOk(device, now)) return false;
    if (!isRecord(p) || !isCount(p.closed) || !isCount(p.leaked)) return false;
    const prev = live.g.phish.get(device)!;
    const next = acceptPhishProgress(live.sr.game, prev, { closed: p.closed, leaked: p.leaked }, now - live.g.startsAt);
    if (next.closed === prev.closed && next.leaked === prev.leaked) return false;
    live.g.phish.set(device, next);
    return true;
  }

  /**
   * 'game:phishDone': Ergebnis des eigenen Laufs. Nur der erste gültige Lauf gilt, ein zweites Senden
   * bekommt ok ohne Änderung. allDone: Alle Teilnehmenden haben gemeldet, das Spiel kann enden.
   */
  phishDone(device: string, p: unknown, now: number = Date.now()): { ack: Ack; changed: boolean; allDone: boolean } {
    const none = (error: string) => ({ ack: fail(error), changed: false, allDone: false });
    const sr = this.gameRound();
    const live = this.acceptingGame(now);
    if (!live || live.sr.game.kind !== 'phishing') {
      const evaluated =
        (sr?.game.kind === 'phishing' && (this._phase === 'game_result' || this._phase === 'game_live')) ||
        this.rounds.some((r, i) => r.game?.result && isGameRound(this.scenario.rounds[i]) && this.scenario.rounds[i]!.game.kind === 'phishing');
      return none(evaluated ? 'Das Spiel ist schon ausgewertet' : 'Gerade läuft keine Phishing-Welle');
    }
    const { g } = live;
    const config = live.sr.game as PhishingConfig;
    if (!g.phish.has(device)) return none('Sie spielen in dieser Welle nicht mit');
    if (g.runs.has(device)) return { ack: ok, changed: false, allDone: false };
    if (!isRecord(p)) return none('Ungültiges Ergebnis');
    const run: PhishRun = { totalMs: p.totalMs as number, closed: p.closed as number, leaked: p.leaked as number, greenTapped: p.greenTapped as number };
    const check = checkPhishRun(config, run, now - g.startsAt);
    if (!check.valid) return none('Ungültiges Ergebnis');
    g.runs.set(device, { ...run, ranked: check.ranked });
    const prev = g.phish.get(device)!;
    g.phish.set(device, { closed: Math.max(prev.closed, run.closed), leaked: Math.max(prev.leaked, run.leaked) });
    return { ack: ok, changed: true, allDone: this.allPhishDone() };
  }

  private allPhishDone(): boolean {
    const g = this.game();
    return !!g && g.participants.length > 0 && g.runs.size >= g.participants.length;
  }

  // ---- Spiele: Start, Ende, Ansichten ----

  private startGame(sr: ScenarioGameRound, now: number): void {
    const devices = [...this.players.values()].sort((a, b) => a.number - b.number).map((p) => p.device);
    const n = devices.length;
    const startsAt = now + sr.game.countdownSec * 1000;
    const g: GameState = {
      participants: devices,
      startsAt,
      endsAt: startsAt + (sr.game.kind === 'tap' ? sr.game.durationSec : sr.game.maxDurationSec) * 1000,
      target: 0,
      redTotal: null,
      taps: new Map(),
      phish: new Map(),
      runs: new Map(),
      result: null,
    };
    if (sr.game.kind === 'tap') {
      g.target = tapTarget(sr.game, n);
      for (const d of devices) g.taps.set(d, 0);
    } else {
      const t = shieldTotals(sr.game, n);
      g.target = t.needed;
      g.redTotal = t.redTotal;
      for (const d of devices) g.phish.set(d, { closed: 0, leaked: 0 });
    }
    this.msgRate.clear();
    this.rounds[this.round]!.game = g;
  }

  private who(device: string): { number: number; name: string } {
    const p = this.players.get(device);
    return p ? { number: p.number, name: p.name } : { number: 0, name: '?' };
  }

  private tapEntries(g: GameState): TapEntry[] {
    return g.participants.map((d) => ({ ...this.who(d), taps: g.taps.get(d) ?? 0 }));
  }

  /** Einträge für die Wertung. Läufe, die beim Eingang nicht in die Rangliste durften, zählen nur fürs Schild. */
  private phishEntries(g: GameState): PhishEntry[] {
    return g.participants.map((d) => {
      const prog = g.phish.get(d) ?? { closed: 0, leaked: 0 };
      const run = g.runs.get(d);
      return {
        ...this.who(d),
        closed: prog.closed,
        leaked: prog.leaked,
        run: run?.ranked ? { totalMs: run.totalMs, closed: run.closed, leaked: run.leaked, greenTapped: run.greenTapped } : null,
      };
    });
  }

  private resultOf(sr: ScenarioGameRound, g: GameState): GameResultView {
    return sr.game.kind === 'tap'
      ? tapResult(this.scenario, sr, g.participants.length, this.tapEntries(g))
      : phishingResult(this.scenario, sr, g.participants.length, this.phishEntries(g));
  }

  /** Volle Rangliste des Spiels (aktueller Stand). */
  private ranking(sr: ScenarioGameRound, g: GameState): TopEntry[] {
    return sr.game.kind === 'tap' ? rankTap(this.tapEntries(g)) : rankPhishing(sr.game, this.phishEntries(g));
  }

  /** Wertet das laufende Spiel aus und wechselt nach game_result. Für Spielende per Zeit oder wenn alle fertig sind. */
  finishGame(): boolean {
    const sr = this.gameRound();
    const g = this.game();
    if (this._phase !== 'game_live' || !sr || !g) return false;
    g.result = this.resultOf(sr, g);
    this.setPhase('game_result');
    return true;
  }

  /** Zeitpunkt, zu dem das laufende Spiel spätestens endet (endsAt + graceMs), sonst null. */
  gameDeadline(): number | null {
    const sr = this.gameRound();
    const g = this.game();
    return this._phase === 'game_live' && sr && g ? g.endsAt + sr.game.graceMs : null;
  }

  /** Alle Teilnehmenden der Phishing-Welle haben ihr Ergebnis gemeldet. */
  gameAllDone(): boolean {
    return this._phase === 'game_live' && this.allPhishDone();
  }

  private progress(sr: ScenarioGameRound, g: GameState): { value: number; leaked: number; done: number } {
    if (sr.game.kind === 'tap') {
      let value = 0;
      for (const t of g.taps.values()) value += t;
      return { value, leaked: 0, done: 0 };
    }
    const red = sr.game.red.length;
    let value = 0;
    let leaked = 0;
    for (const p of g.phish.values()) {
      value += Math.min(red, p.closed);
      leaked += p.leaked;
    }
    return { value, leaked, done: g.runs.size };
  }

  /** Nachricht für den Kanal `game`, nur in game_live. */
  gameLive(now: number = Date.now()): GameLive | null {
    const sr = this.gameRound();
    const g = this.game();
    if (this._phase !== 'game_live' || !sr || !g) return null;
    return {
      index: this.round,
      serverNow: now,
      startsAt: g.startsAt,
      endsAt: g.endsAt,
      participants: g.participants.length,
      target: g.target,
      ...this.progress(sr, g),
      over: now >= g.endsAt,
    };
  }

  /** Vorschau in game_intro bzw. festgehaltene Werte ab dem Start. */
  private gameFigures(sr: ScenarioGameRound, g: GameState | null): { participants: number; target: number; redTotal: number | null } {
    if (g) return { participants: g.participants.length, target: g.target, redTotal: g.redTotal };
    const n = this.players.size;
    if (sr.game.kind === 'tap') return { participants: n, target: tapTarget(sr.game, n), redTotal: null };
    const t = shieldTotals(sr.game, n);
    return { participants: n, target: t.needed, redTotal: t.redTotal };
  }

  private gameView(sr: ScenarioGameRound, now: number): GameView {
    const g = this._phase === 'game_intro' ? null : this.game();
    const f = this.gameFigures(sr, g);
    return {
      index: this.round,
      id: sr.id,
      number: gameNumber(this.scenario, this.round)!,
      total: gameCount(this.scenario),
      kind: sr.game.kind,
      title: sr.title,
      month: sr.month ?? null,
      texts: gameTextsWithTarget(sr.texts, f.target),
      config: sr.game,
      stands: sr.stands,
      participants: f.participants,
      target: f.target,
      redTotal: f.redTotal,
      startsAt: g?.startsAt ?? null,
      endsAt: g?.endsAt ?? null,
      serverNow: now,
      result: this._phase === 'game_result' ? (g?.result ?? null) : null,
    };
  }

  private myGame(sr: ScenarioGameRound, device: string): MyGameState {
    const g = this.game();
    const p = this.players.get(device);
    const rankOf = () => (g && p && this._phase === 'game_result' ? (this.ranking(sr, g).find((e) => e.number === p.number)?.rank ?? null) : null);
    if (sr.game.kind === 'tap') {
      return { kind: 'tap', playing: !!g?.taps.has(device), taps: g?.taps.get(device) ?? 0, rank: rankOf() };
    }
    const prog = g?.phish.get(device);
    const run = g?.runs.get(device);
    return {
      kind: 'phishing',
      playing: !!prog,
      done: !!run,
      closed: prog?.closed ?? 0,
      leaked: prog?.leaked ?? 0,
      greenTapped: run?.greenTapped ?? 0,
      totalMs: run?.totalMs ?? null,
      ranked: run?.ranked ?? false,
      rank: run?.ranked ? rankOf() : null,
    };
  }

  // ---- Moderation ----

  action(a: ControlAction): Ack {
    if (!isRecord(a)) return fail('Unbekannte Aktion');
    switch (a.type) {
      case 'next': return this.next();
      case 'back': return this.back();
      case 'skipRound': return this.skipRound();
      case 'reset':
        if (typeof a.newCode !== 'boolean') return fail('Reset braucht die Angabe newCode');
        this.reset(a.newCode);
        return ok;
      case 'clearParticipants':
        this.archive.keepOnly(this.code);
        return ok;
      case 'media': return this.mediaCmd(a.cmd);
      default: return fail('Unbekannte Aktion');
    }
  }

  /** Medium abspielen oder anhalten, nur in den Phasen media und final mit Medium. */
  private mediaCmd(cmd: unknown): Ack {
    if (cmd !== 'play' && cmd !== 'stop') return fail('Unbekannter Befehl für das Medium');
    if (!this.publicMedia()) return fail('Gerade gibt es kein Medium zum Abspielen');
    if (cmd === 'play') {
      this.play.token++;
      this.play.playing = true;
    } else {
      this.play.playing = false;
    }
    return ok;
  }

  /**
   * Zurück in die Lobby, Stimmen, Spiele und Ergebnisse weg. Optional mit neu geladenem Szenario.
   * newCode true: neuer Session-Code, alle Beitritte (mit Gruppe) weg. false: Code, Beitritte und Gruppen bleiben.
   * Das Namensarchiv bleibt in beiden Fällen.
   */
  reset(newSessionCode: boolean, scenario?: Scenario): void {
    if (scenario) this.scenario = scenario;
    if (newSessionCode) {
      this.code = newCode(this.code, this.archive.codes());
      this.players.clear();
    }
    this.setPhase('lobby');
    this.round = -1;
    this.rounds = this.freshRounds();
    this.msgRate.clear();
  }

  private enterRound(index: number): void {
    this.round = index;
    this.setPhase(this.phasesOf(index)[0]!);
  }

  private next(now: number = Date.now()): Ack {
    if (this._phase === 'lobby') {
      const first = this.nextActive(-1);
      if (first === null) return fail('Der Ablauf hat keine Runde');
      this.enterRound(first);
      return ok;
    }
    if (this._phase === 'final') return fail('Das Spiel ist zu Ende, neu starten mit Reset');
    if (this._phase === 'game_intro') {
      this.startGame(this.gameRound()!, now);
      this.setPhase('game_live');
      return ok;
    }
    // Spiel beenden: sofort auswerten, im Countdown mit dem Stand 0
    if (this._phase === 'game_live') {
      this.finishGame();
      return ok;
    }
    const phases = this.phasesOf(this.round);
    const i = phases.indexOf(this._phase as RoundPhase);
    if (i >= 0 && i < phases.length - 1) this.setPhase(phases[i + 1]!);
    else this.leaveRound();
    return ok;
  }

  private leaveRound(): void {
    this.rounds[this.round]!.left = this._phase as RoundPhase;
    const next = this.nextActive(this.round);
    if (next === null) this.setPhase('final');
    else this.enterRound(next);
  }

  /**
   * Eine Phase zurück (Abschnitt 11.2). Stimmen bleiben erhalten.
   * - Erste Phase der ersten Runde → lobby.
   * - Erste Phase einer späteren Runde bzw. final → die vorige (bzw. letzte) Runde in genau der Phase,
   *   in der sie verlassen wurde. Ein Überspringen wird dabei rückgängig gemacht.
   * - game_live und game_result → game_intro, das Spiel wird verworfen und kann neu laufen.
   * - Sonst die vorige Phase der Runde (revealed → voting nimmt die Wirkung zurück).
   */
  private back(): Ack {
    if (this._phase === 'lobby') return fail('Weiter zurück geht es nicht');
    if (this._phase === 'final') {
      this.returnTo(this.round);
      return ok;
    }
    if (this._phase === 'game_live' || this._phase === 'game_result') {
      this.rounds[this.round]!.game = null;
      this.setPhase('game_intro');
      return ok;
    }
    const phases = this.phasesOf(this.round);
    const i = phases.indexOf(this._phase as RoundPhase);
    if (i > 0) {
      this.setPhase(phases[i - 1]!);
      return ok;
    }
    const prev = this.prevActive(this.round);
    if (prev === null) {
      this.round = -1;
      this.setPhase('lobby');
    } else {
      this.returnTo(prev);
    }
    return ok;
  }

  /** In eine frühere Runde zurück, in die Phase, in der sie verlassen wurde. Spiele ohne Ergebnis starten bei game_intro. */
  private returnTo(index: number): void {
    const r = this.rounds[index]!;
    const phases = this.phasesOf(index);
    let p: RoundPhase = r.left === null ? phases[0]! : phases.includes(r.left) ? r.left : phases[phases.length - 1]!;
    if (isGameRound(this.scenario.rounds[index]) && (p !== 'game_result' || !r.game?.result)) {
      r.game = null;
      p = 'game_intro';
    }
    r.skipped = false;
    r.left = null;
    this.round = index;
    this.setPhase(p);
  }

  /** Runde überspringen: keine Wirkung, kein Punkt im Verlauf. In einer Spielrunde sind die Spieldaten danach weg. */
  private skipRound(): Ack {
    if (!this.inRound) return fail('Überspringen geht nur während einer Runde');
    const r = this.rounds[this.round]!;
    r.skipped = true;
    if (this.inGameRound) r.game = null;
    this.leaveRound();
    return ok;
  }

  // ---- Ansichten ----

  /** Kommt nach dem Verlauf noch der Schritt "Reaktion zeigen"? Nur mit showReactions: true und Text. */
  private showsReaction(index: number): boolean {
    return this.scenario.showReactions && !!this.reactionOf(index);
  }

  /**
   * Reaktion einer Runde: Es gibt keinen Gewinner, gezeigt wird der Text-Baustein der Option mit den
   * meisten Stimmen (bei gleich vielen die frühere Option). Ohne Stimmen gibt es keine Reaktion.
   */
  private reactionOf(index: number) {
    const sr = this.scenario.rounds[index];
    if (!isVoteRound(sr)) return undefined;
    const counts = this.counts(index);
    let best: OptionKey | null = null;
    for (const o of sr.options) if ((counts[o.key] ?? 0) > (best ? (counts[best] ?? 0) : 0)) best = o.key;
    if (!best) return undefined;
    return sr.options.find((o) => o.key === best)?.reaction;
  }

  private counts(index: number): Partial<Record<OptionKey, number>> {
    const sr = this.scenario.rounds[index];
    const counts: Partial<Record<OptionKey, number>> = {};
    if (!isVoteRound(sr)) return counts;
    for (const o of sr.options) counts[o.key] = 0;
    for (const option of Object.values(this.rounds[index]!.votes)) if (counts[option] !== undefined) counts[option]!++;
    return counts;
  }

  /** Ist die Runde schon gewertet (verlassen oder gerade in einer Phase nach dem Ergebnis)? */
  private scored(i: number): boolean {
    if (this._phase === 'final' || i < this.round) return true;
    return i === this.round && AFTER_PHASES.includes(this._phase);
  }

  /**
   * Stimmen der Runden, deren Verlauf schon gezeigt wurde (für Spiellogik, Verlauf und Bilanz).
   * null für offene, übersprungene, abgeschaltete und Spielrunden.
   */
  private scoredVotes(): RoundVotes[] {
    return this.rounds.map((r, i) => {
      if (r.skipped || !isActiveRound(this.scenario, i) || !isVoteRound(this.scenario.rounds[i])) return null;
      return this.scored(i) ? this.counts(i) : null;
    });
  }

  /** Spielergebnisse für die Wertung: ab game_result bzw. nach dem Verlassen, außer übersprungen. */
  private scoredGames(): RoundGame[] {
    return this.rounds.map((r, i) => (!r.skipped && r.game?.result && this.scored(i) ? r.game.result : null));
  }

  /** PublicState.media: Medium der Runde in media, Abschluss-Video in final, sonst null. */
  private publicMedia(): MediaView | null {
    if (this._phase === 'media') return this.voteRound()?.media ?? null;
    if (this._phase === 'final') return this.scenario.final.media ?? null;
    return null;
  }

  private resolutionView(sr: ScenarioVoteRound): ResolutionView | null {
    const r = sr.resolution;
    if (!r) return null;
    return { text: r.text ?? null, pointsTitle: r.pointsTitle ?? null, points: r.points ?? [], stands: r.stands };
  }

  publicState(now: number = Date.now()): PublicState {
    const s = this.scenario;
    const votesByRound = this.scoredVotes();
    const gamesByRound = this.scoredGames();
    const tl = computeTimeline(s, votesByRound, gamesByRound);
    let values: Effects;
    if (this._phase === 'lobby') values = startValues(s);
    else if (this._phase === 'final') values = tl.values;
    else values = AFTER_PHASES.includes(this._phase) ? tl.rounds[this.round]!.after : tl.rounds[this.round]!.before;

    const sr = this.voteRound();
    let round: RoundView | null = null;
    let votes: VoteView | null = null;
    if (sr) {
      round = {
        index: this.round,
        id: sr.id,
        number: roundNumber(s, this.round),
        total: scoredRoundCount(s),
        practice: sr.practice === true,
        title: sr.title,
        month: sr.month ?? null,
        situation: sr.situation ?? null,
        question: sr.question,
        options: sr.options.map((o) => (o.description ? { key: o.key, label: o.label, description: o.description } : { key: o.key, label: o.label })),
        hasMedia: !!sr.media,
        hasHints: !!sr.hints,
        hasResolution: !!sr.resolution,
      };
      if (this._phase !== 'media' && this._phase !== 'intro') {
        const counts = this.counts(this.round);
        votes = { total: Object.values(counts).reduce((a, b) => a + b, 0), counts };
      }
    }
    const gr = this.gameRound();
    const reaction = this._phase === 'reaction' ? this.reactionOf(this.round) : undefined;
    return {
      sessionCode: this.code,
      title: s.meta.title,
      client: s.meta.client,
      phase: this._phase,
      playerCount: this.players.size,
      hasPractice: hasPractice(s),
      round,
      game: gr ? this.gameView(gr, now) : null,
      media: this.publicMedia(),
      mediaPlay: { ...this.play },
      resolution: sr && this._phase === 'resolution' ? this.resolutionView(sr) : null,
      votes,
      kpis: kpiViews(s, values),
      history: tl.history,
      reveal: RESOLVED_PHASES.includes(this._phase) ? tl.rounds[this.round]!.reveal : null,
      reaction: reaction
        ? { type: reaction.type, ...(reaction.source ? { source: reaction.source } : {}), title: reaction.title, text: reaction.text }
        : null,
      final: this._phase === 'final' ? evaluateFinal(s, votesByRound, gamesByRound) : null,
    };
  }

  meState(device: string): MeState {
    const p = this.players.get(device);
    if (!p) return NOT_JOINED;
    const vr = this.voteRound();
    const gr = this.gameRound();
    return {
      joined: true,
      name: p.name,
      number: p.number,
      vote: vr ? (this.rounds[this.round]!.votes[device] ?? null) : null,
      group: p.group,
      hint: vr && HINT_PHASES.includes(this._phase) ? hintFor(vr, p.group) : null,
      game: gr && (this._phase === 'game_live' || this._phase === 'game_result') ? this.myGame(gr, device) : null,
    };
  }

  /** Ziel des nächsten Klicks: { index, phase } oder null für die Bilanz. */
  private nextTarget(): { index: number; phase: RoundPhase } | null {
    if (this._phase === 'lobby') {
      const first = this.nextActive(-1);
      return first === null ? null : { index: first, phase: this.phasesOf(first)[0]! };
    }
    if (!this.inRound) return null;
    const phases = this.phasesOf(this.round);
    const i = phases.indexOf(this._phase as RoundPhase);
    if (i >= 0 && i < phases.length - 1) return { index: this.round, phase: phases[i + 1]! };
    const next = this.nextActive(this.round);
    return next === null ? null : { index: next, phase: this.phasesOf(next)[0]! };
  }

  private controlMedia(): ControlMediaView | null {
    let m: MediaView | undefined;
    if (this._phase === 'final') m = this.scenario.final.media;
    else if (this.inVoteRound) m = this.voteRound()?.media;
    if (!m) return null;
    return {
      kind: m.kind,
      label: MEDIA_LABELS[m.kind],
      src: (m.kind === 'call' || m.kind === 'video') && m.src ? m.src : null,
      canPlay: this._phase === 'media' || this._phase === 'final',
      playing: this.play.playing,
    };
  }

  private controlGame(sr: ScenarioGameRound, now: number): ControlGameView {
    const g = this._phase === 'game_intro' ? null : this.game();
    const f = this.gameFigures(sr, g);
    const prog = g ? this.progress(sr, g) : { value: 0, leaked: 0, done: 0 };
    return {
      index: this.round,
      number: gameNumber(this.scenario, this.round)!,
      kind: sr.game.kind,
      title: sr.title,
      participants: f.participants,
      target: f.target,
      ...prog,
      startsAt: g?.startsAt ?? null,
      endsAt: g?.endsAt ?? null,
      serverNow: now,
      top: g ? this.ranking(sr, g).slice(0, 3) : [],
      result: this._phase === 'game_result' ? (g?.result ?? null) : null,
    };
  }

  controlState(now: number = Date.now()): ControlState {
    const phase = this._phase;
    const target = this.nextTarget();
    const steps = stepViews(this.scenario);
    const vr = this.voteRound();
    const gr = this.gameRound();
    return {
      canNext: phase !== 'final',
      canBack: phase !== 'lobby',
      canSkip: this.inRound,
      nextLabel: phase === 'final' ? 'Spiel beendet' : nextLabel(this.scenario, target),
      nextHint: phase === 'final' ? null : nextHint(target),
      counts: vr ? this.counts(this.round) : {},
      players: [...this.players.values()].map((p) => ({ number: p.number, name: p.name, group: p.group })),
      participants: this.archive.list(),
      lastExport: this.lastExport ? { ...this.lastExport } : null,
      steps,
      stepIndex: phase === 'lobby' ? -1 : phase === 'final' ? steps.length : steps.findIndex((st) => st.index === this.round),
      groups: this.groupCounts(),
      media: this.controlMedia(),
      note: vr ? (vr.resolution?.note ?? null) : gr ? (gr.note ?? null) : null,
      game: gr ? this.controlGame(gr, now) : null,
    };
  }

  // ---- Speichern und Laden ----

  toJSON(): SessionData {
    const obj = <T>(m: Map<string, T>) => Object.fromEntries(m);
    return {
      v: 2,
      code: this.code,
      phase: this._phase,
      round: this.round,
      players: [...this.players.values()].map((p) => ({ ...p })),
      rounds: this.rounds.map((r) => ({
        votes: { ...r.votes },
        skipped: r.skipped,
        left: r.left,
        game: r.game
          ? {
              participants: [...r.game.participants],
              startsAt: r.game.startsAt,
              endsAt: r.game.endsAt,
              target: r.game.target,
              redTotal: r.game.redTotal,
              taps: obj(r.game.taps),
              phish: obj(r.game.phish),
              runs: obj(r.game.runs),
              result: r.game.result,
            }
          : null,
      })),
      lastExport: this.lastExport ? { ...this.lastExport } : null,
    };
  }

  /**
   * Lädt einen gespeicherten Stand. Wirft einen Fehler, wenn er nicht zum Szenario passt.
   * Beigetretene Geräte, die im Archiv fehlen, werden dort nachgetragen. Geräte ohne Gruppe bekommen eine.
   * Ein Stand in game_live wird so geladen, wie er war; ob das Spiel weiterläuft oder sofort
   * ausgewertet wird, entscheidet hub.ts anhand von gameDeadline().
   */
  static fromJSON(scenario: Scenario, data: unknown, archive?: ParticipantArchive): Session {
    const d = dataSchema.parse(data);
    const n = scenario.rounds.length;
    if (d.rounds.length !== n) throw new Error(`Gespeicherte Session hat ${d.rounds.length} Runden, das Szenario ${n}`);
    if (d.phase === 'lobby' ? d.round !== -1 : d.round < 0 || d.round >= n) throw new Error('Gespeicherte Session: Rundennummer passt nicht zur Phase');
    if (d.phase !== 'lobby' && !isActiveRound(scenario, d.round)) {
      throw new Error('Gespeicherte Session steht in der Proberunde, die ist aber abgeschaltet (practiceRound: false)');
    }
    const s = new Session(scenario, d.code, archive);
    const possible = (i: number) => roundPhases(scenario, i, { reaction: scenario.showReactions });
    if (d.phase === 'final' && s.nextActive(d.round) !== null) throw new Error('Gespeicherte Session: final muss auf der letzten Runde stehen');
    if (d.phase !== 'lobby' && d.phase !== 'final' && !possible(d.round).includes(d.phase as RoundPhase)) {
      throw new Error(`Gespeicherte Session: Phase ${d.phase} passt nicht zu Runde ${d.round}`);
    }
    d.rounds.forEach((r, i) => {
      const sr = scenario.rounds[i]!;
      const keys: string[] = isVoteRound(sr) ? sr.options.map((o) => o.key) : [];
      if (Object.values(r.votes).some((k) => !keys.includes(k))) throw new Error(`Gespeicherte Session: Runde ${i} nennt Optionen, die es im Szenario nicht gibt`);
      if (r.left !== null && !possible(i).includes(r.left)) throw new Error(`Gespeicherte Session: Runde ${i} wurde in einer Phase verlassen, die sie nicht hat`);
      if (r.game && !isGameRound(sr)) throw new Error(`Gespeicherte Session: Runde ${i} ist keine Spielrunde`);
    });

    s.round = d.round;
    s._phase = d.phase;
    for (const p of [...d.players].sort((a, b) => a.number - b.number)) {
      const group = p.group ?? pickGroup(s.groupCounts());
      s.players.set(p.device, { device: p.device, number: p.number, name: p.name, joinedAt: p.joinedAt, group });
      s.archive.record(d.code, p.device, p.number, p.name, p.joinedAt);
    }
    s.rounds = d.rounds.map((r) => ({
      votes: r.votes,
      skipped: r.skipped,
      left: r.left,
      game: r.game
        ? {
            participants: r.game.participants,
            startsAt: r.game.startsAt,
            endsAt: r.game.endsAt,
            target: r.game.target,
            redTotal: r.game.redTotal,
            taps: new Map(Object.entries(r.game.taps)),
            phish: new Map(Object.entries(r.game.phish)),
            runs: new Map(Object.entries(r.game.runs)),
            result: r.game.result,
          }
        : null,
    }));
    s.lastExport = d.lastExport ?? null;

    // Spielphasen ohne passende Spieldaten sauber auflösen
    const cur = s.rounds[s.round];
    if (cur && (s._phase === 'game_live' || s._phase === 'game_result')) {
      const sr = scenario.rounds[s.round] as ScenarioGameRound;
      if (!cur.game) s._phase = 'game_intro';
      else if (s._phase === 'game_result' && !cur.game.result) cur.game.result = s.resultOf(sr, cur.game);
    }
    return s;
  }
}
