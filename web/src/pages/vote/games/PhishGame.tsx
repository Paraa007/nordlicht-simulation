// Spiel 2: Phishing-Welle (Spezifikation 11.7). Intro, Welle, Fertig und Ergebnis auf dem Handy.
import {
  memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore,
  type MouseEvent as RMouseEvent, type PointerEvent as RPointerEvent,
} from 'react';
// Nur Typen aus @nordlicht/shared: ein Wert von dort zöge das Schema samt zod ins Handy-Paket
import type { Ack, GameLive, GameView, MeState, PhishingConfig, PhishRun } from '@nordlicht/shared';
import type { CSSProperties } from 'react';
import { formatThousands } from '../text';
import { Countdown } from './Countdown';
import { NachVorn, SpielKopf, WarnSymbol, Zuschauen } from './Teile';
import { welleBahn, welleKarte, welleRuhig } from '../../../../../shared/src/welle';
import {
  holeLauf, loese, setzeSender, type Ereignis, type LaufStand, type MeinStand, type Meldung, type PhishLauf,
} from './phishLauf';
import { sekunden, vibriere, wenigBewegung } from './uhr';

type MePhish = Extract<NonNullable<MeState['game']>, { kind: 'phishing' }>;
const mePhish = (me: MeState): MePhish | null => (me.game?.kind === 'phishing' ? me.game : null);

/** "Nordlicht: Danke! Freya" → Absender und Text */
function teileGruen(text: string): { von: string; text: string } {
  const i = text.indexOf(': ');
  return i > 0 && i < 40 ? { von: text.slice(0, i), text: text.slice(i + 2) } : { von: 'Nordlicht', text };
}

export function PhishIntro({ game }: { game: GameView }) {
  return (
    <div className="vt-phase vg-intro pw-alarm">
      <div className="pw-alarm-rand" aria-hidden="true" />
      <div className="stack">
        <SpielKopf game={game} />
        <p className="pw-alarm-marke">
          <WarnSymbol />
          Sicherheitsalarm
        </p>
        <h1 className="h1 pw-alarm-titel">{game.texts.headline ?? game.title}</h1>
      </div>
      <ul className="pw-regeln" aria-label="Regel">
        <li className="pw-regel ist-rot">
          <span className="pw-muster pw-muster-rot" aria-hidden="true">
            <WarnSymbol />
          </span>
          <span>
            Tippen Sie jede <b>rote Meldung</b> weg.
          </span>
        </li>
        <li className="pw-regel ist-gruen">
          <span className="pw-muster pw-muster-gruen" aria-hidden="true">
            <span />
          </span>
          <span>
            Die <b>grüne Nachricht</b> Ihres Mandanten lassen Sie durch.
          </span>
        </li>
      </ul>
      <div className="vt-aktion">
        <p className="vt-warten" role="status">
          <span className="vt-punkt" aria-hidden="true" />
          Gleich geht es los.
        </p>
      </div>
    </div>
  );
}

export interface PhishLiveProps {
  game: GameView;
  me: MeState;
  live: GameLive | null;
  sessionCode: string;
  sendPhish: (closed: number, leaked: number) => void;
  sendPhishDone: (run: PhishRun) => Promise<Ack>;
}

export function PhishLive(props: PhishLiveProps) {
  const { game, me } = props;
  const mine = mePhish(me);
  if (mine && !mine.playing) return <Zuschauen />;
  if (game.startsAt == null || game.endsAt == null) return <Zuschauen warten />;
  return <PhishEinstieg key={game.startsAt} {...props} startsAt={game.startsAt} endsAt={game.endsAt} />;
}

function PhishEinstieg({ game, me, live, sessionCode, sendPhish, sendPhishDone, startsAt, endsAt }: PhishLiveProps & { startsAt: number; endsAt: number }) {
  const cfg = game.config as PhishingConfig;
  const mine = mePhish(me);
  const mein: MeinStand | null = mine
    ? { playing: mine.playing, done: mine.done, closed: mine.closed, leaked: mine.leaked, greenTapped: mine.greenTapped, totalMs: mine.totalMs }
    : null;
  // Einstieg einmal je Spielstart entscheiden; der Lauf selbst lebt außerhalb von React weiter
  const einstieg = useMemo(() => holeLauf(sessionCode, game.index, cfg, startsAt, endsAt, mein), [sessionCode, game.index, startsAt]);
  // Immer die aktuellen Sendefunktionen aus useGame
  useLayoutEffect(() => setzeSender({ phish: sendPhish, done: sendPhishDone }));

  if (einstieg.art === 'zuschauen') return <Zuschauen />;
  return <PhishLaufAnsicht game={game} lauf={einstieg.lauf} over={!!live?.over} serverDone={!!mine?.done} />;
}

function PhishLaufAnsicht({ game, lauf, over, serverDone }: { game: GameView; lauf: PhishLauf; over: boolean; serverDone: boolean }) {
  const s = useSyncExternalStore(lauf.abonniere, lauf.holeStand);
  useEffect(() => {
    lauf.angehaengt += 1;
    lauf.starte();
    return () => loese(lauf);
  }, [lauf]);
  useEffect(() => {
    if (over) lauf.zeitUm();
  }, [over, lauf]);
  useEffect(() => {
    if (serverDone) lauf.bestaetigt();
  }, [serverDone, lauf]);

  if (s.phase === 'fertig') return <PhishFertig game={game} s={s} />;
  if (s.phase === 'zeitum' || s.phase === 'unterbrochen') return <PhishAbbruch game={game} s={s} />;
  return <PhishFeld lauf={lauf} s={s} />;
}

function PhishFeld({ lauf, s }: { lauf: PhishLauf; s: LaufStand }) {
  const cfg = lauf.cfg;
  const feldRef = useRef<HTMLDivElement>(null);
  const uhrRef = useRef<HTMLSpanElement>(null);
  const groesse = useRef({ w: 0, h: 0 });
  const karten = useRef(new Map<number, HTMLButtonElement>());
  const karte = useMemo(() => welleKarte(cfg), [cfg]);
  const ruhig = useMemo(() => wenigBewegung(), []);

  /** Lage einer Meldung zum Zeitpunkt jetzt (Mittelpunkt im Feld, Neigung) */
  const lage = useCallback(
    (nr: number, jetzt: number) => {
      const m = lauf.plan[nr]!;
      return ruhig ? welleRuhig(m, groesse.current, karte) : welleBahn(m, lauf.anteil(nr, jetzt), groesse.current, karte);
    },
    [lauf, ruhig, karte],
  );
  const setzeLage = useCallback(
    (el: HTMLElement, nr: number, jetzt: number) => {
      const p = lage(nr, jetzt);
      el.style.transform = `translate3d(${(p.x - karte.w / 2).toFixed(1)}px, ${(p.y - karte.h / 2).toFixed(1)}px, 0) rotate(${p.grad.toFixed(2)}deg)`;
    },
    [lage, karte],
  );

  useLayoutEffect(() => {
    const el = feldRef.current;
    if (!el) return;
    const messen = () => {
      groesse.current = { w: el.clientWidth, h: el.clientHeight };
      lauf.setzeFeld(groesse.current, karte, ruhig);
    };
    messen();
    const ro = new ResizeObserver(messen);
    ro.observe(el);
    return () => ro.disconnect();
  }, [lauf, karte, ruhig]);

  // Eine Bildschleife für alles: Zustand nachziehen, Karten bewegen (nur transform), Uhr. Kein React-Render pro Bild.
  useEffect(() => {
    let raf = 0;
    let alt = '';
    const schritt = (t: number) => {
      lauf.tick();
      const jetzt = performance.now();
      for (const [nr, el] of karten.current) {
        lauf.gesehen(nr, t);
        if (!ruhig) setzeLage(el, nr, jetzt);
      }
      const text = sekunden(lauf.zeitJetzt(jetzt));
      if (text !== alt && uhrRef.current) {
        alt = text;
        uhrRef.current.textContent = text;
      }
      raf = requestAnimationFrame(schritt);
    };
    raf = requestAnimationFrame(schritt);
    return () => cancelAnimationFrame(raf);
  }, [lauf, ruhig, setzeLage]);

  // Karte eingehängt: sofort an ihre Stelle, damit sie nie oben links aufblitzt
  const anmelden = useCallback(
    (nr: number, el: HTMLButtonElement | null) => {
      if (el) {
        karten.current.set(nr, el);
        setzeLage(el, nr, performance.now());
      } else karten.current.delete(nr);
    },
    [setzeLage],
  );

  const tipp = useCallback(
    (nr: number, zeit: number) => {
      const p = lage(nr, zeit);
      const a = lauf.tippe(nr, zeit, p.x, p.y, p.grad);
      if (a === 'zu') vibriere(15);
      else if (a === 'weg') vibriere([70, 50, 70]);
    },
    [lauf, lage],
  );

  const ereignisse = s.ereignisse;
  const strafe = [...ereignisse].reverse().find((e) => e.ausgang === 'weg');
  const durch = [...ereignisse].reverse().find((e) => e.ausgang === 'durch');
  const rest = s.gesamt - s.erledigt;
  const stil = { '--pw-b': `${karte.w}px`, '--pw-h': `${karte.h}px`, '--pw-s': String(cfg.cardScale) } as CSSProperties;
  return (
    <div className={`vg-spiel vg-phish ist-${s.phase}${ruhig ? ' ist-ruhig' : ''}`} style={stil}>
      <div className="vg-hud-rahmen">
        <div className="pw-hud">
          <span className="pw-hud-teil">
            <span className="cap">Noch</span>
            <b className="pw-hud-zahl num">{rest}</b>
          </span>
          <span className="pw-hud-teil pw-hud-mitte">
            <span className="pw-hud-wert ist-zu">
              <b className="num">{s.closed}</b> abgewehrt
            </span>
            <span key={`d${s.leaked}`} className={`pw-hud-wert ist-durch${s.leaked ? ' ist-neu' : ''}`}>
              <b className="num">{s.leaked}</b> durch
            </span>
          </span>
          <span className="pw-hud-teil pw-hud-rechts">
            <span className="cap">Ihre Zeit</span>
            <b ref={uhrRef} className="pw-hud-zahl num">
              {sekunden(s.totalMs)}
            </b>
          </span>
        </div>
        {/* Strafe über dem Kopf, damit sie keine Meldung verdeckt */}
        {strafe && <Strafe key={`s${strafe.id}`} cfg={cfg} />}
      </div>
      <div ref={feldRef} className="vg-feld pw-feld" onContextMenu={(ev) => ev.preventDefault()}>
        {s.phase === 'countdown' && (
          <div className="vg-ueber">
            <Countdown bis={s.startAb} max={cfg.countdownSec} titel="Gleich kommt die Welle" />
          </div>
        )}
        {s.phase === 'laeuft' && s.erledigt === 0 && s.aktiv.length === 0 && <p className="pw-lauert">Achtung …</p>}
        {durch && <span key={`d${durch.id}`} className="pw-rand-blitz" aria-hidden="true" />}
        {strafe && <span key={`b${strafe.id}`} className="pw-rand-blitz ist-strafe" aria-hidden="true" />}
        {s.aktiv.map((nr) => (
          <MeldungsKarte key={nr} m={lauf.plan[nr]!} anmelden={anmelden} onTipp={tipp} />
        ))}
        {ereignisse.map((e) =>
          e.x == null || e.y == null ? null : <TrefferEffekt key={`e${e.id}`} e={e} m={lauf.plan[e.nr]!} karte={karte} />,
        )}
      </div>
    </div>
  );
}

/**
 * Eine fliegende Meldung. Lage und Neigung setzt die Bildschleife direkt als transform, React rendert die
 * Karte nur beim Erscheinen. Ein Tipp irgendwo auf die Karte (die Trefferfläche ist etwas größer als die
 * sichtbare Karte) wehrt sie ab; mehrere Finger gleichzeitig gehen.
 */
const MeldungsKarte = memo(function MeldungsKarte({
  m, anmelden, onTipp,
}: {
  m: Meldung;
  anmelden: (nr: number, el: HTMLButtonElement | null) => void;
  onTipp: (nr: number, zeit: number) => void;
}) {
  const ref = useCallback((el: HTMLButtonElement | null) => anmelden(m.nr, el), [anmelden, m.nr]);
  const down = (ev: RPointerEvent<HTMLButtonElement>) => {
    ev.preventDefault();
    const jetzt = performance.now();
    onTipp(m.nr, ev.timeStamp > 0 && ev.timeStamp <= jetzt ? ev.timeStamp : jetzt);
  };
  // Tastatur (Enter, Leertaste) löst nur click aus, ohne pointerdown
  const click = (ev: RMouseEvent<HTMLButtonElement>) => {
    if (ev.detail === 0) onTipp(m.nr, performance.now());
  };
  return (
    <button
      ref={ref}
      type="button"
      className={`pw-karte pw-${m.art}`}
      data-nr={m.nr}
      onPointerDown={down}
      onClick={click}
      aria-label={m.art === 'rot' ? `Warnung: ${m.text}` : `Nachricht vom Mandanten: ${m.text}`}
    >
      <KartenInhalt m={m} />
    </button>
  );
});

function KartenInhalt({ m }: { m: Meldung }) {
  if (m.art === 'rot') {
    return (
      <>
        <span className="pw-karte-zeichen" aria-hidden="true">
          <WarnSymbol />
        </span>
        <span className="pw-karte-text">{m.text}</span>
      </>
    );
  }
  const { von, text } = teileGruen(m.text);
  return (
    <>
      <span className="pw-karte-zeichen" aria-hidden="true">
        {von.slice(0, 1)}
      </span>
      <span className="pw-karte-inhalt">
        <span className="pw-karte-von">{von}</span>
        <span className="pw-karte-text">{text}</span>
      </span>
    </>
  );
}

/** Treffer: die Karte zerplatzt an ihrer letzten Stelle, darüber ein kleines "+1" (bzw. die Strafe bei Grün) */
function TrefferEffekt({ e, m, karte }: { e: Ereignis; m: Meldung; karte: { w: number; h: number } }) {
  const lage = { transform: `translate3d(${(e.x! - karte.w / 2).toFixed(1)}px, ${(e.y! - karte.h / 2).toFixed(1)}px, 0) rotate(${e.grad.toFixed(2)}deg)` };
  return (
    <>
      <span className="pw-geist-lage" style={lage} aria-hidden="true">
        <span className={`pw-karte pw-${m.art} ist-geist ist-${e.ausgang}`}>
          <KartenInhalt m={m} />
        </span>
      </span>
      <span className={`pw-plus num ist-${e.ausgang}`} style={{ left: e.x!, top: e.y! }} aria-hidden="true">
        {e.ausgang === 'zu' ? '+1' : `+${sekunden(e.ms)}`}
      </span>
    </>
  );
}

/** Grün weggetippt: kurz und deutlich über dem Kopf */
function Strafe({ cfg }: { cfg: PhishingConfig }) {
  return (
    <div className="pw-strafe" role="alert">
      <p className="pw-strafe-titel">Das war Ihr Mandant!</p>
      <p className="pw-strafe-text">
        <b className="num">+{sekunden(cfg.greenPenaltyMs)}</b> Strafe
      </p>
    </div>
  );
}

function Werte({ s }: { s: Pick<LaufStand, 'closed' | 'leaked' | 'greenTapped'> }) {
  return (
    <ul className="vg-werte">
      <li>
        <b className="num">{s.closed}</b> abgewehrt
      </li>
      <li className={s.leaked ? 'ist-durch' : undefined}>
        <b className="num">{s.leaked}</b> durchgekommen
      </li>
      <li className={s.greenTapped ? 'ist-weg' : undefined}>
        <b className="num">{s.greenTapped}</b> Mandant weggetippt
      </li>
    </ul>
  );
}

function PhishFertig({ game, s }: { game: GameView; s: LaufStand }) {
  return (
    <div className="vt-phase vg-fertig">
      <SpielKopf game={game} />
      <div className="vg-eigen">
        <span className="vg-fertig-titel">Fertig.</span>
        <span className="cap">Ihre Zeit</span>
        <span className="vg-eigen-wert num">{sekunden(s.totalMs)}</span>
      </div>
      <Werte s={s} />
      <p className={`vg-senden ist-${s.uebermittlung}`} role="status">
        {s.uebermittlung === 'ok'
          ? 'Ergebnis übermittelt.'
          : s.uebermittlung === 'abgelehnt'
            ? 'Ihr Ergebnis wurde nicht angenommen.'
            : 'Ergebnis wird übermittelt …'}
      </p>
      <NachVorn text="Schauen Sie nach vorn: Dort sehen Sie, ob das Schild hält." />
    </div>
  );
}

function PhishAbbruch({ game, s }: { game: GameView; s: LaufStand }) {
  const unterbrochen = s.phase === 'unterbrochen';
  return (
    <div className="vt-phase vg-fertig">
      <SpielKopf game={game} />
      <div className="stack">
        <h1 className="h2">{unterbrochen ? 'Ihre Welle wurde unterbrochen.' : 'Zeit um.'}</h1>
        <p className="lead">
          {unterbrochen
            ? 'Was Sie bis dahin abgewehrt haben, zählt fürs Schild. In die Rangliste kommt der Lauf nicht.'
            : 'Die Welle ist vorbei. Was Sie abgewehrt haben, zählt fürs Schild.'}
        </p>
      </div>
      {!unterbrochen && <Werte s={s} />}
      <NachVorn />
    </div>
  );
}

export function PhishErgebnis({ game, me }: { game: GameView; me: MeState }) {
  const result = game.result;
  const cfg = game.config as PhishingConfig;
  const mine = mePhish(me);
  if (!result) return <Zuschauen warten />;
  const grund = !mine || !mine.done || mine.totalMs == null
    ? 'Kein vollständiger Lauf gemeldet.'
    : mine.closed + mine.leaked < cfg.redCount
      ? 'Ihr Lauf war unvollständig.'
      : 'Der Lauf war zu schnell, um ihn zu werten.';
  return (
    <div className="vt-phase vg-ergebnis">
      <SpielKopf game={game} zusatz="Ergebnis" />
      {mine?.playing ? (
        <div className="vg-eigen">
          <span className="cap">Ihre Zeit</span>
          <span className="vg-eigen-wert num">{mine.totalMs != null ? sekunden(mine.totalMs) : '–'}</span>
          {mine.ranked && mine.rank != null ? (
            <span className="vg-platz">
              Platz <b className="num">{mine.rank}</b> von {formatThousands(result.participants)}
            </span>
          ) : (
            <span className="vg-platz ist-ohne">
              Nicht gewertet
              <span className="vg-grund">{grund}</span>
            </span>
          )}
        </div>
      ) : (
        <p className="lead">Bei diesem Spiel haben Sie zugeschaut.</p>
      )}
      <div className={`vg-team ${result.success ? 'ist-ja' : 'ist-nein'}`}>
        <span className="vg-team-marke">{result.success ? 'Schild gehalten' : 'Schild gebrochen'}</span>
        <p className="vg-team-text">{result.message}</p>
        {result.redTotal != null && (
          <p className="vg-team-zahl num">
            {formatThousands(result.value)} von {formatThousands(result.redTotal)} abgewehrt, nötig waren {formatThousands(result.target)}
          </p>
        )}
      </div>
      <NachVorn />
    </div>
  );
}
