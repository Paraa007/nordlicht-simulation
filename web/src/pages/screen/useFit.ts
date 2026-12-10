import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

/**
 * Verkleinert Text, bis der Inhalt in seinen Rahmen passt. Setzt am Rahmen die CSS-Variable --fit
 * (1 bis min); die Schriftgrößen in screen.css rechnen damit und haben eigene Untergrenzen.
 * Gemessen wird erneut, wenn sich `key` ändert, die Schrift fertig geladen ist oder der Rahmen
 * seine Größe ändert. So bricht langer Text um und wird kleiner, statt abgeschnitten zu werden.
 */
export function useFit<T extends HTMLElement>(key: string, min = 0.6, step = 0.05) {
  const ref = useRef<T>(null);
  const [fit, setFit] = useState(1);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let alive = true;
    const measure = () => {
      if (!alive) return;
      let s = 1;
      el.style.setProperty('--fit', '1');
      while (el.scrollHeight > el.clientHeight + 1 && s > min) {
        s = Math.max(min, Math.round((s - step) * 100) / 100);
        el.style.setProperty('--fit', String(s));
      }
      setFit(s);
    };
    measure();
    void document.fonts?.ready.then(measure);
    let w = el.clientWidth;
    let h = el.clientHeight;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === w && el.clientHeight === h) return;
      w = el.clientWidth;
      h = el.clientHeight;
      measure();
    });
    ro.observe(el);
    return () => {
      alive = false;
      ro.disconnect();
    };
  }, [key, min, step]);

  return { ref, style: { '--fit': fit } as CSSProperties };
}
