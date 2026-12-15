// Spiel 2: Phishing-Welle (Spezifikation 11.7). Intro, Welle, Fertig und Ergebnis auf dem Handy.
import {
  memo, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore,
  type MouseEvent as RMouseEvent, type PointerEvent as RPointerEvent,
} from 'react';
// Nur Typen aus @nordlicht/shared: ein Wert von dort zöge das Schema samt zod ins Handy-Paket
import type { Ack, GameLive, GameView, MeState, PhishingConfig, PhishRun } from '@nordlicht/shared';
import { formatThousands } from '../text';
import { Countdown } from './Countdown';
import { NachVorn, SpielKopf, WarnSymbol, Zuschauen } from './Teile';
import {
  holeLauf, loese, setzeSender, type Ausgang, type Ereignis, type Fenster, type LaufStand, type MeinStand, type PhishLauf,
} from './phishLauf';
import { sekunden, vibriere, wenigBewegung } from './uhr';

type MePhish = Extract<NonNullable<MeState['game']>, { kind: 'phishing' }>;
const mePhish = (me: MeState): MePhish | null => (me.game?.kind === 'phishing' ? me.game : null);

// Kopfzeilen und Absender der roten Fenster: Deko, damit sie wie echte Pop-ups aussehen (Texte aus der Datei)
const ROT_KOPF = ['Sicherheitswarnung', 'Dringende Nachricht', 'Systemmeldung', 'Achtung'];
const ROT_ADRESSE = ['login-n0rdlicht.com', 'sicher-pruefen.info', 'mail-support24.net', 'konto-update.top', 'paket-status.click'];

/** "Nordlicht Reisen: Danke … – Freya" → Absender und Text */
function teileGruen(text: string): { von: string; text: string } {
  const i = text.indexOf(': ');
  return i > 0 && i < 40 ? { von: text.slice(0, i), text: text.slice(i + 2) } : { von: 'Nordlicht Reisen', text };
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
            <span />
          </span>
          <span>
            <b>Rote Fenster</b> sofort schließen.
          </span>
        </li>
        <li className="pw-regel ist-gruen">
          <span className="pw-muster pw-muster-gruen" aria-hidden="true">
            <span />
          </span>
          <span>
            Die <b>grüne Nachricht</b> stehen lassen.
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
  const rechteck = useRef({ left: 0, top: 0 });

  useLayoutEffect(() => {
    const el = feldRef.current;
    if (!el) return;
    const messen = () => {
      const r = el.getBoundingClientRect();
      rechteck.current = { left: r.left, top: r.top };
    };
    messen();
    const ro = new ResizeObserver(messen);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Mitlaufende eigene Zeit, ohne React: nur Text, einmal pro Bild
  useEffect(() => {
    let raf = 0;
    let alt = '';
    const schritt = (t: number) => {
      const text = sekunden(lauf.zeitJetzt(t));
      if (text !== alt && uhrRef.current) {
        alt = text;
        uhrRef.current.textContent = text;
      }
      raf = requestAnimationFrame(schritt);
    };
    raf = requestAnimationFrame(schritt);
    return () => cancelAnimationFrame(raf);
  }, [lauf]);

  // Neues Fenster: ab dem ersten gemalten Bild läuft die Reaktionszeit
  const sichtbar = s.phase === 'fenster' ? s.fenster?.nr ?? null : null;
  useLayoutEffect(() => {
    if (sichtbar == null) return;
    const raf = requestAnimationFrame((t) => lauf.gesehen(sichtbar, t));
    return () => cancelAnimationFrame(raf);
  }, [sichtbar, lauf]);

  // Strafe und Durchgekommen: die Fläche wackelt kurz (nicht bei reduzierter Bewegung)
  const e = s.ereignis;
  useEffect(() => {
    if (!e || (e.ausgang !== 'weg' && e.ausgang !== 'durch') || wenigBewegung()) return;
    feldRef.current?.animate(
      [{ transform: 'translateX(0)' }, { transform: 'translateX(-9px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(0)' }],
      { duration: 320, easing: 'ease-out' },
    );
  }, [e]);

  const tipp = (f: Fenster, zeit: number, x: number | null, y: number | null) => {
    const a = lauf.tippe(f.nr, zeit, x, y);
    if (a === 'zu') vibriere(12);
    else if (a === 'weg') vibriere([70, 50, 70]);
  };

  const rest = s.gesamt - s.ausgaenge.length;
  return (
    <div className={`vg-spiel vg-phish ist-${s.phase}`}>
      <div className="vg-hud-rahmen">
      <div className="vg-hud">
        <div className="vg-hud-zeile">
          <span className="vg-hud-team">
            <span className="cap">Noch</span>
            <span className="vg-hud-wert num">
              <b>{rest}</b> Fenster
            </span>
          </span>
          <span className="vg-hud-rest num">
            <span className="cap">Ihre Zeit</span>
            <span ref={uhrRef}>{sekunden(s.totalMs)}</span>
          </span>
        </div>
        <ol className="pw-pips" aria-hidden="true">
          {Array.from({ length: s.gesamt }, (_, i) => (
            <li key={i} className={`pw-pip${s.ausgaenge[i] ? ` ist-${s.ausgaenge[i]}` : i === s.nr && s.phase === 'fenster' ? ' ist-jetzt' : ''}`} />
          ))}
        </ol>
      </div>
        {/* Strafe, durchgekommen, stehen gelassen: über dem Kopf, damit nichts ein neues Fenster verdeckt */}
        {e && e.ausgang !== 'zu' && <Rueckmeldung key={`r${e.id}`} e={e} cfg={cfg} />}
      </div>
      <div ref={feldRef} className="vg-feld" onContextMenu={(ev) => ev.preventDefault()}>
        {s.phase === 'countdown' && (
          <div className="vg-ueber">
            <Countdown bis={s.startAb} max={cfg.countdownSec} titel="Gleich kommt die Welle" />
          </div>
        )}
        {s.phase === 'pause' && s.nr === 0 && <p className="pw-lauert">Achtung …</p>}
        {e && <FensterKarte key={`g${e.id}`} f={e.fenster} geist={e.ausgang} />}
        {s.phase === 'fenster' && s.fenster && (
          <FensterKarte key={s.fenster.nr} f={s.fenster} onTipp={tipp} rechteck={rechteck} />
        )}
        {e?.ausgang === 'zu' && <Rueckmeldung key={`r${e.id}`} e={e} cfg={cfg} />}
      </div>
    </div>
  );
}

/**
 * Ein Fenster. Lage über Prozent und Verschiebung um die eigene Größe: links = x · (Fläche − Fenster),
 * oben = y · (Fläche − Fenster). So liegt es immer ganz im sichtbaren Bereich, ohne etwas zu messen.
 * Ein Tipp irgendwo darauf schließt es. Als `geist` ist es die ausblendende Kopie des eben geschlossenen Fensters.
 */
const FensterKarte = memo(function FensterKarte({
  f, onTipp, rechteck, geist,
}: {
  f: Fenster;
  onTipp?: (f: Fenster, zeit: number, x: number | null, y: number | null) => void;
  rechteck?: { current: { left: number; top: number } };
  geist?: Ausgang;
}) {
  const lage = {
    left: `${f.x * 100}%`,
    top: `${f.y * 100}%`,
    transform: `translate(${-f.x * 100}%, ${-f.y * 100}%)`,
  };
  const down = (ev: RPointerEvent<HTMLButtonElement>) => {
    ev.preventDefault();
    if (!onTipp) return;
    const jetzt = performance.now();
    const zeit = ev.timeStamp > 0 && ev.timeStamp <= jetzt ? ev.timeStamp : jetzt;
    const r = rechteck?.current;
    onTipp(f, zeit, r ? ev.clientX - r.left : null, r ? ev.clientY - r.top : null);
  };
  // Tastatur (Enter, Leertaste) löst nur click aus, ohne pointerdown
  const click = (ev: RMouseEvent<HTMLButtonElement>) => {
    if (ev.detail === 0 && onTipp) onTipp(f, performance.now(), null, null);
  };
  const klasse = `pw-fenster pw-${f.art}${geist ? ` ist-geist ist-${geist}` : ''}`;
  return (
    <div className="pw-lage" style={lage}>
      <button
        type="button"
        className={klasse}
        onPointerDown={geist ? undefined : down}
        onClick={geist ? undefined : click}
        tabIndex={geist ? -1 : 0}
        aria-hidden={geist ? true : undefined}
        aria-label={f.art === 'rot' ? `Warnfenster: ${f.text}` : `Nachricht: ${f.text}`}
      >
        {f.art === 'rot' ? <RotInhalt f={f} /> : <GruenInhalt f={f} />}
      </button>
    </div>
  );
});

function RotInhalt({ f }: { f: Fenster }) {
  return (
    <>
      <span className="pw-rot-kopf">
        <WarnSymbol />
        {ROT_KOPF[f.textNr % ROT_KOPF.length]}
      </span>
      <span className="pw-rot-text">{f.text}</span>
      <span className="pw-rot-adresse">{ROT_ADRESSE[f.textNr % ROT_ADRESSE.length]}</span>
    </>
  );
}

function GruenInhalt({ f }: { f: Fenster }) {
  const { von, text } = teileGruen(f.text);
  return (
    <>
      <span className="pw-gruen-bild" aria-hidden="true">
        {von.slice(0, 1)}
      </span>
      <span className="pw-gruen-inhalt">
        <span className="pw-gruen-von">
          {von} <span className="pw-gruen-zeit">jetzt</span>
        </span>
        <span className="pw-gruen-text">{text}</span>
      </span>
    </>
  );
}

/** Kurze Rückmeldung nach jedem Fenster. Blendet per CSS aus; es steht immer nur die letzte da. */
function Rueckmeldung({ e, cfg }: { e: Ereignis; cfg: PhishingConfig }) {
  if (e.ausgang === 'zu') {
    const stelle = e.x != null && e.y != null ? { left: e.x, top: e.y } : { left: '50%', top: '40%' };
    return (
      <span className="pw-flug num" style={stelle} aria-hidden="true">
        {sekunden(e.ms)}
      </span>
    );
  }
  if (e.ausgang === 'weg') {
    return (
      <div className="pw-strafe" role="alert">
        <p className="pw-strafe-titel">Das war Ihr Mandant!</p>
        <p className="pw-strafe-text">
          <b className="num">+{Math.round(cfg.greenPenaltyMs / 1000)}</b> {cfg.greenPenaltyMs === 1000 ? 'Sekunde' : 'Sekunden'} Strafe
        </p>
      </div>
    );
  }
  if (e.ausgang === 'durch') {
    return (
      <p className="pw-meldung ist-durch" role="status">
        Durchgekommen <b className="num">+{sekunden(e.ms)}</b>
      </p>
    );
  }
  return (
    <p className="pw-meldung ist-stehen" role="status">
      Richtig: stehen gelassen
    </p>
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
    : mine.closed + mine.leaked < cfg.red.length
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
