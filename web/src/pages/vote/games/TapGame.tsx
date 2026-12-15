// Spiel 1: Belege-Marathon (Spezifikation 11.6). Intro, Spiel und Ergebnis auf dem Handy.
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
// Nur Typen aus @nordlicht/shared: ein Wert von dort zöge das Schema samt zod ins Handy-Paket
import type { GameLive, GameView, MeState, TapConfig } from '@nordlicht/shared';
import { formatThousands } from '../text';
import { Countdown } from './Countdown';
import { HakenSymbol, NachVorn, SpielKopf, Zuschauen } from './Teile';
import { merkeTaps, tapLauf, type TapLauf } from './tapLauf';
import { serverJetzt, vibriere, wenigBewegung } from './uhr';

type MeTap = Extract<NonNullable<MeState['game']>, { kind: 'tap' }>;
const meTap = (me: MeState): MeTap | null => (me.game?.kind === 'tap' ? me.game : null);

export function TapIntro({ game }: { game: GameView }) {
  const cfg = game.config as TapConfig;
  return (
    <div className="vt-phase vg-intro vg-intro-tap">
      <div className="stack">
        <SpielKopf game={game} />
        <h1 className="h1">{game.title}</h1>
        <p className="vg-regel">Tippen Sie {cfg.durationSec} Sekunden lang so schnell Sie können.</p>
      </div>
      <div className="vg-intro-bild" aria-hidden="true">
        <span className="vg-intro-kreis">
          <HakenSymbol />
        </span>
      </div>
      <div className="vt-aktion">
        <p className="vg-ziel">
          Gemeinsames Ziel: <b className="num">{formatThousands(game.target)}</b> Haken
        </p>
        <p className="vt-warten" role="status">
          <span className="vt-punkt" aria-hidden="true" />
          Gleich geht es los.
        </p>
      </div>
    </div>
  );
}

export interface TapLiveProps {
  game: GameView;
  me: MeState;
  live: GameLive | null;
  sessionCode: string;
  sendTaps: (taps: number) => void;
}

/** game_live: Zuschauende sehen nur einen Hinweis, alle anderen spielen */
export function TapLive(props: TapLiveProps) {
  const mine = meTap(props.me);
  if (mine && !mine.playing) return <Zuschauen />;
  if (props.game.startsAt == null || props.game.endsAt == null) return <Zuschauen warten />;
  return <TapSpiel {...props} startsAt={props.game.startsAt} endsAt={props.game.endsAt} />;
}

type Stufe = 'vor' | 'live' | 'aus';
const stufeBei = (t: number, startsAt: number, endsAt: number): Stufe => (t < startsAt ? 'vor' : t < endsAt ? 'live' : 'aus');

function TapSpiel({ game, me, live, sessionCode, sendTaps, startsAt, endsAt }: TapLiveProps & { startsAt: number; endsAt: number }) {
  const cfg = game.config as TapConfig;
  const lauf = useMemo(() => tapLauf(sessionCode, game.index, startsAt), [sessionCode, game.index, startsAt]);
  const vomServer = meTap(me)?.taps ?? 0;
  // Nach Neuladen oder Wiederverbindung beim angenommenen Stand weitermachen, nie nach unten
  if (vomServer > lauf.taps) lauf.taps = vomServer;

  const over = !!live?.over;
  const [stufe, setStufe] = useState<Stufe>(() => (over ? 'aus' : stufeBei(serverJetzt(), startsAt, endsAt)));
  const restRef = useRef<HTMLSpanElement>(null);
  const sendRef = useRef(sendTaps);
  sendRef.current = sendTaps;

  // Schickt den Stand, wenn er sich geändert hat; mit `schluss` einmal unbedingt (bei endsAt)
  const senden = useRef((schluss: boolean) => {
    if (schluss) {
      if (lauf.schlussGesendet) return;
      lauf.schlussGesendet = true;
    } else if (lauf.taps === lauf.gesendet) return;
    lauf.gesendet = lauf.taps;
    sendRef.current(lauf.taps);
    merkeTaps(sessionCode, game.index, startsAt, lauf.taps);
  }).current;

  // Server meldet das Ende (over) oder die Uhr ist durch: nichts zählt mehr, letzter Stand sofort raus
  useEffect(() => {
    if (over && stufe !== 'aus') setStufe('aus');
  }, [over, stufe]);
  useEffect(() => {
    if (stufe === 'aus' && serverJetzt() >= startsAt) senden(true);
  }, [stufe, startsAt, senden]);

  // Uhr: Restzeit als Text (ohne React), Stufenwechsel als State. rAF steht im Hintergrund still,
  // deshalb prüft der Sendetakt die Stufe zusätzlich.
  useEffect(() => {
    let raf = 0;
    let gezeigt = -1;
    const schritt = () => {
      const t = serverJetzt();
      const rest = Math.max(0, Math.ceil((endsAt - Math.max(t, startsAt)) / 1000));
      if (rest !== gezeigt && restRef.current) {
        gezeigt = rest;
        restRef.current.textContent = `${rest} s`;
      }
      setStufe((s) => (s === 'aus' ? s : stufeBei(t, startsAt, endsAt)));
      raf = requestAnimationFrame(schritt);
    };
    raf = requestAnimationFrame(schritt);
    return () => cancelAnimationFrame(raf);
  }, [startsAt, endsAt]);

  // Sendetakt etwa alle sendIntervalMs; bei endsAt sofort (Zeitgeber) und beim Wegschalten des Bildschirms
  useEffect(() => {
    const takt = window.setInterval(() => {
      const t = serverJetzt();
      if (t < startsAt) return;
      if (t >= endsAt) {
        senden(true);
        setStufe('aus');
      } else senden(false);
    }, cfg.sendIntervalMs);
    const ende = window.setTimeout(() => {
      senden(true);
      setStufe('aus');
    }, Math.max(0, endsAt - serverJetzt()));
    const weg = () => {
      if (document.visibilityState === 'hidden' && serverJetzt() >= startsAt) senden(false);
    };
    document.addEventListener('visibilitychange', weg);
    return () => {
      window.clearInterval(takt);
      window.clearTimeout(ende);
      document.removeEventListener('visibilitychange', weg);
    };
  }, [startsAt, endsAt, cfg.sendIntervalMs, senden]);

  const ziel = live?.target ?? game.target;
  const wert = live?.value ?? 0;
  const anteil = ziel > 0 ? Math.min(1, wert / ziel) : 0;

  return (
    <div className={`vg-spiel vg-tap ist-${stufe}`}>
      <div className="vg-hud">
        <div className="vg-hud-zeile">
          <span className="vg-hud-team">
            <span className="cap">Team</span>
            <span className="vg-hud-wert num">
              <b>{formatThousands(wert)}</b> von {formatThousands(ziel)}
            </span>
          </span>
          <span className="vg-hud-rest num" aria-label="Restzeit">
            <span ref={restRef}>{cfg.durationSec} s</span>
          </span>
        </div>
        <div className="vg-balken" aria-hidden="true">
          <span className={`vg-balken-fuellung${anteil >= 1 ? ' ist-voll' : ''}`} style={{ transform: `scaleX(${anteil})` }} />
        </div>
      </div>
      {stufe === 'aus' ? (
        <TapAus taps={lauf.taps} />
      ) : (
        <TapFlaeche lauf={lauf} cfg={cfg} startsAt={startsAt} endsAt={endsAt} aktiv={stufe === 'live' && !over} vor={stufe === 'vor'} />
      )}
    </div>
  );
}

const FLUG = 12;

/**
 * Die große Tippfläche. Rendert nicht pro Tipp: Zahl, Haken und Federn laufen direkt über das DOM
 * (textContent, Web Animations nur auf transform und opacity). Jeder pointerdown zählt, auch mit mehreren Fingern.
 */
const TapFlaeche = memo(function TapFlaeche({
  lauf, cfg, startsAt, endsAt, aktiv, vor,
}: { lauf: TapLauf; cfg: TapConfig; startsAt: number; endsAt: number; aktiv: boolean; vor: boolean }) {
  const flaecheRef = useRef<HTMLDivElement>(null);
  const innenRef = useRef<HTMLDivElement>(null);
  const zahlRef = useRef<HTMLSpanElement>(null);
  const flugRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const naechster = useRef(0);
  const rechteck = useRef({ left: 0, top: 0 });
  const ruhig = useRef(false);

  // Lage der Fläche merken, damit ein Tipp keine Layout-Abfrage braucht
  useLayoutEffect(() => {
    const el = flaecheRef.current;
    if (!el) return;
    const messen = () => {
      const r = el.getBoundingClientRect();
      rechteck.current = { left: r.left, top: r.top };
    };
    messen();
    ruhig.current = wenigBewegung();
    const ro = new ResizeObserver(messen);
    ro.observe(el);
    window.addEventListener('scroll', messen, true);
    return () => {
      ro.disconnect();
      window.removeEventListener('scroll', messen, true);
    };
  }, []);

  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!aktiv) return;
    const t = serverJetzt();
    if (t < startsAt || t >= endsAt) return;
    // Obergrenze wie auf dem Server (maxTapsPerSec), mit einer Sekunde Spielraum für die Uhr;
    // Gesamtstände holen den Rest später nach, mehr als maxTapsPerSec × durationSec gibt es nie
    const gespielt = Math.min(t - startsAt, cfg.durationSec * 1000);
    const grenze = Math.min(cfg.maxTapsPerSec * cfg.durationSec, Math.floor((cfg.maxTapsPerSec * (gespielt + 1000)) / 1000));
    if (lauf.taps >= grenze) return;
    lauf.taps += 1;
    if (zahlRef.current) zahlRef.current.textContent = formatThousands(lauf.taps);
    vibriere(8);
    rueckmeldung(e.clientX - rechteck.current.left, e.clientY - rechteck.current.top);
  };

  const rueckmeldung = (x: number, y: number) => {
    const opt: KeyframeAnimationOptions = { duration: 240, easing: 'cubic-bezier(.22,1,.36,1)' };
    if (ruhig.current) {
      // Reduzierte Bewegung: nur ein kurzes Aufleuchten, kein Flug, kein Federn
      innenRef.current?.animate([{ opacity: 0.75 }, { opacity: 1 }], opt);
      return;
    }
    innenRef.current?.animate([{ transform: 'scale(.965)' }, { transform: 'scale(1)' }], opt);
    zahlRef.current?.animate([{ transform: 'scale(1.14)' }, { transform: 'scale(1)' }], { ...opt, duration: 200 });
    const flug = flugRefs.current[naechster.current];
    naechster.current = (naechster.current + 1) % FLUG;
    if (!flug) return;
    const dx = (Math.random() - 0.5) * 70;
    flug.animate(
      [
        { transform: `translate(${x}px, ${y}px) scale(.55)`, opacity: 1 },
        { transform: `translate(${x + dx * 0.6}px, ${y - 60}px) scale(1.1)`, opacity: 1, offset: 0.45 },
        { transform: `translate(${x + dx}px, ${y - 120}px) scale(.9)`, opacity: 0 },
      ],
      { duration: 620, easing: 'cubic-bezier(.22,1,.36,1)' },
    );
  };

  return (
    <div
      ref={flaecheRef}
      className={`vg-flaeche${aktiv ? ' ist-aktiv' : ''}${vor ? ' ist-vor' : ''}`}
      onPointerDown={onDown}
      onContextMenu={(e) => e.preventDefault()}
      role="button"
      aria-label="Tippfläche: jeder Tipp ist ein Haken"
      aria-disabled={!aktiv}
    >
      <div ref={innenRef} className="vg-flaeche-innen">
        <span className="cap vg-flaeche-cap">Ihre Haken</span>
        <span ref={zahlRef} className="vg-zahl num">
          {formatThousands(lauf.taps)}
        </span>
        <span className="vg-flaeche-tipp">{aktiv ? 'Tippen, tippen, tippen!' : ' '}</span>
      </div>
      <div className="vg-flug-ebene" aria-hidden="true">
        {Array.from({ length: FLUG }, (_, i) => (
          <span key={i} ref={(el) => void (flugRefs.current[i] = el)} className="vg-flug">
            <HakenSymbol />
          </span>
        ))}
      </div>
      {vor && (
        <div className="vg-ueber">
          <Countdown bis={startsAt} max={cfg.countdownSec} titel="Gleich geht es los" />
        </div>
      )}
    </div>
  );
});

function TapAus({ taps }: { taps: number }) {
  return (
    <div className="vg-aus" role="status">
      <p className="vg-aus-titel">Zeit um!</p>
      <p className="vg-aus-wert">
        <span className="cap">Ihre Haken</span>
        <span className="vg-zahl num">{formatThousands(taps)}</span>
      </p>
      <p className="vt-warten">
        <span className="vt-punkt" aria-hidden="true" />
        Die Auswertung kommt gleich.
      </p>
    </div>
  );
}

export function TapErgebnis({ game, me }: { game: GameView; me: MeState }) {
  const result = game.result;
  const mine = meTap(me);
  if (!result) return <Zuschauen warten />;
  return (
    <div className="vt-phase vg-ergebnis">
      <SpielKopf game={game} zusatz="Ergebnis" />
      {mine?.playing ? (
        <div className="vg-eigen">
          <span className="cap">Ihre Haken</span>
          <span className="vg-eigen-wert num">{formatThousands(mine.taps)}</span>
          <span className="vg-platz">
            {mine.rank != null ? (
              <>
                Platz <b className="num">{mine.rank}</b> von {formatThousands(result.participants)}
              </>
            ) : (
              'Ohne Platzierung'
            )}
          </span>
        </div>
      ) : (
        <p className="lead">Bei diesem Spiel haben Sie zugeschaut.</p>
      )}
      <div className={`vg-team ${result.success ? 'ist-ja' : 'ist-nein'}`}>
        <span className="vg-team-marke">{result.success ? 'Ziel erreicht' : 'Ziel verfehlt'}</span>
        <p className="vg-team-text">{result.message}</p>
        <p className="vg-team-zahl num">
          {formatThousands(result.value)} von {formatThousands(result.target)} Haken
        </p>
      </div>
      <NachVorn />
    </div>
  );
}
