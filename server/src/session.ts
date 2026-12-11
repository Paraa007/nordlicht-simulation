import { randomInt } from 'node:crypto';
import { z } from 'zod';
import {
  computeTimeline,
  evaluateFinal,
  hasPractice,
  isActiveRound,
  kpiViews,
  roundNumber,
  scoredRoundCount,
  startValues,
  type Ack,
  type ControlAction,
  type ControlState,
  type Effects,
  type MeState,
  type OptionKey,
  type Phase,
  type PublicState,
  type RoundView,
  type RoundVotes,
  type Scenario,
  type VoteView,
} from '@nordlicht/shared';
import { ParticipantArchive } from './archive.js';

// Spielzustand einer Session (Spezifikation, Abschnitte 5, 6, 8). Keine Ein- und Ausgabe.

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const MAX_DEVICES = 150;
const NAME_MAX = 20;

type RoundPhase = 'intro' | 'voting' | 'revealed' | 'reaction';
const ROUND_PHASES: Phase[] = ['intro', 'voting', 'revealed', 'reaction'];

interface RoundState {
  votes: Record<string, OptionKey>; // Gerät → Option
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

// Schema für gespeicherte Sessions (data/session.json). Felder älterer Stände (allowed, runoff, winner,
// tie, overridden) werden ignoriert. Die frühere Phase `closed` wird als `voting` geladen, die Stimmen bleiben.
const optionKey = z.enum(['A', 'B', 'C', 'D']);
const fromClosed = <T extends string>(p: T | 'closed') => (p === 'closed' ? 'voting' : p);
const roundPhase = z.enum(['intro', 'voting', 'closed', 'revealed', 'reaction']).transform(fromClosed);
const dataSchema = z.object({
  v: z.literal(1),
  code: z.string().regex(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/),
  phase: z.enum(['lobby', 'intro', 'voting', 'closed', 'revealed', 'reaction', 'final']).transform(fromClosed),
  round: z.number().int(),
  players: z.array(z.object({ device: z.string().min(1).max(100), number: z.number().int().min(1), name: z.string(), joinedAt: z.string() })).max(MAX_DEVICES),
  rounds: z.array(
    z.object({
      votes: z.record(z.string(), optionKey),
      skipped: z.boolean(),
      left: roundPhase.nullable(),
    }),
  ),
  // Zuletzt beim Reset gespeicherte Namensliste; fehlt in älteren Ständen
  lastExport: z.object({ file: z.string().min(1).max(200), count: z.number().int().min(0) }).nullable().optional(),
});
export type SessionData = z.input<typeof dataSchema>;

export class Session {
  code: string;
  phase: Phase = 'lobby';
  private round = -1; // Index in scenario.rounds; -1 in der Lobby, in final die letzte Runde
  private players = new Map<string, Player>();
  private rounds: RoundState[];

  /** Zuletzt beim Reset gespeicherte Namensliste (Dateiname, Zahl der Namen); setzt der Server. */
  lastExport: ControlState['lastExport'] = null;

  /** Namensarchiv über alle Durchgänge; übersteht Reset und wird getrennt gespeichert. */
  readonly archive: ParticipantArchive;

  constructor(public scenario: Scenario, code?: string, archive?: ParticipantArchive) {
    this.archive = archive ?? new ParticipantArchive();
    this.code = code ?? newCode(undefined, this.archive.codes());
    this.rounds = this.freshRounds();
  }

  private freshRounds(): RoundState[] {
    return this.scenario.rounds.map(() => ({ votes: {}, skipped: false, left: null }));
  }

  private get inRound(): boolean {
    return ROUND_PHASES.includes(this.phase);
  }

  private get current(): RoundState | null {
    return this.inRound ? this.rounds[this.round]! : null;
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

  private get isLast(): boolean {
    return this.nextActive(this.round) === null;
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

  /** Beigetretene des laufenden Durchgangs mit Code, nach Spielernummer aufsteigend (für die Namensliste beim Reset). */
  roster(): { code: string; number: number; name: string; joinedAt: string }[] {
    return [...this.players.values()]
      .sort((a, b) => a.number - b.number)
      .map((p) => ({ code: this.code, number: p.number, name: p.name, joinedAt: p.joinedAt }));
  }

  // ---- Moderation ----

  action(a: ControlAction): Ack {
    switch (a?.type) {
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
    switch (this.phase) {
      case 'lobby':
        this.round = this.nextActive(-1)!;
        this.phase = 'intro';
        return ok;
      case 'intro':
        this.phase = 'voting';
        return ok;
      case 'voting':
        // Schließen führt immer direkt in den Verlauf, auch ohne Stimme (dann Wirkung 0)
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
    const next = this.nextActive(this.round);
    if (next === null) {
      this.phase = 'final';
    } else {
      this.round = next;
      this.phase = 'intro';
    }
  }

  /**
   * Eine Phase zurück, Stimmen bleiben erhalten. Entscheidungen bei Randfällen:
   * - intro der ersten Runde im Ablauf → lobby.
   * - intro einer späteren Runde bzw. final → die vorige (bzw. letzte) Runde in genau der Phase,
   *   in der sie verlassen wurde (reaction, revealed oder bei übersprungenen Runden die Phase des
   *   Überspringens). Ein Überspringen wird dabei rückgängig gemacht.
   * - voting → intro, Stimmen bleiben.
   * - revealed → voting öffnet wieder; die Wirkung der Runde verschwindet aus Kennzahlen und Verlauf.
   * - reaction → revealed.
   */
  private back(): Ack {
    switch (this.phase) {
      case 'lobby':
        return fail('Weiter zurück geht es nicht');
      case 'intro': {
        const prev = this.prevActive(this.round);
        if (prev === null) {
          this.round = -1;
          this.phase = 'lobby';
        } else {
          this.returnTo(prev);
        }
        return ok;
      }
      case 'voting':
        this.phase = 'intro';
        return ok;
      case 'revealed':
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
    this.phase = r.left ?? 'intro';
    r.skipped = false;
    r.left = null;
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

  /**
   * Reaktion einer Runde: Es gibt keinen Gewinner, gezeigt wird der Text-Baustein der Option mit den
   * meisten Stimmen (bei gleich vielen die frühere Option). Ohne Stimmen gibt es keine Reaktion.
   */
  private reactionOf(index: number) {
    const counts = this.counts(index);
    let best: OptionKey | null = null;
    for (const key of this.optionKeys(index)) if ((counts[key] ?? 0) > (best ? (counts[best] ?? 0) : 0)) best = key;
    if (!best) return undefined;
    return this.scenario.rounds[index]!.options.find((o) => o.key === best)?.reaction;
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

  /**
   * Stimmen der Runden, deren Verlauf schon gezeigt wurde (für Spiellogik, Verlauf und Bilanz).
   * null für offene, übersprungene und abgeschaltete Runden.
   */
  private scoredVotes(): RoundVotes[] {
    return this.rounds.map((r, i) => {
      if (r.skipped || !isActiveRound(this.scenario, i)) return null;
      if (this.phase === 'final' || i < this.round) return this.counts(i);
      if (i === this.round && (this.phase === 'revealed' || this.phase === 'reaction')) return this.counts(i);
      return null;
    });
  }

  publicState(): PublicState {
    const s = this.scenario;
    const votesByRound = this.scoredVotes();
    const tl = computeTimeline(s, votesByRound);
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
        votes = { total: Object.values(counts).reduce((a, b) => a + b, 0), counts };
      }
    }

    const reaction = this.phase === 'reaction' ? this.reactionOf(this.round) : undefined;
    return {
      sessionCode: this.code,
      title: s.meta.title,
      client: s.meta.client,
      phase: this.phase,
      playerCount: this.players.size,
      hasPractice: hasPractice(s),
      round,
      votes,
      kpis: kpiViews(s, values),
      history: tl.history,
      reveal: resolved ? tl.rounds[this.round]!.reveal : null,
      reaction: reaction
        ? { type: reaction.type, ...(reaction.source ? { source: reaction.source } : {}), title: reaction.title, text: reaction.text }
        : null,
      final: this.phase === 'final' ? evaluateFinal(s, votesByRound) : null,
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
      intro: 'Frage zeigen', // zeigt Frage und Antworten und öffnet zugleich die Abstimmung
      voting: 'Abstimmung schließen',
      revealed: r && this.showsReaction(this.round) ? 'Reaktion zeigen' : leaveLabel,
      reaction: leaveLabel,
      final: 'Spiel beendet',
    };
    return {
      canNext: phase !== 'final',
      canBack: phase !== 'lobby',
      canSkip: this.inRound,
      nextLabel: labels[phase],
      counts: r ? this.counts(this.round) : {},
      players: [...this.players.values()].map((p) => ({ number: p.number, name: p.name })),
      participants: this.archive.list(),
      lastExport: this.lastExport ? { ...this.lastExport } : null,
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
      rounds: this.rounds.map((r) => ({ votes: { ...r.votes }, skipped: r.skipped, left: r.left })),
      lastExport: this.lastExport ? { ...this.lastExport } : null,
    };
  }

  /**
   * Lädt einen gespeicherten Stand. Wirft einen Fehler, wenn er nicht zum Szenario passt.
   * Beigetretene Geräte, die im Archiv fehlen, werden dort nachgetragen.
   * Ältere Stände mit Phase `closed` und Feldern winner, tie, overridden laden als `voting`, Stimmen bleiben.
   */
  static fromJSON(scenario: Scenario, data: unknown, archive?: ParticipantArchive): Session {
    const d = dataSchema.parse(data);
    const n = scenario.rounds.length;
    if (d.rounds.length !== n) throw new Error(`Gespeicherte Session hat ${d.rounds.length} Runden, das Szenario ${n}`);
    if (d.phase === 'lobby' ? d.round !== -1 : d.round < 0 || d.round >= n) throw new Error('Gespeicherte Session: Rundennummer passt nicht zur Phase');
    if (d.phase === 'final' && d.round !== n - 1) throw new Error('Gespeicherte Session: final muss auf der letzten Runde stehen');
    if (d.phase !== 'lobby' && d.phase !== 'final' && !isActiveRound(scenario, d.round)) {
      throw new Error('Gespeicherte Session steht in der Proberunde, die ist aber abgeschaltet (practiceRound: false)');
    }
    d.rounds.forEach((r, i) => {
      const keys = scenario.rounds[i]!.options.map((o) => o.key);
      if (Object.values(r.votes).some((k) => !keys.includes(k))) throw new Error(`Gespeicherte Session: Runde ${i} nennt Optionen, die es im Szenario nicht gibt`);
    });
    const s = new Session(scenario, d.code, archive);
    s.phase = d.phase;
    s.round = d.round;
    for (const p of d.players) {
      s.players.set(p.device, { ...p });
      s.archive.record(d.code, p.device, p.number, p.name, p.joinedAt);
    }
    s.rounds = d.rounds.map((r) => ({ votes: r.votes, skipped: r.skipped, left: r.left }));
    s.lastExport = d.lastExport ?? null;
    return s;
  }
}
