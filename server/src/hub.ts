import {
  CONTROL_GAME_INTERVAL_MS,
  GAME_LIVE_HEARTBEAT_MS,
  GAME_LIVE_INTERVAL_MS,
  type Ack,
  type ControlAction,
  type ControlState,
  type GameLive,
  type PublicState,
  type Scenario,
} from '@nordlicht/shared';
import type { Session } from './session.js';

// Vermittelt zwischen Session (reiner Zustand) und den Verbindungen: Wann geht welche Nachricht raus,
// wann wird gespeichert, wann endet ein Spiel (Spezifikation, Abschnitte 9 und 11.8).
// Keine Sockets: app.ts liefert die Ausgänge (Outbound), Tests einen Mitschnitt. Zeitgeber laufen über
// setTimeout/setInterval und Date.now(), damit vitest-Fake-Timer greifen.

/** Ausgänge zu den Verbindungen. */
export interface Outbound {
  state(s: PublicState): void; // an alle
  control(c: ControlState): void; // an angemeldete Control-Verbindungen
  me(device: string): void; // an alle Verbindungen dieses Geräts (die App berechnet meState)
  meAll(): void; // an alle Geräte
  game(g: GameLive): void; // Kanal `game` an alle
}

/** Speichern (Store oder Attrappe im Test). */
export interface Saver {
  saveNow(s: Session): void;
  saveSoon(s: Session): void;
  flush(s: Session): void;
}

/** state bei Stimmen und Beitritten höchstens alle 250 ms (Abschnitt 9). */
export const STATE_INTERVAL_MS = 250;

export class Hub {
  private lastState = 0;
  private stateTimer: NodeJS.Timeout | null = null;
  private ticker: NodeJS.Timeout | null = null;
  private deadlineTimer: NodeJS.Timeout | null = null;
  private lastLive = 0;
  private liveDirty = false;
  private lastOver = false;
  private lastControl = 0;
  private controlDirty = false;

  constructor(readonly session: Session, private store: Saver, private out: Outbound) {}

  /** Nach dem Laden aufrufen: Ein gespeichertes Spiel in game_live läuft weiter oder wird sofort ausgewertet. */
  start(): void {
    this.syncGame();
  }

  // ---- Senden ----

  /**
   * state an alle und ControlState an die Moderation. Während game_live geht ControlState außerhalb
   * von Phasenwechseln höchstens einmal pro Sekunde (über den Takt).
   */
  private emitState(phaseChange: boolean): void {
    if (this.stateTimer) {
      clearTimeout(this.stateTimer);
      this.stateTimer = null;
    }
    const now = Date.now();
    this.lastState = now;
    this.out.state(this.session.publicState(now));
    if (phaseChange || this.session.phase !== 'game_live') this.emitControl(now);
    else this.controlDirty = true;
  }

  private emitControl(now: number): void {
    this.lastControl = now;
    this.controlDirty = false;
    this.out.control(this.session.controlState(now));
  }

  /** Stimmen und Beitritte: höchstens alle 250 ms. */
  private emitStateSoon(): void {
    if (this.stateTimer) return;
    this.stateTimer = setTimeout(() => this.emitState(false), Math.max(0, this.lastState + STATE_INTERVAL_MS - Date.now()));
  }

  /** Phasenwechsel: sofort speichern und an alle senden, Spieltakt anpassen. */
  private phaseChanged(): void {
    this.store.saveNow(this.session);
    this.emitState(true);
    this.out.meAll();
    this.syncGame();
  }

  /** Aktueller Stand des Kanals `game` für neue Verbindungen, sonst null. */
  currentLive(): GameLive | null {
    return this.session.gameLive(Date.now());
  }

  /** ControlState für eine frisch angemeldete Moderation. */
  controlNow(): ControlState {
    return this.session.controlState(Date.now());
  }

  // ---- Eingänge ----

  join(device: string, name: unknown): Ack {
    const r = this.session.join(device, name);
    if (r.ok) {
      this.store.saveSoon(this.session);
      this.out.me(device);
      this.emitStateSoon();
    }
    return r;
  }

  vote(device: string, option: unknown): Ack {
    const r = this.session.vote(device, option);
    if (r.ok) {
      this.store.saveSoon(this.session);
      this.out.me(device);
      this.emitStateSoon();
    }
    return r;
  }

  /** 'game:taps': kein state, nur Kanal `game` (gedrosselt), Moderation höchstens einmal pro Sekunde. */
  taps(device: string, p: unknown): void {
    if (this.session.taps(device, p, Date.now())) this.progressChanged();
  }

  phish(device: string, p: unknown): void {
    if (this.session.phish(device, p, Date.now())) this.progressChanged();
  }

  phishDone(device: string, p: unknown): Ack {
    const r = this.session.phishDone(device, p, Date.now());
    if (r.changed) {
      this.progressChanged();
      this.out.me(device);
    }
    if (r.allDone) this.finishGame();
    return r.ack;
  }

  private progressChanged(): void {
    this.liveDirty = true;
    this.controlDirty = true;
    this.store.saveSoon(this.session); // höchstens alle 500 ms
  }

  /** Aktion der Moderation außer reset (den macht app.ts mit Szenario und Namensliste über reset()). */
  action(a: ControlAction): Ack {
    // "Spiel beenden" von Hand: wie beim Zeitende zuerst over: true auf dem Kanal `game`
    const ending = (a as { type?: unknown })?.type === 'next' ? this.session.gameLive(Date.now()) : null;
    const r = this.session.action(a);
    if (r.ok && ending) this.out.game({ ...ending, over: true });
    if (!r.ok) return r;
    if (a.type === 'media') this.emitState(true); // kein Phasenwechsel, mediaPlay wird nicht gespeichert
    else if (a.type === 'clearParticipants') {
      this.store.saveNow(this.session);
      this.emitControl(Date.now());
    } else this.phaseChanged();
    return r;
  }

  reset(newCode: boolean, scenario?: Scenario): void {
    this.session.reset(newCode, scenario);
    this.phaseChanged();
  }

  // ---- Spieltakt ----

  /** Startet bzw. stoppt Takt und Endzeitgeber passend zur Phase. Bei jedem Phasenwechsel neu aufgesetzt. */
  private syncGame(): void {
    this.stopGameTimers();
    const deadline = this.session.gameDeadline();
    if (deadline === null) return;
    const now = Date.now();
    if (now >= deadline || this.session.gameAllDone()) {
      this.finishGame();
      return;
    }
    this.lastOver = false;
    this.emitLive(now);
    this.ticker = setInterval(() => this.tick(), GAME_LIVE_INTERVAL_MS);
    this.deadlineTimer = setTimeout(() => this.finishGame(), deadline - now);
  }

  private stopGameTimers(): void {
    if (this.ticker) clearInterval(this.ticker);
    if (this.deadlineTimer) clearTimeout(this.deadlineTimer);
    this.ticker = null;
    this.deadlineTimer = null;
  }

  /** Alle 200 ms: Kanal `game` bei Änderung (spätestens alle 2 s), Moderation höchstens einmal pro Sekunde. */
  private tick(): void {
    const now = Date.now();
    const live = this.session.gameLive(now);
    if (!live) return;
    if (this.liveDirty || live.over !== this.lastOver || now - this.lastLive >= GAME_LIVE_HEARTBEAT_MS) this.sendLive(live, now);
    if (this.controlDirty && now - this.lastControl >= CONTROL_GAME_INTERVAL_MS) this.emitControl(now);
  }

  private emitLive(now: number): void {
    const live = this.session.gameLive(now);
    if (live) this.sendLive(live, now);
  }

  private sendLive(live: GameLive, now: number): void {
    this.lastLive = now;
    this.liveDirty = false;
    this.lastOver = live.over;
    this.out.game(live);
  }

  /** Spielende per Zeit oder weil alle fertig sind: zuletzt over: true senden, dann auswerten. */
  private finishGame(): void {
    this.stopGameTimers();
    const live = this.session.gameLive(Date.now());
    if (!live) return;
    this.out.game({ ...live, over: true });
    if (this.session.finishGame()) this.phaseChanged();
  }

  close(): void {
    this.stopGameTimers();
    if (this.stateTimer) clearTimeout(this.stateTimer);
    this.stateTimer = null;
  }
}
