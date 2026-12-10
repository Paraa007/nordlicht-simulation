import { randomInt } from 'node:crypto';
import { z } from 'zod';
import {
  computeTimeline,
  evaluateFinal,
  kpiViews,
  roundNumber,
  scoredRoundCount,
  startValues,
  tally,
  type Ack,
  type ControlAction,
  type ControlState,
  type Effects,
  type MeState,
  type OptionKey,
  type Phase,
  type PublicState,
  type RoundView,
  type Scenario,
  type VoteView,
} from '@nordlicht/shared';
import { ParticipantArchive } from './archive.js';

// Spielzustand einer Session (Spezifikation, Abschnitte 5, 6, 8). Keine Ein- und Ausgabe.

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const MAX_DEVICES = 150;
const NAME_MAX = 20;

type RoundPhase = 'intro' | 'voting' | 'closed' | 'revealed' | 'reaction';
const ROUND_PHASES: Phase[] = ['intro', 'voting', 'closed', 'revealed', 'reaction'];

interface RoundState {
  votes: Record<string, OptionKey>; // Gerät → Option
  winner: OptionKey | null;
  tie: OptionKey[] | null;
  overridden: boolean;
  skipped: boolean;
  left: RoundPhase | null; // Phase, in der die Runde verlassen wurde; Ziel für `back` aus der Folgerunde
}

interface Player {
  device: string;
  number: number;
  name: string;
  joinedAt: string;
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

const validDevice = (d: unknown): d is string => typeof d === 'string' && d.length >= 1 && d.length <= 100;

// Schema für gespeicherte Sessions (data/session.json). Felder älterer Stände (allowed, runoff) werden ignoriert.
const optionKey = z.enum(['A', 'B', 'C', 'D']);
const roundPhase = z.enum(['intro', 'voting', 'closed', 'revealed', 'reaction']);
const dataSchema = z.object({
  v: z.literal(1),
  code: z.string().regex(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/),
  phase: z.enum(['lobby', 'intro', 'voting', 'closed', 'revealed', 'reaction', 'final']),
  round: z.number().int(),
  players: z.array(z.object({ device: z.string().min(1).max(100), number: z.number().int().min(1), name: z.string(), joinedAt: z.string() })).max(MAX_DEVICES),
  rounds: z.array(
    z.object({
      votes: z.record(z.string(), optionKey),
      winner: optionKey.nullable(),
      tie: z.array(optionKey).nullable(),
      overridden: z.boolean(),
      skipped: z.boolean(),
      left: roundPhase.nullable(),
    }),
  ),
});
export type SessionData = z.infer<typeof dataSchema>;

export class Session {
  code: string;
  phase: Phase = 'lobby';
  private round = -1; // Index in scenario.rounds; -1 in der Lobby, in final die letzte Runde
  private players = new Map<string, Player>();
  private rounds: RoundState[];

  /** Namensarchiv über alle Durchgänge; übersteht Reset und wird getrennt gespeichert. */
  readonly archive: ParticipantArchive;

  constructor(public scenario: Scenario, code?: string, archive?: ParticipantArchive) {
    this.archive = archive ?? new ParticipantArchive();
    this.code = code ?? newCode(undefined, this.archive.codes());
    this.rounds = this.freshRounds();
  }

  private freshRounds(): RoundState[] {
    return this.scenario.rounds.map(() => ({
      votes: {},
      winner: null,
      tie: null,
      overridden: false,
      skipped: false,
      left: null,
    }));
  }

  private get inRound(): boolean {
    return ROUND_PHASES.includes(this.phase);
  }

  private get current(): RoundState | null {
    return this.inRound ? this.rounds[this.round]! : null;
  }

  private get isLast(): boolean {
    return this.round >= this.scenario.rounds.length - 1;
  }

  // ---- Teilnehmende ----

  join(device: string, name: string): Ack {
    if (!validDevice(device)) return fail('Ungültige Geräte-Kennung');
    const clean = cleanName(name);
    if (!clean) return fail(`Bitte gib einen Vornamen mit 1 bis ${NAME_MAX} Zeichen ein`);
    let p = this.players.get(device);
    if (p) {
      p.name = clean; // Namensänderung, Nummer bleibt
    } else {
      if (this.players.size >= MAX_DEVICES) return fail(`Die Session ist voll (höchstens ${MAX_DEVICES} Geräte)`);
      p = { device, number: this.players.size + 1, name: clean, joinedAt: new Date().toISOString() };
      this.players.set(device, p);
    }
    this.archive.record(this.code, device, p.number, p.name, p.joinedAt);
    return ok;
  }

  vote(device: string, option: OptionKey): Ack {
    const r = this.current;
    if (this.phase !== 'voting' || !r) return fail('Die Abstimmung ist gerade nicht offen');
    if (!this.players.has(device)) return fail('Bitte tritt zuerst mit deinem Vornamen bei');
    if (!this.optionKeys(this.round).includes(option)) return fail('Diese Option steht nicht zur Wahl');
    r.votes[device] = option;
    return ok;
  }

  // ---- Moderation ----

  action(a: ControlAction): Ack {
    switch (a?.type) {
      case 'next': return this.next();
      case 'back': return this.back();
      case 'skipRound': return this.skipRound();
      case 'override': return this.override(a.option);
      case 'reset':
        if (typeof a.newCode !== 'boolean') return fail('Reset braucht die Angabe newCode');
        this.reset(a.newCode);
        return ok;
      case 'clearParticipants':
        this.archive.keepOnly(this.code);
        return ok;
      default: return fail('Unbekannte Aktion');
    }
  }

  /**
   * Zurück in die Lobby, Stimmen und Entscheidungen weg. Optional mit neu geladenem Szenario.
   * newCode true: neuer Session-Code, alle Beitritte weg. false: Code und Beitritte (Name, Nummer) bleiben.
   * Das Namensarchiv bleibt in beiden Fällen.
   */
  reset(newSessionCode: boolean, scenario?: Scenario): void {
    if (scenario) this.scenario = scenario;
    if (newSessionCode) {
      this.code = newCode(this.code, this.archive.codes());
      this.players.clear();
    }
    this.phase = 'lobby';
    this.round = -1;
    this.rounds = this.freshRounds();
  }

  private next(): Ack {
    const r = this.current;
    switch (this.phase) {
      case 'lobby':
        this.round = 0;
        this.phase = 'intro';
        return ok;
      case 'intro':
        this.phase = 'voting';
        return ok;
      case 'voting': {
        // Schließen: mit klarer Mehrheit direkt in den Verlauf, sonst (Gleichstand, keine Stimme) in closed
        const t = tally(this.counts(this.round), this.optionKeys(this.round));
        r!.winner = t.winner;
        r!.tie = t.tie;
        r!.overridden = false;
        this.phase = t.winner ? 'revealed' : 'closed';
        return ok;
      }
      case 'closed':
        if (!r!.winner) return fail('Kein eindeutiges Ergebnis: bitte unter „Eingreifen“ eine Option festlegen');
        this.phase = 'revealed';
        return ok;
      case 'revealed':
        if (this.showsReaction(this.round)) this.phase = 'reaction';
        else this.leaveRound();
        return ok;
      case 'reaction':
        this.leaveRound();
        return ok;
      default:
        return fail('Das Spiel ist zu Ende, neu starten mit Reset');
    }
  }

  private leaveRound(): void {
    this.rounds[this.round]!.left = this.phase as RoundPhase;
    if (this.isLast) {
      this.phase = 'final';
    } else {
      this.round++;
      this.phase = 'intro';
    }
  }

  /**
   * Eine Phase zurück, Stimmen bleiben erhalten. Entscheidungen bei Randfällen:
   * - intro der ersten Runde → lobby.
   * - intro einer späteren Runde bzw. final → die vorige (bzw. letzte) Runde in genau der Phase,
   *   in der sie verlassen wurde (reaction, revealed oder bei übersprungenen Runden die Phase des
   *   Überspringens). Ein Überspringen wird dabei rückgängig gemacht.
   * - voting → intro, Stimmen bleiben.
   * - closed und revealed → voting öffnet wieder; Sieger, Gleichstand und Override werden aufgehoben,
   *   die Wirkung der Runde verschwindet damit aus Kennzahlen und Verlauf.
   * - reaction → revealed.
   */
  private back(): Ack {
    const r = this.current;
    switch (this.phase) {
      case 'lobby':
        return fail('Weiter zurück geht es nicht');
      case 'intro':
        if (this.round === 0) {
          this.round = -1;
          this.phase = 'lobby';
        } else {
          this.returnTo(this.round - 1);
        }
        return ok;
      case 'voting':
        this.phase = 'intro';
        return ok;
      case 'closed':
      case 'revealed':
        r!.winner = null;
        r!.tie = null;
        r!.overridden = false;
        this.phase = 'voting';
        return ok;
      case 'reaction':
        this.phase = 'revealed';
        return ok;
      case 'final':
        this.returnTo(this.round);
        return ok;
    }
  }

  private returnTo(index: number): void {
    const r = this.rounds[index]!;
    this.round = index;
    this.phase = r.left ?? (r.winner ? 'revealed' : 'intro');
    r.skipped = false;
    r.left = null;
  }

  private override(option: OptionKey): Ack {
    const r = this.current;
    if (!r || (this.phase !== 'voting' && this.phase !== 'closed')) return fail('Festlegen geht nur während oder nach der Abstimmung');
    if (!this.optionKeys(this.round).includes(option)) return fail('Diese Option gibt es in dieser Runde nicht');
    r.winner = option;
    r.tie = null;
    r.overridden = true;
    this.phase = 'revealed'; // schließt eine laufende Abstimmung und zeigt sofort den Verlauf
    return ok;
  }

  private skipRound(): Ack {
    const r = this.current;
    if (!r) return fail('Überspringen geht nur während einer Runde');
    r.skipped = true;
    this.leaveRound();
    return ok;
  }

  // ---- Ansichten ----

  /** Kommt nach dem Verlauf noch der Schritt "Reaktion zeigen"? Nur mit showReactions: true und Text. */
  private showsReaction(index: number): boolean {
    return this.scenario.showReactions && !!this.reactionOf(index);
  }

  private reactionOf(index: number) {
    const r = this.rounds[index]!;
    if (!r.winner) return undefined;
    return this.scenario.rounds[index]!.options.find((o) => o.key === r.winner)?.reaction;
  }

  private optionKeys(index: number): OptionKey[] {
    return this.scenario.rounds[index]!.options.map((o) => o.key);
  }

  private counts(index: number): Partial<Record<OptionKey, number>> {
    const counts: Partial<Record<OptionKey, number>> = {};
    for (const key of this.optionKeys(index)) counts[key] = 0;
    for (const option of Object.values(this.rounds[index]!.votes)) if (counts[option] !== undefined) counts[option]!++;
    return counts;
  }

  /** Entscheidungen der Runden, deren Verlauf schon gezeigt wurde (für Spiellogik, Verlauf und Bilanz). */
  private decisions(): (OptionKey | null)[] {
    return this.rounds.map((r, i) => {
      if (r.skipped || !r.winner) return null;
      if (this.phase === 'final' || i < this.round) return r.winner;
      if (i === this.round && (this.phase === 'revealed' || this.phase === 'reaction')) return r.winner;
      return null;
    });
  }

  publicState(): PublicState {
    const s = this.scenario;
    const decisions = this.decisions();
    const tl = computeTimeline(s, decisions);
    const r = this.current;
    const resolved = this.phase === 'revealed' || this.phase === 'reaction';
    let values: Effects;
    if (this.phase === 'lobby') values = startValues(s);
    else if (this.phase === 'final') values = tl.values;
    else values = resolved ? tl.rounds[this.round]!.after : tl.rounds[this.round]!.before;

    let round: RoundView | null = null;
    let votes: VoteView | null = null;
    if (r) {
      const sr = s.rounds[this.round]!;
      round = {
        index: this.round,
        id: sr.id,
        number: roundNumber(s, this.round),
        total: scoredRoundCount(s),
        practice: sr.practice === true,
        title: sr.title,
        situation: sr.situation,
        question: sr.question,
        options: sr.options.map((o) => (o.description ? { key: o.key, label: o.label, description: o.description } : { key: o.key, label: o.label })),
      };
      if (this.phase !== 'intro') {
        const counts = this.counts(this.round);
        votes = {
          total: Object.values(counts).reduce((a, b) => a + b, 0),
          counts,
          winner: this.phase === 'voting' ? null : r.winner,
          tie: this.phase === 'closed' ? r.tie : null,
          overridden: this.phase === 'voting' ? false : r.overridden,
        };
      }
    }

    const reaction = this.phase === 'reaction' ? this.reactionOf(this.round) : undefined;
    return {
      sessionCode: this.code,
      title: s.meta.title,
      client: s.meta.client,
      phase: this.phase,
      playerCount: this.players.size,
      round,
      votes,
      kpis: kpiViews(s, values),
      history: tl.history,
      reveal: resolved ? tl.rounds[this.round]!.reveal : null,
      reaction: reaction
        ? { type: reaction.type, ...(reaction.source ? { source: reaction.source } : {}), title: reaction.title, text: reaction.text }
        : null,
      final: this.phase === 'final' ? evaluateFinal(s, decisions) : null,
    };
  }

  meState(device: string): MeState {
    const p = this.players.get(device);
    if (!p) return { joined: false, name: null, number: null, vote: null };
    return { joined: true, name: p.name, number: p.number, vote: this.current?.votes[device] ?? null };
  }

  controlState(): ControlState {
    const r = this.current;
    const phase = this.phase;
    const leaveLabel = this.isLast ? 'Bilanz zeigen' : 'Nächste Runde';
    const labels: Record<Phase, string> = {
      lobby: 'Spiel starten',
      intro: 'Abstimmung öffnen',
      voting: 'Abstimmung schließen',
      closed: 'Verlauf zeigen',
      revealed: r && this.showsReaction(this.round) ? 'Reaktion zeigen' : leaveLabel,
      reaction: leaveLabel,
      final: 'Spiel beendet',
    };
    return {
      canNext: phase === 'closed' ? !!r?.winner : phase !== 'final',
      canBack: phase !== 'lobby',
      canOverride: phase === 'voting' || phase === 'closed',
      canSkip: this.inRound,
      nextLabel: labels[phase],
      counts: r ? this.counts(this.round) : {},
      players: [...this.players.values()].map((p) => ({ number: p.number, name: p.name })),
      participants: this.archive.list(),
    };
  }

  // ---- Speichern und Laden ----

  toJSON(): SessionData {
    return {
      v: 1,
      code: this.code,
      phase: this.phase,
      round: this.round,
      players: [...this.players.values()].map((p) => ({ ...p })),
      rounds: this.rounds.map((r) => ({ ...r, votes: { ...r.votes }, tie: r.tie ? [...r.tie] : null })),
    };
  }

  /**
   * Lädt einen gespeicherten Stand. Wirft einen Fehler, wenn er nicht zum Szenario passt.
   * Beigetretene Geräte, die im Archiv fehlen, werden dort nachgetragen.
   */
  static fromJSON(scenario: Scenario, data: unknown, archive?: ParticipantArchive): Session {
    const d = dataSchema.parse(data);
    const n = scenario.rounds.length;
    if (d.rounds.length !== n) throw new Error(`Gespeicherte Session hat ${d.rounds.length} Runden, das Szenario ${n}`);
    if (d.phase === 'lobby' ? d.round !== -1 : d.round < 0 || d.round >= n) throw new Error('Gespeicherte Session: Rundennummer passt nicht zur Phase');
    if (d.phase === 'final' && d.round !== n - 1) throw new Error('Gespeicherte Session: final muss auf der letzten Runde stehen');
    d.rounds.forEach((r, i) => {
      const keys = scenario.rounds[i]!.options.map((o) => o.key);
      const used = [...Object.values(r.votes), ...(r.tie ?? []), ...(r.winner ? [r.winner] : [])];
      if (used.some((k) => !keys.includes(k))) throw new Error(`Gespeicherte Session: Runde ${i} nennt Optionen, die es im Szenario nicht gibt`);
    });
    const s = new Session(scenario, d.code, archive);
    s.phase = d.phase;
    s.round = d.round;
    for (const p of d.players) {
      s.players.set(p.device, { ...p });
      s.archive.record(d.code, p.device, p.number, p.name, p.joinedAt);
    }
    s.rounds = d.rounds.map((r) => ({ votes: r.votes, winner: r.winner, tie: r.tie, overridden: r.overridden, skipped: r.skipped, left: r.left }));
    // Ab revealed braucht die aktuelle Runde einen Sieger
    const cur = s.current;
    if ((d.phase === 'revealed' || d.phase === 'reaction') && !cur?.winner) throw new Error('Gespeicherte Session: Runde im Verlauf ohne Sieger');
    return s;
  }
}
