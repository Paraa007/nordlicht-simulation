import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** Rückfall, falls animationend des alten Texts nie kommt: länger als die längste Aus-Dauer (Beamer) */
const RAUS_MS = 500;
/** Ein Text, der erst so kurz da ist, ist noch nicht eingeblendet: Er gleitet nicht hinaus, sondern wird still ersetzt */
const JUNG_MS = 250;

/**
 * Text, der bei einer Änderung nicht hart umspringt: der alte gleitet nach oben und blendet aus,
 * der neue kommt von unten (Dauern --wt-aus, --wt-ein, --wt-nach, Weg --wt-weg in app.css).
 * Beide liegen in derselben Rasterzelle, die Größe des Rahmens bestimmt der längere Text.
 * Beim ersten Anzeigen bewegt sich nichts. Mehrere Wechsel kurz hintereinander: Der zuerst hinausgleitende
 * Text gleitet weiter, kaum eingeblendete Zwischentexte werden still ersetzt (kein Aufblitzen).
 * Ohne Animation (animation: none) verschwindet der alte sofort.
 */
export function Wechseltext({ text, className }: { text: string; className?: string }) {
  const [stand, setStand] = useState({ text, n: 0, seit: 0, alt: null as string | null, altN: 0 });
  if (stand.text !== text) {
    const jetzt = performance.now();
    const jung = stand.n > 0 && jetzt - stand.seit < JUNG_MS;
    setStand({
      text,
      n: stand.n + 1,
      seit: jetzt,
      alt: jung ? stand.alt : stand.text,
      altN: jung ? stand.altN : stand.n,
    });
  }
  const altRef = useRef<HTMLSpanElement>(null);
  const weg = () => setStand((s) => (s.alt === null ? s : { ...s, alt: null }));

  useLayoutEffect(() => {
    if (stand.alt === null) return;
    const el = altRef.current;
    if (!el || getComputedStyle(el).animationName === 'none') weg();
  }, [stand.altN, stand.alt]);
  useEffect(() => {
    if (stand.alt === null) return;
    const t = window.setTimeout(weg, RAUS_MS);
    return () => window.clearTimeout(t);
  }, [stand.altN, stand.alt]);

  return (
    <span className={`wt${className ? ` ${className}` : ''}`}>
      {stand.alt !== null && (
        <span key={`a${stand.altN}`} ref={altRef} className="wt-alt" aria-hidden="true" onAnimationEnd={(e) => e.target === e.currentTarget && weg()}>
          {stand.alt}
        </span>
      )}
      <span key={`n${stand.n}`} className={stand.n > 0 ? 'wt-neu' : undefined}>
        {stand.text}
      </span>
    </span>
  );
}
