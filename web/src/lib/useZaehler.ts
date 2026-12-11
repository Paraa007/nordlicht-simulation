import { useEffect, useRef, useState } from 'react';

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

/**
 * Zahl, die bei einer Änderung kurz hoch- oder herunterzählt, statt zu springen.
 * Beim Einhängen steht sofort der Zielwert da; bei reduzierter Bewegung immer.
 * Ändert sich das Ziel während des Zählens, geht es vom gerade gezeigten Wert weiter.
 */
export function useZaehler(ziel: number, ms = 300): number {
  const [wert, setWert] = useState(ziel);
  const gezeigt = useRef(ziel);
  gezeigt.current = wert;

  useEffect(() => {
    const von = gezeigt.current;
    if (von === ziel) return;
    if (typeof matchMedia === 'function' && matchMedia(REDUCED_MOTION).matches) {
      setWert(ziel);
      return;
    }
    let raf = 0;
    let t0 = -1;
    const tick = (t: number) => {
      if (t0 < 0) t0 = t;
      const p = Math.min(1, (t - t0) / ms);
      const e = 1 - (1 - p) ** 3; // ease-out
      setWert(p < 1 ? Math.round(von + (ziel - von) * e) : ziel);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    // Rückfall ohne Bildaufbau (Tab im Hintergrund): spätestens dann steht der Zielwert
    const t = window.setTimeout(() => setWert(ziel), ms + 200);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [ziel, ms]);

  return wert;
}
