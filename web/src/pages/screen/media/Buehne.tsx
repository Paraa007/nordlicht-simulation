// Gemeinsame Bausteine der Medienbühne: Vollbild-Ebene, Laufzeit, Ton-Hinweise, Mitschrift.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { satzZeiten, saetze } from './quelle';
import { useTon } from './ton';

/**
 * Hängt den Inhalt als Ebene über die ganze Leinwand (1920 × 1080, über Kopf- und Fußzeile).
 * Ziel ist die skalierte Leinwand der Shell (.shell-screen); gefunden über ein unsichtbares Ankerelement.
 */
export function AufLeinwand({ children }: { children: ReactNode }) {
  const anker = useRef<HTMLSpanElement>(null);
  const [ziel, setZiel] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    setZiel((anker.current?.closest('.shell-screen') as HTMLElement | null) ?? null);
  }, []);
  return (
    <>
      <span ref={anker} hidden />
      {ziel && createPortal(children, ziel)}
    </>
  );
}

/** Sekunden seit dem Start, alle 200 ms neu; 0, solange nicht aktiv. Neuer `lauf` beginnt bei 0. */
export function useLaufzeit(aktiv: boolean, lauf: number | string): number {
  const [sek, setSek] = useState(0);
  useEffect(() => {
    setSek(0);
    if (!aktiv) return;
    const start = performance.now();
    const t = window.setInterval(() => setSek((performance.now() - start) / 1000), 200);
    return () => window.clearInterval(t);
  }, [aktiv, lauf]);
  return sek;
}

/** Wird nach `ms` true; neuer `lauf` beginnt von vorn. */
export function useNach(ms: number, lauf: number | string): boolean {
  const [da, setDa] = useState(false);
  useEffect(() => {
    setDa(false);
    const t = window.setTimeout(() => setDa(true), ms);
    return () => window.clearTimeout(t);
  }, [ms, lauf]);
  return da;
}

/** Deutlicher Hinweis über allem, solange ein Medium stumm laufen musste */
export function TonGesperrt() {
  const ton = useTon();
  if (ton.frei || !ton.gesperrt) return null;
  return (
    <AufLeinwand>
      <div className="md-ton-gesperrt" role="status">
        <LautsprecherIcon aus />
        <span>
          Der Ton ist noch gesperrt. <b>Einmal klicken oder Leertaste drücken.</b>
        </span>
      </div>
    </AufLeinwand>
  );
}

/** Kleiner Hinweis in der Lobby, verschwindet nach der ersten Bedienung */
export function TonFreigabeHinweis() {
  const ton = useTon();
  if (ton.frei) return null;
  return (
    <p className="md-ton-hinweis">
      <LautsprecherIcon />
      Für Ton einmal klicken oder Leertaste
    </p>
  );
}

export function LautsprecherIcon({ aus = false }: { aus?: boolean }) {
  return (
    <svg className="md-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
      {aus ? (
        <path d="M16.5 9.5l5 5m0-5l-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
      ) : (
        <path d="M16 8.5a5 5 0 010 7M18.5 6a8.5 8.5 0 010 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
      )}
    </svg>
  );
}

/**
 * Mitschrift: der gesprochene Text erscheint Satz für Satz über die Dauer verteilt, damit die
 * Moderation vorlesen kann. Der jüngste Satz ist hell, die früheren treten etwas zurück.
 * Noch nicht gesprochene Sätze stehen schon unsichtbar da: Der Platz steht von Anfang an fest,
 * nichts springt, und useFit misst nur einmal.
 */
export function Mitschrift({ text, dauer, sekunden, className }: { text: string; dauer: number; sekunden: number; className?: string }) {
  const teile = saetze(text);
  const ab = satzZeiten(teile, dauer);
  const zahl = teile.filter((_, i) => (ab[i] ?? 0) <= sekunden).length;
  return (
    <p className={`md-mitschrift${className ? ` ${className}` : ''}`}>
      {teile.map((s, i) => (
        <span
          key={i}
          className={`md-satz${i === zahl - 1 ? ' ist-neu' : ''}${i >= zahl ? ' ist-spaeter' : ''}`}
          aria-hidden={i >= zahl || undefined}
        >
          {s}{' '}
        </span>
      ))}
    </p>
  );
}

/** Kreis mit Anfangsbuchstaben einer Person */
export function Avatar({ text, className }: { text: string; className?: string }) {
  return (
    <span className={`md-avatar${className ? ` ${className}` : ''}`} aria-hidden="true">
      {text}
    </span>
  );
}
