// Spiel 1, Belege-Marathon (kind 'tap'): Ankündigung, laufendes Spiel, Ergebnis
import { useEffect, useRef, type CSSProperties } from 'react';
import type { GameLive, GameResultView, GameView, KpiView } from '@nordlicht/shared';
import { klang, klangEinmal } from '../../../lib/klang';
import { useZaehler } from '../../../lib/useZaehler';
import {
  CountdownEbene,
  anfangsLauf,
  Restzeit,
  SpielMarke,
  Spaeter,
  StatusMarke,
  TopDrei,
  Wirkung,
  useCountdown,
  useRestzeit,
} from './Teile';
import {
  groessteZahl,
  gleicheBezeichnung,
  nachlauf,
  ohneBewegung,
  puls,
  setzeKlasse,
  setzeText,
  setzeTransform,
  teileAnsage,
  useBildschleife,
  zahl,
  zufall,
  type Uhr,
} from './uhr';

/** Regel, falls die Datei keine nennt */
const REGEL_STANDARD = 'Jeder Tipp auf Ihrem Handy setzt einen Haken. Es zählt die Summe aller.';

/** Stapel Belege, der oberste mit Haken */
function BelegStapel({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 220 240" aria-hidden="true">
      <g className="sg-beleg sg-beleg-3">
        <rect x="52" y="8" width="140" height="180" rx="4" />
      </g>
      <g className="sg-beleg sg-beleg-2">
        <rect x="38" y="24" width="140" height="180" rx="4" />
      </g>
      <g className="sg-beleg sg-beleg-1">
        <rect x="24" y="40" width="140" height="180" rx="4" />
        <path className="sg-beleg-zeile" d="M44 72h100M44 96h76M44 120h88M44 144h60" />
        <circle className="sg-beleg-kreis" cx="150" cy="190" r="34" />
        <path className="sg-beleg-haken" d="M134 190l11 11 22-23" />
      </g>
    </svg>
  );
}

// ---------- game_intro ----------

export function TapIntro({ game }: { game: GameView }) {
  const { marke, rest } = teileAnsage(game.texts.intro);
  // Die Marke vorn ("BELEGE-MARATHON:") wiederholt meist nur den Titel; dann fällt sie weg
  const zeigeMarke = marke && !gleicheBezeichnung(marke, game.title) ? marke : null;
  const ziel = useZaehler(game.target, 500);
  return (
    <div className="sg-intro sg-tap-intro">
      <div className="sg-intro-text">
        <SpielMarke game={game} />
        <h1 className="sg-titel">{game.title}</h1>
        {zeigeMarke && <p className="sg-ansage-marke">{zeigeMarke}</p>}
        <p className="sg-ansage">{rest}</p>
        <p className="sg-regel">
          <span className="sg-regel-zeichen" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="40" height="40">
              <path d="M9 11V5.5a1.5 1.5 0 013 0V10m0 0V4.5a1.5 1.5 0 013 0V10m0 0V6a1.5 1.5 0 013 0v7c0 4-2.5 7-6 7h-1c-2.5 0-4-1-5.5-3L4 13.5a1.6 1.6 0 012.5-2L9 14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          {game.texts.rule ?? REGEL_STANDARD}
        </p>
        <p className="sg-gleich">
          <i className="sg-gleich-punkt" aria-hidden="true" />
          Gleich geht es los.
        </p>
      </div>
      <div className="sg-intro-bild">
        <BelegStapel className="sg-stapel" />
        <p className="sg-intro-ziel">
          <span className="sg-klein">Ziel</span>
          <span className="sg-intro-ziel-zahl">{zahl(ziel)}</span>
          <span className="sg-intro-ziel-wort">Haken</span>
        </p>
      </div>
    </div>
  );
}

// ---------- game_live ----------

const MEILENSTEINE = [0.25, 0.5, 0.75, 1] as const;
const MEILENSTEIN_TEXT: Record<number, string> = {
  0.25: '25 % geschafft',
  0.5: 'Die Hälfte geschafft',
  0.75: '75 % geschafft',
  1: 'Ziel erreicht! Jeder weitere Haken zählt.',
};
const MAX_PARTIKEL = 26;
const HAKEN_SVG =
  '<svg viewBox="0 0 24 24" width="44" height="44" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

export function TapLive({ game, live, uhr, ruhig }: { game: GameView; live: GameLive | null; uhr: Uhr; ruhig: boolean }) {
  const schluessel = `tap-${game.index}-${game.startsAt ?? 'x'}`;
  const cd = useCountdown(schluessel, ruhig);
  const rz = useRestzeit();
  const buehne = useRef<HTMLDivElement>(null);
  const zahlEl = useRef<HTMLSpanElement>(null);
  const zielEl = useRef<HTMLSpanElement>(null);
  const spur = useRef<HTMLDivElement>(null);
  const fuell = useRef<HTMLSpanElement>(null);
  const ueber = useRef<HTMLSpanElement>(null);
  const zielMarke = useRef<HTMLSpanElement>(null);
  const ticks = useRef<(HTMLSpanElement | null)[]>([]);
  const status = useRef<HTMLParagraphElement>(null);
  const partikel = useRef<HTMLDivElement>(null);
  const stapel = useRef<HTMLDivElement>(null);
  const breite = useRef(1600);
  const anfang = useRef(anfangsLauf(uhr(), game.startsAt)).current;

  // Letzter bekannter Stand: live kann beim Phasenwechsel kurz null sein, dann bleibt das Bild stehen
  const s = useRef({
    letzt: null as GameLive | null,
    gezeigt: 0,
    hatLive: false,
    erreicht: new Set<number>(),
    pulsZeit: 0,
    pulsWert: 0,
    partikelRest: 0,
    aktiv: 0,
    lief: false,
    um: false,
    zufall: zufall(game.index + 7),
  });
  if (live && live.index === game.index) s.current.letzt = live;

  useEffect(() => {
    const el = spur.current;
    if (!el) return;
    breite.current = el.clientWidth || breite.current;
    const ro = new ResizeObserver(() => (breite.current = el.clientWidth || breite.current));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const meilenstein = (q: number, still: boolean) => {
    const st = s.current;
    if (st.erreicht.has(q)) return;
    st.erreicht.add(q);
    const i = MEILENSTEINE.indexOf(q as (typeof MEILENSTEINE)[number]);
    const t = ticks.current[i] ?? null;
    setzeKlasse(t, 'ist-erreicht', true);
    setzeText(status.current, MEILENSTEIN_TEXT[q] ?? '');
    setzeKlasse(status.current, 'ist-ziel', q >= 1);
    if (still) return;
    // Nur die Linie und die Beschriftung bewegen: die Marke selbst trägt ihre Position als transform
    puls(t?.querySelector('i') ?? null, [{ transform: 'scaleY(1.9)' }, { transform: 'scaleY(1)' }], 600, ruhig);
    puls(t?.querySelector('b') ?? null, [{ opacity: 0.2 }, { opacity: 1 }], 600, ruhig);
    puls(status.current, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], 500, ruhig);
    puls(stapel.current, [{ transform: 'scale(1.12) rotate(-3deg)' }, { transform: 'none' }], 650, ruhig);
    if (q >= 1) klangEinmal(`${schluessel}-ziel`, 'zielErreicht');
    else klangEinmal(`${schluessel}-m${q}`, 'meilenstein', { hoehe: q });
  };

  const partikelStarten = (x: number) => {
    const ebene = partikel.current;
    const st = s.current;
    if (!ebene || ohneBewegung(ruhig) || st.aktiv >= MAX_PARTIKEL) return;
    const el = document.createElement('span');
    el.className = 'sg-partikel';
    el.innerHTML = HAKEN_SVG;
    ebene.appendChild(el);
    st.aktiv++;
    const r = st.zufall;
    const dx = (r() - 0.5) * 120;
    const hoch = 140 + r() * 180;
    const dreh = (r() - 0.5) * 40;
    const a = el.animate(
      [
        { transform: `translate(${x}px, 0) scale(.5)`, opacity: 0 },
        { transform: `translate(${x + dx * 0.25}px, ${-hoch * 0.2}px) scale(1)`, opacity: 1, offset: 0.18 },
        { transform: `translate(${x + dx}px, ${-hoch}px) scale(.8) rotate(${dreh}deg)`, opacity: 0 },
      ],
      { duration: 900 + r() * 500, easing: 'cubic-bezier(.22, 1, .36, 1)' },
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
    const target = Math.max(1, L?.target ?? game.target);
    const jetzt = uhr();
    const lauf = cd.aktualisiere(jetzt, startsAt);
    setzeKlasse(buehne.current, 'ist-vorher', lauf !== 'laeuft');
    const um = rz.aktualisiere(jetzt, startsAt, endsAt, !!L?.over);
    if (lauf === 'laeuft' && !um) st.lief = true;

    const ziel = L?.value ?? 0;
    // Neu geladen mitten im Spiel: sofort auf den Stand springen, ohne Töne und Haken-Schwarm
    let still = false;
    if (!st.hatLive && L) {
      st.hatLive = true;
      if (startsAt !== null && jetzt > startsAt + 800) {
        st.gezeigt = ziel;
        st.pulsWert = ziel;
        still = true;
      }
    }
    const vorher = st.gezeigt;
    st.gezeigt = ruhig ? Math.max(st.gezeigt, ziel) : nachlauf(st.gezeigt, ziel, dt);
    const g = st.gezeigt;

    // Zahl und Balken. S ist die Skala: bis zum Ziel steht das Ziel rechts, darüber hinaus wandert es nach links
    setzeText(zahlEl.current, zahl(Math.floor(g)));
    setzeText(zielEl.current, zahl(target));
    const skala = Math.max(target, g);
    const anteil = Math.min(g, target) / skala;
    setzeTransform(fuell.current, `scaleX(${anteil.toFixed(4)})`);
    const ueberAnteil = g > target ? (g - target) / skala : 0;
    setzeTransform(ueber.current, `translateX(${((target / skala) * 100).toFixed(3)}%) scaleX(${ueberAnteil.toFixed(4)})`);
    setzeTransform(zielMarke.current, `translateX(${((target / skala) * 100).toFixed(3)}%)`);
    MEILENSTEINE.forEach((q, i) => {
      if (q < 1) setzeTransform(ticks.current[i] ?? null, `translateX(${(((q * target) / skala) * 100).toFixed(3)}%)`);
    });
    setzeKlasse(buehne.current, 'ist-ueber', g > target);

    for (const q of MEILENSTEINE) if (g >= q * target) meilenstein(q, still);

    if (!still && lauf === 'laeuft') {
      // Haken steigen am Ende des Balkens auf, etwa 160 über das ganze Ziel
      st.partikelRest += (g - vorher) / Math.max(1, target / 160);
      const x = Math.min(1, g / skala) * breite.current;
      let n = 0;
      while (st.partikelRest >= 1 && n < 4) {
        st.partikelRest -= 1;
        n++;
        partikelStarten(x);
      }
      if (st.partikelRest > 6) st.partikelRest = 6;
      // Dezenter Puls, höher mit dem Fortschritt
      const t = performance.now();
      if (!um && ziel > st.pulsWert && t - st.pulsZeit > 260) {
        st.pulsZeit = t;
        st.pulsWert = ziel;
        klang.spiele('puls', { hoehe: Math.min(1, g / target), pegel: 0.8 });
      }
    }

    if (um && !st.um) {
      st.um = true;
      if (st.lief) klangEinmal(`${schluessel}-um`, 'zeitUm');
    }
    setzeKlasse(buehne.current, 'ist-um', um);
    if (um) setzeText(status.current, g >= target ? 'Zeit um. Ziel erreicht!' : 'Zeit um. Das Ergebnis kommt gleich.');
  });

  return (
    <div className="sg-live sg-tap-live">
      <div ref={buehne} className={`sg-buehne${anfang.lauf !== 'laeuft' ? ' ist-vorher' : ''}`}>
        <div className="sg-live-kopf">
          <p className="sg-live-titel">{game.title}</p>
          <Restzeit steuerung={rz} />
        </div>
        <div className="sg-tap-mitte">
          <div ref={stapel} className="sg-tap-stapel">
            <BelegStapel className="sg-stapel" />
          </div>
          <p className="sg-tap-zahl">
            <span ref={zahlEl} className="sg-riesenzahl">
              0
            </span>
            <span className="sg-tap-einheit">
              <span className="sg-tap-wort">Haken</span>
              <span className="sg-tap-ziel">
                Ziel <span ref={zielEl}>{zahl(game.target)}</span>
              </span>
            </span>
          </p>
        </div>
        <div className="sg-balken">
          <div className="sg-balken-partikel" ref={partikel} aria-hidden="true" />
          <div ref={spur} className="sg-balken-spur">
            <span ref={fuell} className="sg-balken-fuellung" />
            <span ref={ueber} className="sg-balken-ueber" />
          </div>
          <div className="sg-balken-marken" aria-hidden="true">
            {MEILENSTEINE.slice(0, 3).map((q, i) => (
              <span key={q} ref={(el) => void (ticks.current[i] = el)} className="sg-balken-tick" style={{ transform: `translateX(${q * 100}%)` } as CSSProperties}>
                <i />
                <b>{q * 100} %</b>
              </span>
            ))}
            <span ref={(el) => void ((zielMarke.current = el), (ticks.current[3] = el))} className="sg-balken-ziel" style={{ transform: 'translateX(100%)' }}>
              <i />
              <b>Ziel</b>
            </span>
          </div>
        </div>
        <p ref={status} className="sg-live-status" aria-live="polite" />
      </div>
      <CountdownEbene steuerung={cd} anfang={anfang} oben={game.title} unten="Tippen Sie auf Ihrem Handy, sobald es losgeht." />
    </div>
  );
}

// ---------- game_result ----------

export function TapErgebnis({ game, result, kpis, ruhig }: { game: GameView; result: GameResultView; kpis: KpiView[]; ruhig: boolean }) {
  const schluessel = `tap-${game.index}-ergebnis-${result.value}`;
  useEffect(() => {
    klangEinmal(schluessel, result.success ? 'fanfare' : 'verfehlt');
  }, [schluessel, result.success]);
  const wert = useZaehler(result.value, 900);
  const ki = groessteZahl(game.texts.pointe);
  const pointe = game.texts.pointe;
  const teamAnteil = ki ? Math.min(1, result.value / ki) : 0;

  return (
    <div className={`sg-ergebnis sg-tap-ergebnis ${result.success ? 'ist-gut' : 'ist-schlecht'}`}>
      <div className="sg-ergebnis-kopf">
        <div className="sg-ergebnis-aussage">
          <StatusMarke gut={result.success} text={result.success ? 'Ziel erreicht' : 'Ziel verfehlt'} />
          <h1 className="sg-ergebnis-text">{result.message}</h1>
          <p className="sg-ergebnis-zahlen">
            {result.participants === 0 ? (
              'Niemand hat mitgespielt.'
            ) : result.success ? (
              <>
                Ziel waren {zahl(result.target)} Haken, geschafft sind <b>{zahl(wert)}</b>.
              </>
            ) : (
              <>
                Es fehlten <b>{zahl(Math.max(0, result.target - wert))}</b> Haken.
              </>
            )}
          </p>
        </div>
        <Wirkung effects={result.effects} kpis={kpis} />
      </div>
      <div className={`sg-ergebnis-raster${pointe ? '' : ' ohne-pointe'}`}>
        <TopDrei titel="Die meisten Haken" top={result.top} leer={result.participants === 0 ? 'Keine Rangliste.' : 'Niemand hat getippt.'} wert={(v) => `${zahl(v)} Haken`} />
        {pointe && (
          <Spaeter nachMs={2600} ruhig={ruhig} schluessel={schluessel} className="sg-ki">
            {(da) => (
              <>
                <p className="sg-ki-marke">
                  <i aria-hidden="true" />
                  In derselben Zeit
                </p>
                {ki !== null && (
                  <div className="sg-ki-vergleich">
                    <div className="sg-ki-zeile">
                      <span className="sg-ki-name">Ihr Team</span>
                      <span className="sg-ki-spur">
                        <span className="sg-ki-fuellung ist-team" style={{ transform: `scaleX(${da ? Math.max(0.006, teamAnteil) : 0})` }} />
                      </span>
                      <span className="sg-ki-wert">{zahl(result.value)}</span>
                    </div>
                    <div className="sg-ki-zeile">
                      <span className="sg-ki-name">KI-Analyse</span>
                      <span className="sg-ki-spur">
                        <span className="sg-ki-fuellung ist-ki" style={{ transform: `scaleX(${da ? 1 : 0})` }} />
                      </span>
                      <span className="sg-ki-wert">{zahl(ki)}</span>
                    </div>
                  </div>
                )}
                <p className="sg-ki-text">{pointe}</p>
              </>
            )}
          </Spaeter>
        )}
      </div>
    </div>
  );
}
