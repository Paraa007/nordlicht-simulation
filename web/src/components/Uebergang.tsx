import { useCallback, useLayoutEffect, useRef, useState, type AnimationEvent, type ReactNode } from 'react';

/** Rückfall, falls animationend nie kommt (Animation abgeschaltet, Tab im Hintergrund): etwas länger als --ux-aus */
const AUS_MS = 300;
/** So lange nach dem Einhängen gilt ein Inhalt noch als „kommt gerade“: Ein neuer Wechsel ersetzt ihn dann sofort */
const EIN_MS = 360;

/**
 * Hält bei einem neuen Schlüssel den bisherigen Wert fest, bis der alte Inhalt ausgeblendet ist.
 * Solange `raus` gilt, trägt das Element die Klasse ist-raus (CSS blendet aus); danach wechselt
 * `schluessel`, das Element wird neu eingehängt und blendet per CSS ein.
 * Bei mehreren Wechseln während des Ausblendens gewinnt immer der neueste Schlüssel. Ist die
 * Animation abgeschaltet (animation: none) oder kommt der alte Inhalt selbst gerade erst herein,
 * wird sofort gewechselt. Gleicher Schlüssel: der Wert läuft ohne Verzögerung durch.
 */
export function useUebergang<T>(wert: T, schluessel: string, ausMs = AUS_MS) {
  const [aktuell, setAktuell] = useState(schluessel);
  const raus = aktuell !== schluessel;
  const gezeigt = useRef(wert);
  const ziel = useRef(schluessel);
  const seit = useRef(0);
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    ziel.current = schluessel;
    if (!raus) gezeigt.current = wert;
  });
  useLayoutEffect(() => {
    seit.current = performance.now();
  }, [aktuell]);

  const fertig = useCallback(() => setAktuell(ziel.current), []);

  useLayoutEffect(() => {
    if (!raus) return;
    const el = ref.current;
    const ohneBewegung = !el || getComputedStyle(el).animationName === 'none';
    if (ohneBewegung || performance.now() - seit.current < EIN_MS) {
      fertig();
      return;
    }
    const t = window.setTimeout(fertig, ausMs);
    return () => window.clearTimeout(t);
  }, [raus, ausMs, fertig]);

  const onAnimationEnd = (e: AnimationEvent<HTMLElement>) => {
    if (raus && e.target === e.currentTarget) fertig();
  };

  return { wert: raus ? gezeigt.current : wert, schluessel: aktuell, raus, ref, onAnimationEnd };
}

export interface UebergangProps<T> {
  /** Was gezeigt wird; während des Ausblendens bleibt der vorige Wert stehen */
  wert: T;
  /** Neuer Schlüssel = neuer Inhalt mit Aus- und Einblenden, z. B. Phase und Runde */
  schluessel: string;
  /** Klasse des Rahmens; ist-raus kommt beim Ausblenden dazu */
  className: string;
  children: (wert: T) => ReactNode;
}

/** Rahmen, der bei neuem Schlüssel erst den alten Inhalt aus- und dann den neuen einblendet */
export function Uebergang<T>({ wert, schluessel, className, children }: UebergangProps<T>) {
  const u = useUebergang(wert, schluessel);
  return (
    <div
      key={u.schluessel}
      ref={u.ref}
      className={`${className}${u.raus ? ' ist-raus' : ''}`}
      onAnimationEnd={u.onAnimationEnd}
      aria-hidden={u.raus || undefined}
    >
      {children(u.wert)}
    </div>
  );
}
