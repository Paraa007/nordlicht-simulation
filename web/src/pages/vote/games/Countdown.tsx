import { useEffect, useState } from 'react';
import { serverJetzt } from './uhr';

/** Ganze Sekunden bis `bis` (Serverzeit), höchstens `max`, mindestens 0 */
function restSekunden(bis: number, max: number): number {
  return Math.min(max, Math.max(0, Math.ceil((bis - serverJetzt()) / 1000)));
}

/**
 * Großer Countdown 3, 2, 1 bis `bis` (Serverzeit). Rendert nur, wenn die Ziffer wechselt.
 * Jede neue Ziffer ist ein neues Element und federt per CSS herein (bei reduzierter Bewegung ohne).
 */
export function Countdown({ bis, max, titel }: { bis: number; max: number; titel?: string }) {
  const [n, setN] = useState(() => restSekunden(bis, max));
  useEffect(() => {
    let raf = 0;
    const lauf = () => {
      setN(restSekunden(bis, max));
      raf = requestAnimationFrame(lauf);
    };
    raf = requestAnimationFrame(lauf);
    return () => cancelAnimationFrame(raf);
  }, [bis, max]);
  return (
    <div className="vg-countdown" role="timer" aria-live="assertive">
      {titel && <p className="vg-countdown-titel">{titel}</p>}
      <span key={n} className="vg-countdown-zahl num">
        {n > 0 ? n : 'Los!'}
      </span>
    </div>
  );
}
