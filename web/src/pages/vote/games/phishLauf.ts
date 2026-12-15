// Spiel 2: Phishing-Welle (Spezifikation 11.7). Der ganze Lauf eines Geräts, unabhängig von React.
//
// Der Zeitplan steht vorab fest (planeWelle aus einem Startwert): wann jede Meldung startet, wie lange sie
// fliegt, woher sie kommt. Meldungen starten nach der Uhr, egal ob die vorige noch im Bild ist. Gemessen wird
// mit performance.now(). Die Ansicht ruft tick() in jedem Bild auf; zusätzlich springt ein Zeitgeber von
// Frist zu Frist. Kommt er zu spät (Tab im Hintergrund, Bildschirm gesperrt), holt tick() alles nach: Rote
// Meldungen, die in der Zeit abgelaufen sind, gelten als durchgekommen, grüne als durchgelassen.
//
// Die Läufe liegen in einer Liste außerhalb von React. Wird die Ansicht neu eingehängt, spielt sie am selben
// Lauf weiter. Nach einem echten Neuladen zeigt der Merker im sessionStorage, dass die Welle schon lief.
import type { Ack, PhishingConfig, PhishRun } from '@nordlicht/shared';
// Direkt aus der Datei, nicht über @nordlicht/shared: das zöge das Schema samt zod ins Handy-Paket
import { planeWelle, welleDehnung, welleEndeMs, type WelleMeldung } from '../../../../../shared/src/welle';
import { lies, schreibe, serverJetzt } from './uhr';

export type Art = 'rot' | 'gruen';
/** zu: rot abgewehrt · durch: rot durchgekommen · stehen: grün durchgelassen · weg: grün weggetippt */
export type Ausgang = 'zu' | 'durch' | 'stehen' | 'weg';

export interface Meldung extends WelleMeldung {
  text: string;
}

export interface Ereignis {
  id: number;
  nr: number;
  art: Art;
  ausgang: Ausgang;
  ms: number;            // Reaktionszeit (zu), Flugzeit (durch) bzw. Strafe (weg)
  x: number | null;      // Mittelpunkt der Karte im Feld beim Tipp (für den Treffer-Effekt)
  y: number | null;
  grad: number;
}

export type LaufPhase = 'countdown' | 'laeuft' | 'fertig' | 'zeitum' | 'unterbrochen';
export type Uebermittlung = 'nein' | 'laeuft' | 'ok' | 'abgelehnt';

export interface LaufStand {
  phase: LaufPhase;
  /** Startzeit der Welle (Serverzeit), bis dahin Countdown */
  startAb: number;
  aktiv: number[];       // Nummern der Meldungen im Bild, in Startreihenfolge
  erledigt: number;      // Meldungen, die vorbei sind
  closed: number;
  leaked: number;
  greenTapped: number;
  totalMs: number;       // Reaktionszeiten, Flugzeiten der durchgekommenen und Strafen, nur erledigte Meldungen
  ereignisse: Ereignis[]; // die letzten, für Treffer-Effekt, Strafe und Durchgekommen
  uebermittlung: Uebermittlung;
  gesamt: number;        // Meldungen in der Welle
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

type Zustand = 'wartet' | 'fliegt' | Ausgang;

// ---- Startwert (in Vorschau und Tests fest, für Fotos und Spieltests) ----
let startwertFest: number | null = null;
/** Nur für Vorschau und Tests: fester Startwert für den Zeitplan. null: jeder Lauf würfelt selbst. */
export function setzeStartwert(n: number | null): void {
  startwertFest = n;
}

// ---- Absender: die Ansicht trägt bei jedem Rendern die aktuellen Funktionen aus useGame ein ----
let sender: Sender | null = null;
export function setzeSender(s: Sender): void {
  sender = s;
}

const WIEDERHOLEN_MS = 2000;
const NOCHMAL_FEHLER = new Set(['offline', 'timeout']);
/** So viele Ereignisse hebt der Lauf auf (Effekte blenden per CSS aus, ältere sind längst unsichtbar) */
const EREIGNISSE = 10;

/** Zeitplan mit Texten aus der Konfiguration */
export function plane(cfg: PhishingConfig, startwert: number): Meldung[] {
  return planeWelle(cfg, startwert).map((m) => ({
    ...m,
    text: (m.art === 'rot' ? cfg.red[m.textNr] : cfg.green[m.textNr]) ?? '',
  }));
}

export class PhishLauf {
  stand: LaufStand;
  /** Zahl der eingehängten Ansichten; ohne Ansicht hält der Lauf kurz danach an */
  angehaengt = 0;
  readonly plan: Meldung[];
  /** Spätestes Ende der Welle nach Plan (ms ab ihrem Beginn) */
  readonly dauerMaxMs: number;
  private t0 = 0;
  private readonly seitMs: number[];
  /** Wie lange jede Meldung im Bild bleibt: flugMs, gedehnt nach der Länge ihres Wegs (beim Start festgelegt) */
  private readonly flugMs: number[];
  private feld: { w: number; h: number } | null = null;
  private karte: { w: number; h: number } = { w: 0, h: 0 };
  private ruhig = false;
  private readonly zustand: Zustand[];
  private readonly gemalt: boolean[];
  private naechste = 0;
  private timer = 0;
  private timerZiel = -1;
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
    this.plan = plane(cfg, startwertFest ?? Math.floor(Math.random() * 2 ** 32));
    this.dauerMaxMs = welleEndeMs(this.plan);
    const n = this.plan.length;
    this.seitMs = new Array<number>(n).fill(0);
    this.flugMs = this.plan.map((m) => m.flugMs);
    this.zustand = new Array<Zustand>(n).fill('wartet');
    this.gemalt = new Array<boolean>(n).fill(false);
    this.stand = {
      phase: anfang?.phase ?? 'countdown',
      startAb,
      aktiv: [],
      erledigt: 0,
      closed: anfang?.werte.closed ?? 0,
      leaked: anfang?.werte.leaked ?? 0,
      greenTapped: anfang?.werte.greenTapped ?? 0,
      totalMs: anfang?.werte.totalMs ?? 0,
      ereignisse: [],
      uebermittlung: anfang?.phase === 'fertig' ? (anfang.bestaetigt ? 'ok' : 'laeuft') : 'nein',
      gesamt: n,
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
    this.timerZiel = -1;
  }

  /** Server meldet das Ende der Spielzeit (over): ein laufender Lauf bricht ab */
  zeitUm(): void {
    const p = this.stand.phase;
    if (p === 'countdown' || p === 'laeuft') this.brichAb();
  }

  /** Server hat das Ergebnis schon (me.game.done): nicht weiter senden */
  bestaetigt(): void {
    if (this.stand.phase !== 'fertig' || this.stand.uebermittlung === 'ok') return;
    window.clearTimeout(this.nochmal);
    this.nochmal = 0;
    this.merke(true);
    this.setze({ uebermittlung: 'ok' });
  }

  /** Größe des Spielfelds und der Karten (aus der Ansicht); ruhig: ohne Bewegung, dann keine Dehnung */
  setzeFeld(feld: { w: number; h: number }, karte: { w: number; h: number }, ruhig: boolean): void {
    this.feld = feld.w > 0 && feld.h > 0 ? feld : null;
    this.karte = karte;
    this.ruhig = ruhig;
  }

  /** performance.now(), seit dem die Meldung im Bild ist */
  seit(nr: number): number {
    return this.seitMs[nr] ?? 0;
  }

  /** So lange ist die Meldung im Bild */
  dauer(nr: number): number {
    return this.flugMs[nr] ?? 0;
  }

  /** Anteil der Flugzeit 0..1 zum Zeitpunkt jetzt */
  anteil(nr: number, jetzt: number): number {
    const d = this.dauer(nr);
    if (!d) return 1;
    return Math.min(1, Math.max(0, (jetzt - this.seit(nr)) / d));
  }

  /**
   * Die Meldung ist zum ersten Mal gemalt (rAF-Zeitpunkt): ab da läuft ihre Zeit. Nur kleine Verschiebungen
   * (ein, zwei Bilder); war die Seite verdeckt, bleibt der geplante Zeitpunkt.
   */
  gesehen(nr: number, zeit: number): void {
    if (this.gemalt[nr] || this.zustand[nr] !== 'fliegt') return;
    this.gemalt[nr] = true;
    const s = this.seitMs[nr]!;
    if (zeit > s && zeit - s < 200) this.seitMs[nr] = zeit;
  }

  /** Tipp auf eine Meldung. zeit: performance.now() des Ereignisses; x, y, grad: Lage der Karte im Feld */
  tippe(nr: number, zeit: number, x: number | null, y: number | null, grad = 0): Ausgang | null {
    if (this.gestoppt || this.stand.phase !== 'laeuft' || this.zustand[nr] !== 'fliegt') return null;
    const m = this.plan[nr]!;
    const s = this.seitMs[nr]!;
    if (zeit >= s + this.dauer(nr)) {
      this.tick();
      return null;
    }
    const ausgang: Ausgang = m.art === 'rot' ? 'zu' : 'weg';
    const neu = this.beende(nr, ausgang, Math.max(zeit, s), x, y, grad, this.stand);
    this.uebernimm(neu);
    this.tick();
    return ausgang;
  }

  /** Abgeschlossenes Ergebnis für den Server */
  ergebnis(): PhishRun {
    const { totalMs, closed, leaked, greenTapped } = this.stand;
    return { totalMs: Math.round(totalMs), closed, leaked, greenTapped };
  }

  /** Laufende Zeit mit den gerade fliegenden roten Meldungen (für die mitlaufende Uhr) */
  zeitJetzt(jetzt: number): number {
    const s = this.stand;
    if (s.phase !== 'laeuft') return s.totalMs;
    let t = s.totalMs;
    for (const nr of s.aktiv) {
      if (this.plan[nr]!.art === 'rot') t += Math.min(this.dauer(nr), Math.max(0, jetzt - this.seit(nr)));
    }
    return t;
  }

  /** Zustandsmaschine bis jetzt nachziehen und den nächsten Zeitgeber stellen. Die Ansicht ruft das in jedem Bild auf. */
  tick = () => {
    if (this.gestoppt) return;
    const jetzt = performance.now();
    const server = serverJetzt();

    if (this.stand.phase === 'countdown') {
      if (server < this.stand.startAb) {
        this.stelleTimer(jetzt + Math.min(250, this.stand.startAb - server), jetzt);
        return;
      }
      this.beginne(jetzt - Math.min(server - this.stand.startAb, 1000));
    }
    if (this.stand.phase !== 'laeuft') return;
    if (server >= this.endsAt) {
      this.brichAb();
      return;
    }

    // Alles Fällige nachholen: erst neue Starts, dann abgelaufene Flüge (in zeitlicher Reihenfolge)
    let neu: LaufStand | null = null;
    const st = () => neu ?? this.stand;
    for (;;) {
      const startN = this.naechste < this.plan.length ? this.t0 + this.plan[this.naechste]!.startMs : Infinity;
      let endeNr = -1;
      let endeT = Infinity;
      for (const nr of st().aktiv) {
        const e = this.seitMs[nr]! + this.dauer(nr);
        if (e < endeT) {
          endeT = e;
          endeNr = nr;
        }
      }
      if (startN <= jetzt && startN <= endeT) {
        const nr = this.naechste++;
        this.zustand[nr] = 'fliegt';
        this.seitMs[nr] = startN;
        if (this.feld && !this.ruhig) this.flugMs[nr] = Math.round(this.plan[nr]!.flugMs * welleDehnung(this.plan[nr]!, this.feld, this.karte));
        neu = { ...st(), aktiv: [...st().aktiv, nr] };
        continue;
      }
      if (endeT <= jetzt) {
        const art = this.plan[endeNr]!.art;
        neu = this.beende(endeNr, art === 'rot' ? 'durch' : 'stehen', endeT, null, null, 0, st());
        continue;
      }
      break;
    }
    if (neu) this.uebernimm(neu);
    if (this.stand.phase !== 'laeuft') return;

    // Nächste Frist: nächster Start oder frühestes Flugende, spätestens endsAt
    let ziel = this.naechste < this.plan.length ? this.t0 + this.plan[this.naechste]!.startMs : Infinity;
    for (const nr of this.stand.aktiv) ziel = Math.min(ziel, this.seitMs[nr]! + this.dauer(nr));
    ziel = Math.min(ziel, jetzt + Math.max(0, this.endsAt - server));
    this.stelleTimer(ziel, jetzt);
  };

  private stelleTimer(ziel: number, jetzt: number) {
    if (this.timer && Math.abs(ziel - this.timerZiel) < 1) return;
    window.clearTimeout(this.timer);
    this.timerZiel = ziel;
    this.timer = window.setTimeout(() => {
      this.timer = 0;
      this.timerZiel = -1;
      this.tick();
    }, Math.max(0, ziel - jetzt));
  }

  private beginne(t0: number) {
    this.t0 = t0;
    this.setze({ phase: 'laeuft' });
    this.merke(false);
    // Zwischenstand etwa alle sendIntervalMs, nur bei Änderung
    this.takt = window.setInterval(() => this.meldeZwischenstand(), this.cfg.sendIntervalMs);
  }

  /** Eine Meldung ist vorbei. Liefert den neuen Stand, ohne ihn schon zu veröffentlichen. */
  private beende(nr: number, ausgang: Ausgang, zeit: number, x: number | null, y: number | null, grad: number, s: LaufStand): LaufStand {
    const m = this.plan[nr]!;
    this.zustand[nr] = ausgang;
    let { closed, leaked, greenTapped, totalMs } = s;
    let ms = 0;
    if (ausgang === 'zu') {
      ms = Math.min(this.dauer(nr), Math.max(0, zeit - this.seitMs[nr]!));
      closed += 1;
    } else if (ausgang === 'durch') {
      ms = this.dauer(nr);
      leaked += 1;
    } else if (ausgang === 'weg') {
      ms = this.cfg.greenPenaltyMs;
      greenTapped += 1;
    }
    totalMs += ms;
    const aktiv = s.aktiv.filter((k) => k !== nr);
    const ereignisse = ausgang === 'stehen' ? s.ereignisse : [...s.ereignisse, { id: ++this.ereignisId, nr, art: m.art, ausgang, ms, x, y, grad }].slice(-EREIGNISSE);
    return { ...s, closed, leaked, greenTapped, totalMs, aktiv, ereignisse, erledigt: s.erledigt + 1 };
  }

  /** Neuen Stand veröffentlichen; ist alles erledigt, endet der Lauf und das Ergebnis geht an den Server */
  private uebernimm(neu: LaufStand) {
    if (neu.erledigt >= this.plan.length) {
      window.clearInterval(this.takt);
      window.clearTimeout(this.timer);
      this.takt = this.timer = 0;
      this.timerZiel = -1;
      this.setze({ ...neu, phase: 'fertig', uebermittlung: 'laeuft' });
      this.meldeZwischenstand();
      this.merke(false);
      this.meldeErgebnis();
      return;
    }
    const geaendert = neu.erledigt !== this.stand.erledigt;
    this.setze(neu);
    if (geaendert) this.merke(false);
  }

  /** endsAt erreicht oder Server meldet over: Lauf endet, nichts wird mehr geschickt */
  private brichAb() {
    window.clearTimeout(this.timer);
    window.clearInterval(this.takt);
    this.timer = this.takt = 0;
    this.timerZiel = -1;
    this.setze({ phase: 'zeitum', aktiv: [] });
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

/** Puffer nach dem eigenen Lauf bis endsAt, damit ein Gerät ohne Merker seine Welle noch beginnt (Spezifikation 11.10) */
export const SPAET_PUFFER_MS = 1000;

export type Einstieg =
  | { art: 'lauf'; lauf: PhishLauf }
  | { art: 'zuschauen' };

export interface MeinStand { playing: boolean; done: boolean; closed: number; leaked: number; greenTapped: number; totalMs: number | null }

/**
 * Lauf für dieses Spiel holen oder anlegen. Entscheidet beim ersten Mal, wie das Gerät einsteigt:
 * frisch (Countdown bis startsAt), spät ohne Merker (eigener kurzer Countdown, wenn die ganze Welle noch
 * vor endsAt passt), nach Neuladen (Merker: fertig bzw. unterbrochen) oder gar nicht (zuschauen).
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
    // Der Server kennt schon Meldungen dieses Geräts, der Merker fehlt (anderer Tab, Speicher gelöscht)
    const werte = { closed: mein.closed, leaked: mein.leaked, greenTapped: mein.greenTapped, totalMs: 0 };
    lauf = new PhishLauf(cfg, startsAt, endsAt, mKey, startsAt, { phase: 'unterbrochen', werte, bestaetigt: false });
  } else if (mein && !mein.playing) {
    return { art: 'zuschauen' };
  } else if (jetzt < startsAt) {
    lauf = new PhishLauf(cfg, startsAt, endsAt, mKey, startsAt);
  } else {
    // Ohne Merker, Welle läuft schon: mit eigenem kurzem Countdown beginnen, wenn der ganze Lauf noch passt
    const startAb = jetzt + cfg.countdownSec * 1000;
    const spaet = new PhishLauf(cfg, startsAt, endsAt, mKey, startAb);
    if (endsAt - startAb < spaet.dauerMaxMs + SPAET_PUFFER_MS) return { art: 'zuschauen' };
    lauf = spaet;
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
