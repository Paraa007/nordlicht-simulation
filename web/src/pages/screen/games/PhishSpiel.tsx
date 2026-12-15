// Spiel 2, Phishing-Welle (kind 'phishing'): Alarm, Schutzschild in Echtzeit, Ergebnis
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { GameLive, GameResultView, GameView, KpiView } from '@nordlicht/shared';
import { klang, klangEinmal } from '../../../lib/klang';
import { useZaehler } from '../../../lib/useZaehler';
import { MAX_RISSE, Schild, risseFuer } from './Schild';
import { CountdownEbene, anfangsLauf, Restzeit, SpielMarke, Spaeter, Staende, StatusMarke, TopDrei, Wirkung, useCountdown, useRestzeit } from './Teile';
import { nachlauf, ohneBewegung, ohneRegel, puls, sekunden, setzeKlasse, setzeText, setzeTransform, teileAnsage, useBildschleife, zahl, zufall, type Uhr } from './uhr';

/** Anteil der roten Meldungen, ab dem das Schild hält (aus der Konfiguration, sonst 80 %) */
function haeltAb(game: GameView): number {
  if (game.redTotal && game.redTotal > 0) return game.target / game.redTotal;
  return game.config.kind === 'phishing' ? game.config.shieldShare : 0.8;
}

/** Ein Schlüssel je Einhängen: Töne klingen pro Erscheinen einmal, auch wenn React doppelt einhängt */
function useEinhaengSchluessel(vorne: string): string {
  return `${vorne}-${useRef(Math.random().toString(36).slice(2)).current}`;
}

// ---------- game_intro: Alarm ----------

/** Rotes Flackern über die ganze Leinwand (auch über die Kopfzeile), danach ein ruhiger roter Rahmen */
function AlarmBlitz() {
  // Eigener, unsichtbarer Anker: sein Ref steht schon fest, wenn der Layout-Effekt läuft
  const anker = useRef<HTMLSpanElement>(null);
  const [ziel, setZiel] = useState<Element | null>(null);
  useLayoutEffect(() => {
    setZiel(anker.current?.closest('.shell-screen') ?? anker.current?.closest('.sg') ?? null);
  }, []);
  const ebene = (
    <div className="sg-alarm-ebene" aria-hidden="true">
      <div className="sg-alarm-blitz" />
      <div className="sg-alarm-rahmen" />
    </div>
  );
  return (
    <>
      <span ref={anker} className="sg-alarm-anker" hidden />
      {ziel && createPortal(ebene, ziel)}
    </>
  );
}

function trenneAbsender(text: string): { von: string | null; text: string } {
  const i = text.indexOf(': ');
  if (i > 0 && i < 40) return { von: text.slice(0, i), text: text.slice(i + 2) };
  return { von: null, text };
}

export function PhishIntro({ game }: { game: GameView }) {
  const schluessel = useEinhaengSchluessel(`phish-${game.index}-alarm`);
  useEffect(() => {
    klangEinmal(schluessel, 'alarm');
  }, [schluessel]);
  const { marke, rest } = teileAnsage(game.texts.intro);
  const ansage = ohneRegel(rest, game.texts.rule);
  const cfg = game.config.kind === 'phishing' ? game.config : null;
  const rote = [cfg?.red[5], cfg?.red[0], cfg?.red[3]].map((t, i) => t ?? ['Konto gesperrt', 'Passwort läuft ab!', 'Postfach voll'][i]!);
  const gruen = trenneAbsender(cfg?.green[1] ?? cfg?.green[0] ?? 'Nordlicht: Termin 10 Uhr');
  const regel = game.texts.rule ?? 'Tippen Sie jede rote Meldung weg. Die grüne Nachricht Ihres Mandanten lassen Sie durch.';

  return (
    <div className="sg-intro sg-phish-intro">
      <AlarmBlitz />
      <div className="sg-alarm-kopf">
        <span className="sg-alarm-marke">
          <i className="sg-alarm-punkt" aria-hidden="true" />
          {marke ?? 'Sicherheitsalarm'}
        </span>
        <SpielMarke game={game} />
      </div>
      <h1 className="sg-alarm-titel">{game.texts.headline ?? game.title}</h1>
      <p className="sg-ansage">{ansage}</p>
      {/* Beispiel: kleine Meldungen, die quer über das Handy fliegen (wie auf dem Handy, nur größer) */}
      <div className="sg-regel-bild">
        <figure className="sg-meldungen ist-rot">
          <div className="sg-flugfeld" aria-hidden="true">
            {rote.map((t, i) => (
              <span key={i} className={`sg-meldung ist-rot sg-meldung-${i + 1}`}>
                <span className="sg-meldung-zeichen">!</span>
                <span className="sg-meldung-text">{t}</span>
              </span>
            ))}
          </div>
          <figcaption className="sg-meldung-tun">
            <svg viewBox="0 0 24 24" width="36" height="36" aria-hidden="true">
              <path d="M12 3v11M7.5 9.5L12 14l4.5-4.5M6 20h12" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Rote Meldungen wegtippen
          </figcaption>
        </figure>
        <figure className="sg-meldungen ist-gruen">
          <div className="sg-flugfeld" aria-hidden="true">
            <span className="sg-meldung ist-gruen sg-meldung-1">
              <span className="sg-meldung-zeichen">{(gruen.von ?? 'Mandant').slice(0, 1)}</span>
              <span className="sg-meldung-inhalt">
                <span className="sg-meldung-von">{gruen.von ?? 'Mandant'}</span>
                <span className="sg-meldung-text">{gruen.text}</span>
              </span>
            </span>
          </div>
          <figcaption className="sg-meldung-tun">
            <svg viewBox="0 0 24 24" width="36" height="36" aria-hidden="true">
              <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Grüne Nachricht durchlassen
          </figcaption>
        </figure>
        <p className="sg-regel sg-regel-alarm">{regel}</p>
      </div>
    </div>
  );
}

// ---------- game_live: Schutzschild ----------

const MAX_ANGRIFFE = 18;

export function PhishLive({ game, live, uhr, ruhig }: { game: GameView; live: GameLive | null; uhr: Uhr; ruhig: boolean }) {
  const schluessel = `phish-${game.index}-${game.startsAt ?? 'x'}`;
  const cd = useCountdown(schluessel, ruhig);
  const rz = useRestzeit();
  const buehne = useRef<HTMLDivElement>(null);
  const fuell = useRef<SVGRectElement>(null);
  const risse = useRef<SVGGElement>(null);
  const schild = useRef<SVGSVGElement>(null);
  const abgewehrt = useRef<HTMLSpanElement>(null);
  const durch = useRef<HTMLSpanElement>(null);
  const fertig = useRef<HTMLSpanElement>(null);
  const fertigLeiste = useRef<HTMLSpanElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const angriffe = useRef<HTMLDivElement>(null);

  const s = useRef({
    letzt: null as GameLive | null,
    gezeigt: 0,
    hatLive: false,
    risse: 0,
    trefferZeit: 0,
    gezaehlt: 0,
    aktiv: 0,
    lief: false,
    um: false,
    zufall: zufall(game.index + 99),
  });
  if (live && live.index === game.index) s.current.letzt = live;
  const marke = haeltAb(game);
  const anfang = useRef(anfangsLauf(uhr(), game.startsAt)).current;

  const angriff = () => {
    const ebene = angriffe.current;
    const st = s.current;
    if (!ebene || ohneBewegung(ruhig) || st.aktiv >= MAX_ANGRIFFE) return;
    const el = document.createElement('span');
    el.className = 'sg-angriff';
    ebene.appendChild(el);
    st.aktiv++;
    const r = st.zufall;
    const x0 = 360 + r() * 160;
    const y0 = (r() - 0.5) * 420;
    const a = el.animate(
      [
        { transform: `translate(${x0}px, ${y0}px) scale(1)`, opacity: 0 },
        { opacity: 1, offset: 0.2 },
        { transform: `translate(${40 + r() * 40}px, ${y0 * 0.15}px) scale(.55)`, opacity: 1, offset: 0.85 },
        { transform: `translate(20px, 0) scale(.2)`, opacity: 0 },
      ],
      { duration: 650 + r() * 250, easing: 'cubic-bezier(.4, 0, .6, 1)' },
    );
    a.onfinish = a.oncancel = () => {
      el.remove();
      st.aktiv--;
    };
  };

  useBildschleife((dt) => {
    const st = s.current;
    const L = st.letzt;
    const startsAt = L?.startsAt ?? game.startsAt;
    const endsAt = L?.endsAt ?? game.endsAt;
    const target = L?.target ?? game.target;
    const teilnehmende = L?.participants ?? game.participants;
    const redTotal = game.redTotal ?? 0;
    const jetzt = uhr();
    const lauf = cd.aktualisiere(jetzt, startsAt);
    setzeKlasse(buehne.current, 'ist-vorher', lauf !== 'laeuft');
    const um = rz.aktualisiere(jetzt, startsAt, endsAt, !!L?.over);
    if (lauf === 'laeuft' && !um) st.lief = true;

    const ziel = L?.value ?? 0;
    const leaked = L?.leaked ?? 0;
    const done = L?.done ?? 0;
    let still = false;
    if (!st.hatLive && L) {
      st.hatLive = true;
      if (startsAt !== null && jetzt > startsAt + 800) {
        st.gezeigt = ziel;
        st.gezaehlt = ziel;
        still = true;
      }
    }
    st.gezeigt = ruhig ? Math.max(st.gezeigt, ziel) : nachlauf(st.gezeigt, ziel, dt, 260);
    const g = st.gezeigt;

    setzeTransform(fuell.current, `scaleY(${(redTotal > 0 ? Math.min(1, g / redTotal) : 0).toFixed(4)})`);
    setzeText(abgewehrt.current, zahl(Math.floor(g)));
    setzeText(durch.current, zahl(leaked));
    setzeText(fertig.current, `${zahl(done)} von ${zahl(teilnehmende)}`);
    setzeTransform(fertigLeiste.current, `scaleX(${(teilnehmende > 0 ? Math.min(1, done / teilnehmende) : 0).toFixed(4)})`);

    // Treffer: Angriffe fliegen ins Schild, dazu ein kurzes Ping (ausgedünnt)
    const neu = Math.floor(g) - st.gezaehlt;
    if (neu > 0) {
      st.gezaehlt = Math.floor(g);
      if (!still && lauf === 'laeuft') {
        for (let i = 0; i < Math.min(3, neu); i++) angriff();
        const t = performance.now();
        if (t - st.trefferZeit > 160) {
          st.trefferZeit = t;
          klang.spiele('treffer', { pegel: 0.7 });
          puls(schild.current, [{ transform: 'scale(1.015)' }, { transform: 'scale(1)' }], 220, ruhig);
        }
      }
    }

    // Risse für durchgekommene Meldungen
    const k = risseFuer(leaked, redTotal, target);
    if (k > st.risse) {
      const kinder = risse.current?.children;
      for (let i = st.risse; i < Math.min(k, MAX_RISSE); i++) kinder?.[i]?.classList.add('ist-da');
      if (!still) {
        klang.spiele('riss');
        puls(schild.current, [{ transform: 'translateX(-8px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-3px)' }, { transform: 'none' }], 320, ruhig, 'linear');
      }
      st.risse = k;
    }

    const haelt = redTotal > 0 && g >= target;
    setzeKlasse(buehne.current, 'ist-haelt', haelt);
    setzeKlasse(buehne.current, 'ist-um', um);
    setzeKlasse(buehne.current, 'ist-bricht', !haelt && redTotal > 0 && leaked > redTotal - target);
    const alleFertig = teilnehmende > 0 && done >= teilnehmende;
    if (um && !st.um) {
      st.um = true;
      if (st.lief) klangEinmal(`${schluessel}-um`, 'zeitUm');
    }
    setzeText(
      status.current,
      um
        ? 'Zeit um. Das Ergebnis kommt gleich.'
        : alleFertig
          ? 'Alle sind fertig. Das Ergebnis kommt gleich.'
          : haelt
            ? 'Das Schild hält.'
            : redTotal > 0 && leaked > redTotal - target
              ? 'Zu viele Angriffe kommen durch.'
              : `Das Schild hält ab ${zahl(target)} abgewehrten Angriffen.`,
    );
  });

  const markeText = `${Math.round(marke * 100)} %`;
  return (
    <div className="sg-live sg-phish-live">
      <div ref={buehne} className={`sg-buehne${anfang.lauf !== 'laeuft' ? ' ist-vorher' : ''}`}>
        <div className="sg-live-kopf">
          <p className="sg-live-titel">{game.title}</p>
          <Restzeit steuerung={rz} />
        </div>
        <div className="sg-phish-raster">
          <div className="sg-phish-schild">
            <div className="sg-angriffe" ref={angriffe} aria-hidden="true" />
            <Schild marke={marke} fuellRef={fuell} risseRef={risse} rahmenRef={schild} markeText={markeText} />
          </div>
          <div className="sg-phish-zahlen">
            <p className="sg-phish-wert ist-abgewehrt">
              <span className="sg-klein">Abgewehrt</span>
              <span className="sg-phish-zeile">
                <span ref={abgewehrt} className="sg-riesenzahl">
                  0
                </span>
                <span className="sg-phish-von">von {zahl(game.redTotal ?? 0)}</span>
              </span>
            </p>
            <p className="sg-phish-wert ist-durch">
              <span className="sg-klein">Durchgekommen</span>
              <span ref={durch} className="sg-mittelzahl">
                0
              </span>
            </p>
            <p className="sg-phish-wert ist-fertig">
              <span className="sg-klein">Fertig</span>
              <span ref={fertig} className="sg-fertig-text" />
              <span className="sg-fertig-spur">
                <span ref={fertigLeiste} className="sg-fertig-leiste" />
              </span>
            </p>
          </div>
        </div>
        <p ref={status} className="sg-live-status" aria-live="polite" />
      </div>
      <CountdownEbene steuerung={cd} anfang={anfang} oben={game.texts.headline ?? game.title} unten="Tippen Sie die roten Meldungen auf Ihrem Handy weg." alarm />
    </div>
  );
}

// ---------- game_result ----------

export function PhishErgebnis({ game, result, kpis, ruhig }: { game: GameView; result: GameResultView; kpis: KpiView[]; ruhig: boolean }) {
  const schluessel = useEinhaengSchluessel(`phish-${game.index}-ergebnis`);
  useEffect(() => {
    klangEinmal(schluessel, result.success ? 'schildHaelt' : 'schildBricht');
  }, [schluessel, result.success]);
  const redTotal = result.redTotal ?? 0;
  const missed = result.missed ?? Math.max(0, redTotal - result.value);
  const wert = useZaehler(result.value, 900);
  const pointe = game.texts.pointe;
  const zeigeSpaeter = !!pointe || game.stands.length > 0;

  return (
    <div className={`sg-ergebnis sg-phish-ergebnis ${result.success ? 'ist-gut' : 'ist-schlecht'}`}>
      <div className="sg-ergebnis-kopf">
        <Schild
          className={`sg-schild-klein ${result.success ? 'ist-haelt' : 'ist-gebrochen'}`}
          marke={redTotal > 0 ? result.target / redTotal : haeltAb(game)}
          fuellung={redTotal > 0 ? result.value / redTotal : 0}
          risse={result.success ? risseFuer(missed, redTotal, result.target) : MAX_RISSE}
        />
        <div className="sg-ergebnis-aussage">
          <StatusMarke gut={result.success} text={result.success ? 'Schild gehalten' : 'Schild gebrochen'} />
          <h1 className="sg-ergebnis-text">{result.message}</h1>
          <p className="sg-ergebnis-zahlen">
            {redTotal === 0 ? (
              'Niemand hat mitgespielt.'
            ) : (
              <>
                <b>{zahl(wert)}</b> von {zahl(redTotal)} Angriffen abgewehrt, nötig waren {zahl(result.target)}
              </>
            )}
          </p>
        </div>
        <Wirkung effects={result.effects} kpis={kpis} />
      </div>
      <div className={`sg-ergebnis-raster${zeigeSpaeter ? '' : ' ohne-pointe'}`}>
        <TopDrei titel="Die schnellsten drei" top={result.top} leer={result.participants === 0 ? 'Keine Rangliste.' : 'Keine Rangliste: Niemand hat die Welle vollständig abgeschlossen.'} wert={(v) => sekunden(v)} />
        {zeigeSpaeter && (
          <Spaeter nachMs={2600} ruhig={ruhig} schluessel={schluessel} className="sg-ki">
            {() => (
              <>
                {pointe && (
                  <>
                    <p className="sg-ki-marke">
                      <i aria-hidden="true" />
                      KI und Mensch
                    </p>
                    <p className="sg-ki-text">{pointe}</p>
                  </>
                )}
                <Staende stands={game.stands} />
              </>
            )}
          </Spaeter>
        )}
      </div>
    </div>
  );
}
