import { useEffect, useState } from 'react';

/** Aktuelle Zeit (Date.now()), die sich alle intervalMs erneuert, solange aktiv true ist. Für Restzeit und Countdown. */
export function useJetzt(aktiv: boolean, intervalMs = 250): number {
  const [jetzt, setJetzt] = useState(() => Date.now());
  useEffect(() => {
    if (!aktiv) return;
    setJetzt(Date.now());
    const t = window.setInterval(() => setJetzt(Date.now()), intervalMs);
    return () => window.clearInterval(t);
  }, [aktiv, intervalMs]);
  return jetzt;
}
