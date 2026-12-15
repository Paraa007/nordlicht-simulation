// Bausteine, die beide Spiele teilen: Countdown, Restzeit, Top 3, Wirkung, KI-Moment
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import type { Effects, GameView, KpiView, TopEntry } from '@nordlicht/shared';
import { klangEinmal } from '../../../lib/klang';
import { formatDelta } from '../../../lib/format';
import { puls, setzeKlasse, setzeText, setzeTransform } from './uhr';

// ---------- Kopf über dem Spiel ----------

/** Monat in der Geschichte, z. B. "Juni". Die Spielnummer steht schon in der Kopfzeile des Beamers. */
export function SpielMarke({ game }: { game: GameView }) {
  if (!game.month) return null;
  return <p className="sg-marke">{game.month}</p>;
}

// ---------- Countdown ----------

export type Lauf = 'warten' | 'countdown' | 'laeuft';

export interface CountdownSteuerung {
  ebene: RefObject<HTMLDivElement | null>;
  zahl: RefObject<HTMLSpanElement | null>;
  /** Im Bildaufbau aufrufen. Liefert, ob das Spiel noch wartet, zählt oder läuft. */
  aktualisiere: (jetzt: number, startsAt: number | null) => Lauf;
}

/**
 * Steuerung für den großen Countdown 3, 2, 1 bis startsAt (Serverzeit). Ticks und Startsignal klingen nur,
 * wenn der Countdown hier auch zu sehen war (nicht nach einem Neuladen mitten im Spiel).
 */
export function useCountdown(schluessel: string, ruhig: boolean): CountdownSteuerung {
  const ebene = useRef<HTMLDivElement>(null);
  const zahl = useRef<HTMLSpanElement>(null);
  const z = useRef({ n: -1, gesehen: false, los: false, losBis: 0 });
  const ruhigRef = useRef(ruhig);
  ruhigRef.current = ruhig;

  const aktualisiere = (jetzt: number, startsAt: number | null): Lauf => {
    const s = z.current;
    const el = ebene.current;
    if (startsAt === null) {
      setzeKlasse(el, 'ist-da', true);
      setzeKlasse(el, 'ist-warten', true);
      return 'warten';
    }
    setzeKlasse(el, 'ist-warten', false);
    if (jetzt < startsAt) {
      const n = Math.min(9, Math.max(1, Math.ceil((startsAt - jetzt) / 1000)));
      if (n !== s.n) {
        s.n = n;
        s.gesehen = true;
        setzeText(zahl.current, String(n));
        setzeKlasse(el, 'ist-da', true);
        setzeKlasse(el, 'ist-los', false);
        puls(zahl.current, [{ opacity: 0, transform: 'scale(1.35)' }, { opacity: 1, transform: 'scale(1)' }], 520, ruhigRef.current);
        if (n <= 3) klangEinmal(`${schluessel}-tick-${n}`, 'tick', { hoehe: n === 1 ? 1 : 0 });
      }
      return 'countdown';
    }
    if (s.gesehen && !s.los) {
      s.los = true;
      s.losBis = performance.now() + 750;
      setzeText(zahl.current, 'Los!');
      setzeKlasse(el, 'ist-los', true);
      puls(zahl.current, [{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'scale(1)' }], 380, ruhigRef.current);
      klangEinmal(`${schluessel}-start`, 'start');
    }
    setzeKlasse(el, 'ist-da', s.los && performance.now() < s.losBis);
    return 'laeuft';
  };

  return { ebene, zahl, aktualisiere };
}

/** Stand beim ersten Zeichnen, damit nichts aufblitzt (z. B. der Countdown nach dem Neuladen mitten im Spiel) */
export function anfangsLauf(jetzt: number, startsAt: number | null): { lauf: Lauf; zahl: number } {
  if (startsAt === null) return { lauf: 'warten', zahl: 3 };
  if (jetzt < startsAt) return { lauf: 'countdown', zahl: Math.min(9, Math.max(1, Math.ceil((startsAt - jetzt) / 1000))) };
  return { lauf: 'laeuft', zahl: 0 };
}

/** Ebene über dem Spiel mit der großen Zahl. Text darüber und darunter je Spiel. */
export function CountdownEbene({ steuerung, anfang, oben, unten, alarm }: { steuerung: CountdownSteuerung; anfang: { lauf: Lauf; zahl: number }; oben: string; unten: string; alarm?: boolean }) {
  const klasse = ['sg-countdown', anfang.lauf !== 'laeuft' && 'ist-da', anfang.lauf === 'warten' && 'ist-warten', alarm && 'ist-alarm'].filter(Boolean).join(' ');
  return (
    <div ref={steuerung.ebene} className={klasse} aria-live="polite">
      <p className="sg-countdown-oben">{oben}</p>
      <span ref={steuerung.zahl} className="sg-countdown-zahl">
        {anfang.zahl || ''}
      </span>
      <p className="sg-countdown-unten">{unten}</p>
      <p className="sg-countdown-warten">Gleich geht es los.</p>
    </div>
  );
}

// ---------- Restzeit ----------

export interface RestzeitSteuerung {
  leiste: RefObject<HTMLSpanElement | null>;
  text: RefObject<HTMLSpanElement | null>;
  rahmen: RefObject<HTMLDivElement | null>;
  /** Im Bildaufbau aufrufen; liefert true, sobald die Zeit um ist */
  aktualisiere: (jetzt: number, startsAt: number | null, endsAt: number | null, over: boolean) => boolean;
}

export function useRestzeit(): RestzeitSteuerung {
  const leiste = useRef<HTMLSpanElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const rahmen = useRef<HTMLDivElement>(null);
  const aktualisiere = (jetzt: number, startsAt: number | null, endsAt: number | null, over: boolean) => {
    if (startsAt === null || endsAt === null) {
      setzeText(text.current, '');
      return false;
    }
    const dauer = Math.max(1, endsAt - startsAt);
    const rest = Math.min(dauer, Math.max(0, endsAt - jetzt));
    const um = over || rest <= 0;
    setzeTransform(leiste.current, `scaleX(${(rest / dauer).toFixed(4)})`);
    setzeText(text.current, um ? 'Zeit um' : `noch ${Math.ceil(rest / 1000)} s`);
    setzeKlasse(rahmen.current, 'ist-knapp', !um && rest <= 5000);
    setzeKlasse(rahmen.current, 'ist-um', um);
    return um;
  };
  return { leiste, text, rahmen, aktualisiere };
}

/** Restzeit als Zahl und schmale Leiste, die nach links abläuft */
export function Restzeit({ steuerung }: { steuerung: RestzeitSteuerung }) {
  return (
    <div ref={steuerung.rahmen} className="sg-rest">
      <span className="sg-rest-uhr" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="36" height="36">
          <circle cx="12" cy="13" r="8" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M12 9v4l2.5 2M10 3h4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </span>
      <span ref={steuerung.text} className="sg-rest-text" />
      <span className="sg-rest-spur">
        <span ref={steuerung.leiste} className="sg-rest-leiste" />
      </span>
    </div>
  );
}

// ---------- Ergebnis ----------

/** Status mit Zeichen und Wort, nie nur Farbe */
export function StatusMarke({ gut, text }: { gut: boolean; text: string }) {
  return (
    <span className={`sg-status ${gut ? 'ist-gut' : 'ist-schlecht'}`}>
      <svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true">
        {gut ? (
          <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        ) : (
          <path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
        )}
      </svg>
      {text}
    </span>
  );
}

/** Wirkung auf die Kennzahlen in der Reihenfolge der Kennzahlen; Nullen fallen weg */
export function Wirkung({ effects, kpis }: { effects: Effects; kpis: KpiView[] }) {
  const reihe = kpis.length > 0 ? kpis.map((k, i) => ({ key: k.key, label: k.label, i })) : Object.keys(effects).map((key, i) => ({ key, label: key, i }));
  const zeilen = reihe.filter((k) => Math.round(effects[k.key] ?? 0) !== 0);
  return (
    <div className="sg-wirkung">
      <p className="sg-klein">Wirkung auf die Kennzahlen</p>
      {zeilen.length === 0 ? (
        <p className="sg-wirkung-leer">Keine Veränderung.</p>
      ) : (
        <ul className="sg-wirkung-liste">
          {zeilen.map((k) => {
            const d = Math.round(effects[k.key] ?? 0);
            return (
              <li key={k.key} className={`sg-wirkung-zeile kc-k${(k.i % 3) + 1}`}>
                <i className="sg-wirkung-marke" aria-hidden="true" />
                <span className="sg-wirkung-name">{k.label}</span>
                <b className={`sg-wirkung-wert ${d > 0 ? 'ist-plus' : 'ist-minus'}`}>{formatDelta(d)}</b>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Top 3: Platz, Vorname, Spielernummer, Wert. Ohne Einträge ein ruhiger Hinweis. */
export function TopDrei({ titel, top, wert, leer }: { titel: string; top: TopEntry[]; wert: (v: number) => ReactNode; leer: string }) {
  return (
    <div className="sg-top">
      <p className="sg-klein">{titel}</p>
      {top.length === 0 ? (
        <p className="sg-top-leer">{leer}</p>
      ) : (
        <ol className="sg-top-liste">
          {top.slice(0, 3).map((e, i) => (
            <li key={`${e.rank}-${e.number}`} className={`sg-top-zeile${e.rank === 1 ? ' ist-erster' : ''}`} style={{ '--i': i } as CSSProperties}>
              <span className="sg-top-platz" aria-label={`Platz ${e.rank}`}>
                {e.rank}
              </span>
              <span className="sg-top-person">
                <span className="sg-top-name">{e.name}</span>
                <span className="sg-top-nr">Nr. {e.number}</span>
              </span>
              <span className="sg-top-wert">{wert(e.value)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/**
 * Erscheint nach einer Pause als eigener Moment (KI-Pointe). Bei reduzierter Bewegung sofort.
 * `kind` bekommt, ob der Moment schon da ist (für Balken, die sich dann in einem Zug füllen).
 */
export function Spaeter({ nachMs, ruhig, schluessel, className, children }: { nachMs: number; ruhig: boolean; schluessel: string; className: string; children: (da: boolean) => ReactNode }) {
  const [da, setDa] = useState(ruhig);
  useEffect(() => {
    if (ruhig) {
      setDa(true);
      return;
    }
    const t = window.setTimeout(() => setDa(true), nachMs);
    return () => window.clearTimeout(t);
  }, [nachMs, ruhig]);
  useEffect(() => {
    if (da) klangEinmal(`${schluessel}-ki`, 'ki');
  }, [da, schluessel]);
  return (
    <div className={`${className}${da ? ' ist-da' : ''}`} aria-hidden={da ? undefined : true}>
      {children(da)}
    </div>
  );
}

/** Passende Stände am Karrieremarkt */
export function Staende({ stands }: { stands: string[] }) {
  if (stands.length === 0) return null;
  return (
    <div className="sg-staende">
      <p className="sg-klein">Passende Stände am Karrieremarkt</p>
      <ul className="sg-staende-liste">
        {stands.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
    </div>
  );
}
