// Spiel 2: Phishing-Welle (Spezifikation 11.7). Der ganze Lauf eines Geräts, unabhängig von React.
//
// Alles läuft lokal: Reihenfolge, Pausen und Lage der Fenster würfelt das Handy selbst, gemessen wird mit
// performance.now(). Zeitgeber springen von Frist zu Frist; kommt einer zu spät (Tab im Hintergrund,
// Bildschirm gesperrt), holt tick() alles nach: Rote Fenster, die niemand gesehen hat, gelten als
// durchgekommen, grüne als stehen gelassen. So zählt nur, was auf dem Gerät wirklich zu sehen war.
//
// Die Läufe liegen in einer Liste außerhalb von React. Wird die Ansicht neu eingehängt, spielt sie am selben
// Lauf weiter. Nach einem echten Neuladen zeigt der Merker im sessionStorage, dass die Welle schon lief.
import type { Ack, PhishingConfig, PhishRun } from '@nordlicht/shared';
import { lies, schreibe, serverJetzt } from './uhr';

export type Art = 'rot' | 'gruen';
/** zu: rot geschlossen · durch: rot durchgekommen · stehen: grün stehen gelassen · weg: grün weggetippt */
export type Ausgang = 'zu' | 'durch' | 'stehen' | 'weg';

export interface Fenster {
  nr: number;            // Position in der Welle, 0..11
  art: Art;
  text: string;
  textNr: number;        // Index in red bzw. green
  pauseMs: number;       // Pause vor dem Fenster
  x: number;             // Lage 0..1 (links … rechts), Fenster bleibt immer ganz sichtbar
  y: number;             // Lage 0..1 (oben … unten)
}

export interface Ereignis {
  id: number;
  nr: number;
  art: Art;
  fenster: Fenster;      // das Fenster, das gerade zugegangen ist (für das Ausblenden)
  ausgang: Ausgang;
  ms: number;            // Reaktionszeit (zu), Frist (durch) bzw. Strafe (weg)
  x: number | null;      // Tippstelle in der Spielfläche (nur bei Tipps)
  y: number | null;
}

export type LaufPhase = 'countdown' | 'pause' | 'fenster' | 'fertig' | 'zeitum' | 'unterbrochen';
export type Uebermittlung = 'nein' | 'laeuft' | 'ok' | 'abgelehnt';

export interface LaufStand {
  phase: LaufPhase;
  /** Startzeit der Welle (Serverzeit), bis dahin Countdown */
  startAb: number;
  nr: number;            // Nummer des sichtbaren bzw. nächsten Fensters
  fenster: Fenster | null;
  seit: number;          // performance.now(), seit dem das Fenster zu sehen ist
  ausgaenge: Ausgang[];
  closed: number;
  leaked: number;
  greenTapped: number;
  totalMs: number;       // Reaktionszeiten der roten Fenster plus Strafen, nur abgeschlossene Fenster
  ereignis: Ereignis | null;
  uebermittlung: Uebermittlung;
  gesamt: number;        // Fenster in der Welle
}

export interface Sender {
  phish: (closed: number, leaked: number) => void;
  done: (run: PhishRun) => Promise<Ack>;
}

interface Merker {
  startsAt: number;
  closed: number;
  leaked: number;
  greenTapped: number;
  totalMs: number;
  fertig: boolean;
  bestaetigt: boolean;
}

// ---- Zufall (in der Vorschau fest, für Fotos und Tests) ----
let zufall: () => number = Math.random;
/** Nur für Vorschau und Tests: feste Zufallsquelle. null stellt Math.random wieder her. */
export function setzeZufall(f: (() => number) | null): void {
  zufall = f ?? Math.random;
}

// ---- Absender: die Ansicht trägt bei jedem Rendern die aktuellen Funktionen aus useGame ein ----
let sender: Sender | null = null;
export function setzeSender(s: Sender): void {
  sender = s;
}

const WIEDERHOLEN_MS = 2000;
const NOCHMAL_FEHLER = new Set(['offline', 'timeout']);

/** Welle würfeln: alle roten und grünen Texte gemischt, je mit Pause und Lage */
export function plane(cfg: PhishingConfig): Fenster[] {
  const alle: { art: Art; text: string; textNr: number }[] = [
    ...cfg.red.map((text, textNr) => ({ art: 'rot' as const, text, textNr })),
    ...cfg.green.map((text, textNr) => ({ art: 'gruen' as const, text, textNr })),
  ];
  for (let i = alle.length - 1; i > 0; i--) {
    const j = Math.floor(zufall() * (i + 1));
    [alle[i], alle[j]] = [alle[j]!, alle[i]!];
  }
  return alle.map((f, nr) => ({
    ...f,
    nr,
    pauseMs: Math.round(cfg.pauseMinMs + zufall() * Math.max(0, cfg.pauseMaxMs - cfg.pauseMinMs)),
    x: zufall(),
    y: zufall(),
  }));
}

export class PhishLauf {
  stand: LaufStand;
  /** Zahl der eingehängten Ansichten; ohne Ansicht hält der Lauf kurz danach an */
  angehaengt = 0;
  private readonly plan: Fenster[];
  private naechstesAb = 0;
  private timer = 0;
  private takt = 0;
  private nochmal = 0;
  private gemeldet = { closed: -1, leaked: -1 };
  private gestoppt = false;
  private ereignisId = 0;
  private readonly hoerer = new Set<() => void>();

  constructor(
    readonly cfg: PhishingConfig,
    readonly startsAt: number,
    readonly endsAt: number,
    private readonly speicherKey: string,
    startAb: number,
    anfang?: { phase: 'fertig' | 'unterbrochen'; werte: Pick<Merker, 'closed' | 'leaked' | 'greenTapped' | 'totalMs'>; bestaetigt: boolean },
  ) {
    this.plan = plane(cfg);
    const gesamt = this.plan.length;
    this.stand = {
      phase: anfang?.phase ?? 'countdown',
      startAb,
      nr: 0,
      fenster: null,
      seit: 0,
      ausgaenge: [],
      closed: anfang?.werte.closed ?? 0,
      leaked: anfang?.werte.leaked ?? 0,
      greenTapped: anfang?.werte.greenTapped ?? 0,
      totalMs: anfang?.werte.totalMs ?? 0,
      ereignis: null,
      uebermittlung: anfang?.phase === 'fertig' ? (anfang.bestaetigt ? 'ok' : 'laeuft') : 'nein',
      gesamt,
    };
  }

  // ---- für useSyncExternalStore ----
  abonniere = (f: () => void) => {
    this.hoerer.add(f);
    return () => void this.hoerer.delete(f);
  };
  holeStand = () => this.stand;
  private setze(teil: Partial<LaufStand>) {
    this.stand = { ...this.stand, ...teil };
    for (const f of this.hoerer) f();
  }

  /** Zeitgeber anwerfen (mehrfach aufrufbar). Ein fertiger, unbestätigter Lauf sendet sein Ergebnis weiter. */
  starte(): void {
    if (this.gestoppt) return;
    if (this.stand.phase === 'fertig' && this.stand.uebermittlung === 'laeuft') {
      if (!this.nochmal) this.meldeErgebnis();
      return;
    }
    this.tick();
  }

  /** Alles anhalten: keine Zeitgeber, keine Sendungen mehr (Spiel vorbei, verworfen oder anderer Lauf) */
  stopp(): void {
    this.gestoppt = true;
    window.clearTimeout(this.timer);
    window.clearInterval(this.takt);
    window.clearTimeout(this.nochmal);
    this.timer = this.takt = this.nochmal = 0;
  }

  /** Server meldet das Ende der Spielzeit (over): ein laufender Lauf bricht ab */
  zeitUm(): void {
    const p = this.stand.phase;
    if (p === 'countdown' || p === 'pause' || p === 'fenster') this.brichAb();
  }

  /** Server hat das Ergebnis schon (me.game.done): nicht weiter senden */
  bestaetigt(): void {
    if (this.stand.phase !== 'fertig' || this.stand.uebermittlung === 'ok') return;
    window.clearTimeout(this.nochmal);
    this.nochmal = 0;
    this.merke(true);
    this.setze({ uebermittlung: 'ok' });
  }

  /** Das Fenster ist zum ersten Mal gemalt (rAF-Zeitpunkt): ab da läuft die Reaktionszeit */
  gesehen(nr: number, zeit: number): void {
    const s = this.stand;
    if (s.phase !== 'fenster' || s.nr !== nr) return;
    // Nur kleine Verschiebungen (ein, zwei Bilder). War die Seite verdeckt, bleibt der geplante Zeitpunkt.
    if (zeit > s.seit && zeit - s.seit < 200) {
      this.setze({ seit: zeit });
      this.tick();
    }
  }

  /** Tipp auf das sichtbare Fenster. zeit: performance.now() des Ereignisses, x/y: Stelle in der Spielfläche */
  tippe(nr: number, zeit: number, x: number | null, y: number | null): Ausgang | null {
    const s = this.stand;
    if (this.gestoppt || s.phase !== 'fenster' || !s.fenster || s.nr !== nr) return null;
    const frist = s.seit + this.dauer(s.fenster);
    if (zeit >= frist) {
      this.tick();
      return null;
    }
    const ausgang: Ausgang = s.fenster.art === 'rot' ? 'zu' : 'weg';
    this.schliesse(ausgang, Math.max(zeit, s.seit), x, y);
    this.tick();
    return ausgang;
  }

  /** Abgeschlossenes Ergebnis für den Server */
  ergebnis(): PhishRun {
    const { totalMs, closed, leaked, greenTapped } = this.stand;
    return { totalMs: Math.round(totalMs), closed, leaked, greenTapped };
  }

  /** Laufende Zeit mit dem gerade offenen roten Fenster (für die mitlaufende Uhr) */
  zeitJetzt(jetzt: number): number {
    const s = this.stand;
    if (s.phase === 'fenster' && s.fenster?.art === 'rot') {
      return s.totalMs + Math.min(this.cfg.redTimeoutMs, Math.max(0, jetzt - s.seit));
    }
    return s.totalMs;
  }

  private dauer(f: Fenster): number {
    return f.art === 'rot' ? this.cfg.redTimeoutMs : this.cfg.greenVisibleMs;
  }

  /** Zustandsmaschine bis jetzt nachziehen und den nächsten Zeitgeber stellen */
  private tick = () => {
    if (this.gestoppt) return;
    window.clearTimeout(this.timer);
    this.timer = 0;
    const jetzt = performance.now();
    const server = serverJetzt();

    if (this.stand.phase === 'countdown') {
      if (server < this.stand.startAb) {
        this.timer = window.setTimeout(this.tick, Math.min(250, this.stand.startAb - server));
        return;
      }
      this.beginne(jetzt - Math.min(server - this.stand.startAb, 1000));
    }
    const p = this.stand.phase;
    if (p !== 'pause' && p !== 'fenster') return;
    if (server >= this.endsAt) {
      this.brichAb();
      return;
    }

    // Alles Fällige nachholen
    for (;;) {
      const s = this.stand;
      if (s.phase === 'pause' && jetzt >= this.naechstesAb) {
        const f = this.plan[s.nr]!;
        this.setze({ phase: 'fenster', fenster: f, seit: this.naechstesAb });
        continue;
      }
      if (s.phase === 'fenster' && s.fenster && jetzt >= s.seit + this.dauer(s.fenster)) {
        this.schliesse(s.fenster.art === 'rot' ? 'durch' : 'stehen', s.seit + this.dauer(s.fenster), null, null);
        continue;
      }
      break;
    }
    const s = this.stand;
    if (s.phase !== 'pause' && s.phase !== 'fenster') return;
    const naechste = s.phase === 'pause' ? this.naechstesAb : s.seit + this.dauer(s.fenster!);
    const bisEnde = this.endsAt - server;
    this.timer = window.setTimeout(this.tick, Math.max(0, Math.min(naechste - jetzt, bisEnde)));
  };

  private beginne(t0: number) {
    this.naechstesAb = t0 + this.plan[0]!.pauseMs;
    this.setze({ phase: 'pause', nr: 0 });
    this.merke(false);
    // Zwischenstand etwa alle sendIntervalMs, nur bei Änderung
    this.takt = window.setInterval(() => this.meldeZwischenstand(), this.cfg.sendIntervalMs);
  }

  private schliesse(ausgang: Ausgang, zeit: number, x: number | null, y: number | null) {
    const s = this.stand;
    const f = s.fenster!;
    let { closed, leaked, greenTapped, totalMs } = s;
    let ms = 0;
    if (ausgang === 'zu') {
      ms = Math.min(this.cfg.redTimeoutMs, Math.max(0, zeit - s.seit));
      closed += 1;
    } else if (ausgang === 'durch') {
      ms = this.cfg.redTimeoutMs;
      leaked += 1;
    } else if (ausgang === 'weg') {
      ms = this.cfg.greenPenaltyMs;
      greenTapped += 1;
    }
    totalMs += ms;
    const nr = s.nr + 1;
    const ereignis: Ereignis = { id: ++this.ereignisId, nr: f.nr, art: f.art, fenster: f, ausgang, ms, x, y };
    const ausgaenge = [...s.ausgaenge, ausgang];
    if (nr >= this.plan.length) {
      this.setze({ closed, leaked, greenTapped, totalMs, ausgaenge, ereignis, nr, fenster: null, phase: 'fertig', uebermittlung: 'laeuft' });
      window.clearInterval(this.takt);
      this.takt = 0;
      this.meldeZwischenstand();
      this.merke(false);
      this.meldeErgebnis();
      return;
    }
    this.naechstesAb = zeit + this.plan[nr]!.pauseMs;
    this.setze({ closed, leaked, greenTapped, totalMs, ausgaenge, ereignis, nr, fenster: null, phase: 'pause' });
    this.merke(false);
  }

  /** endsAt erreicht oder Server meldet over: Lauf endet, nichts wird mehr geschickt */
  private brichAb() {
    window.clearTimeout(this.timer);
    window.clearInterval(this.takt);
    this.timer = this.takt = 0;
    this.setze({ phase: 'zeitum', fenster: null });
  }

  private meldeZwischenstand() {
    const { closed, leaked } = this.stand;
    if (closed === this.gemeldet.closed && leaked === this.gemeldet.leaked) return;
    if (!sender) return;
    this.gemeldet = { closed, leaked };
    sender.phish(closed, leaked);
  }

  /** phishDone mit Bestätigung; wiederholt alle 2 s, solange das Netz fehlt und die Nachlaufzeit nicht um ist */
  private meldeErgebnis = () => {
    this.nochmal = 0;
    if (this.gestoppt || this.stand.uebermittlung === 'ok') return;
    if (serverJetzt() > this.endsAt + this.cfg.graceMs) return;
    const nochmal = () => {
      if (!this.gestoppt) this.nochmal = window.setTimeout(this.meldeErgebnis, WIEDERHOLEN_MS);
    };
    if (!sender) {
      nochmal();
      return;
    }
    // Platzhalter, damit starte() während der laufenden Anfrage keine zweite anstößt
    this.nochmal = -1;
    sender.done(this.ergebnis()).then(
      (r) => {
        if (this.gestoppt || this.stand.uebermittlung === 'ok') return;
        if (r.ok) {
          this.nochmal = 0;
          this.merke(true);
          this.setze({ uebermittlung: 'ok' });
        } else if (NOCHMAL_FEHLER.has(r.error)) nochmal();
        else {
          this.nochmal = 0;
          this.setze({ uebermittlung: 'abgelehnt' });
        }
      },
      () => nochmal(),
    );
  };

  private merke(bestaetigt: boolean) {
    const { closed, leaked, greenTapped, totalMs, phase } = this.stand;
    schreibe(this.speicherKey, {
      startsAt: this.startsAt, closed, leaked, greenTapped, totalMs: Math.round(totalMs), fertig: phase === 'fertig', bestaetigt,
    } satisfies Merker);
  }
}

// ---- Liste der Läufe ----

const laeufe = new Map<string, PhishLauf>();
const schluessel = (code: string, index: number, startsAt: number) => `${code}|${index}|${startsAt}`;
/** Merker-Schlüssel aus Session-Code und Rundenindex (Spezifikation 11.10); startsAt steht im Wert */
export const merkerKey = (code: string, index: number) => `nordlicht-welle-${code}-${index}`;

/** Mindestzeit bis endsAt, damit ein Gerät ohne Merker seine Welle noch beginnt (Spezifikation 11.10) */
export const SPAET_MIN_MS = 25_000;

export type Einstieg =
  | { art: 'lauf'; lauf: PhishLauf }
  | { art: 'zuschauen' };

export interface MeinStand { playing: boolean; done: boolean; closed: number; leaked: number; greenTapped: number; totalMs: number | null }

/**
 * Lauf für dieses Spiel holen oder anlegen. Entscheidet beim ersten Mal, wie das Gerät einsteigt:
 * frisch (Countdown bis startsAt), spät ohne Merker (eigener kurzer Countdown, wenn noch genug Zeit ist),
 * nach Neuladen (Merker: fertig bzw. unterbrochen) oder gar nicht (zuschauen).
 */
export function holeLauf(code: string, index: number, cfg: PhishingConfig, startsAt: number, endsAt: number, mein: MeinStand | null): Einstieg {
  const key = schluessel(code, index, startsAt);
  const da = laeufe.get(key);
  if (da) return { art: 'lauf', lauf: da };

  const mKey = merkerKey(code, index);
  const m = lies<Merker>(mKey);
  const jetzt = serverJetzt();
  let lauf: PhishLauf | null = null;

  if (m && m.startsAt === startsAt) {
    const werte = { closed: m.closed, leaked: m.leaked, greenTapped: m.greenTapped, totalMs: m.totalMs };
    lauf = new PhishLauf(cfg, startsAt, endsAt, mKey, startsAt, {
      phase: m.fertig ? 'fertig' : 'unterbrochen',
      werte,
      bestaetigt: m.bestaetigt || !!mein?.done,
    });
  } else if (mein?.done) {
    const werte = { closed: mein.closed, leaked: mein.leaked, greenTapped: mein.greenTapped, totalMs: mein.totalMs ?? 0 };
    lauf = new PhishLauf(cfg, startsAt, endsAt, mKey, startsAt, { phase: 'fertig', werte, bestaetigt: true });
  } else if (mein && mein.closed + mein.leaked > 0) {
    // Der Server kennt schon Fenster dieses Geräts, der Merker fehlt (anderer Tab, Speicher gelöscht)
    const werte = { closed: mein.closed, leaked: mein.leaked, greenTapped: mein.greenTapped, totalMs: 0 };
    lauf = new PhishLauf(cfg, startsAt, endsAt, mKey, startsAt, { phase: 'unterbrochen', werte, bestaetigt: false });
  } else if (mein && !mein.playing) {
    return { art: 'zuschauen' };
  } else if (jetzt < startsAt) {
    lauf = new PhishLauf(cfg, startsAt, endsAt, mKey, startsAt);
  } else if (endsAt - jetzt >= SPAET_MIN_MS) {
    // Ohne Merker, Welle läuft schon: sofort beginnen, mit eigenem kurzem Countdown
    lauf = new PhishLauf(cfg, startsAt, endsAt, mKey, jetzt + cfg.countdownSec * 1000);
  } else {
    return { art: 'zuschauen' };
  }
  laeufe.set(key, lauf);
  return { art: 'lauf', lauf };
}

/** Alle Läufe außer `behalten` anhalten und vergessen (null: alle). Aufgerufen bei jedem Phasenwechsel. */
export function stoppeLaeufe(behalten: string | null = null): void {
  for (const [k, l] of laeufe) {
    if (k === behalten) continue;
    l.stopp();
    laeufe.delete(k);
  }
}
export const laufSchluessel = schluessel;

/** Ansicht hängt sich ab; ist danach eine Sekunde lang keine mehr da, hält der Lauf an */
export function loese(lauf: PhishLauf): void {
  lauf.angehaengt -= 1;
  window.setTimeout(() => {
    if (lauf.angehaengt > 0) return;
    for (const [k, l] of laeufe) if (l === lauf) laeufe.delete(k);
    lauf.stopp();
  }, 1000);
}
