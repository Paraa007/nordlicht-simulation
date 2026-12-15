import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { HintView } from '@nordlicht/shared';

/** Hinweise, die dieses Gerät schon gezeigt hat: nur beim ersten Erscheinen hervorheben (media → intro → voting) */
const gesehen = new Set<string>();

export interface RolleKarteProps {
  hint: HintView;
  /** Kennung des Hinweises, z. B. Session-Code, Runde und Rolle */
  merk: string;
  /**
   * In der Abstimmung: Drängt die Karte die Antworten aus dem sichtbaren Bereich, klappt sie zu.
   * Zugeklappt bleiben "Ihre Rolle: …" und die erste Zeile des Hinweises sichtbar, ein Tipp klappt auf.
   */
  klappbar?: boolean;
  /** Zugeklappt reicht der Platz immer noch nicht: die Seite darf weiter verdichten (z. B. Rundenzeile weglassen) */
  onEng?: () => void;
}

/** Eigener Rollenhinweis (Spezifikation 11.5): oben die Rolle, darunter der Hinweistext */
export function RolleKarte({ hint, merk, klappbar = false, onEng }: RolleKarteProps) {
  const [neu] = useState(() => !gesehen.has(merk));
  const [offen, setOffen] = useState(true);
  const ref = useRef<HTMLElement>(null);
  // Nach dem ersten eigenen Tipp bestimmt die Person, ob die Karte offen ist
  const vonHand = useRef(false);
  const stand = useRef({ offen, onEng });
  stand.current = { offen, onEng };
  const textId = useId();

  useEffect(() => {
    gesehen.add(merk);
  }, [merk]);

  // Messen vor dem ersten Bild und bei jeder Größenänderung der Seite (z. B. Bestätigung nach dem Abstimmen):
  // Muss die Seite scrollen, damit Antworten und Knopf sichtbar sind, klappt die Karte zu; reicht auch das
  // nicht, darf die Seite weiter verdichten. Aufgeklappt wird nie von selbst.
  useLayoutEffect(() => {
    const el = ref.current;
    const main = el?.closest<HTMLElement>('.shell-main');
    const phase = el?.closest<HTMLElement>('.vt-phase');
    if (!klappbar || !main || !phase) return;
    // Aus den Layout-Maßen (offsetTop/offsetHeight), nicht aus scrollHeight: Einblend-Bewegungen (transform)
    // sollen die Karte nicht zuklappen. offsetParent der Phase ist .shell-main (position: relative).
    const zuHoch = () => {
      const unten = parseFloat(getComputedStyle(main).paddingBottom) || 0;
      return phase.offsetTop + phase.offsetHeight > main.clientHeight - unten + 1;
    };
    const pruefen = () => {
      if (vonHand.current || !zuHoch()) return;
      if (stand.current.offen) setOffen(false);
      else stand.current.onEng?.();
    };
    pruefen();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(pruefen);
    for (const kind of Array.from(phase.children)) ro.observe(kind);
    ro.observe(main);
    return () => ro.disconnect();
  }, [klappbar]);

  const kopf = (
    <span className="vt-rolle-kopf">
      Ihre Rolle: <strong className="vt-rolle-name">{hint.label}</strong>
    </span>
  );

  if (!klappbar) {
    return (
      <section ref={ref} className={`vt-rolle${neu ? ' ist-neu' : ''}`} aria-label={`Ihre Rolle: ${hint.label}`}>
        <p>{kopf}</p>
        <p className="vt-rolle-text">{hint.text}</p>
      </section>
    );
  }

  return (
    <section ref={ref} className={`vt-rolle ist-klappbar${offen ? ' ist-offen' : ''}${neu ? ' ist-neu' : ''}`}>
      <button
        type="button"
        className="vt-rolle-knopf"
        aria-expanded={offen}
        aria-controls={textId}
        onClick={() => {
          vonHand.current = true;
          setOffen((o) => !o);
        }}
      >
        {kopf}
        <span className="vt-rolle-mehr">{offen ? 'weniger' : 'mehr'}</span>
        <svg className="vt-rolle-pfeil" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 9.5l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span id={textId} className="vt-rolle-text">
          {hint.text}
        </span>
      </button>
    </section>
  );
}
