// Serverzeit auf dem Handy (Spezifikation 11.8) und kleine Helfer für beide Spiele.
//
// Versatz = serverNow − Date.now() beim Empfang. Jede Verzögerung (Netz, Übergang zwischen zwei Phasen,
// die den neuen Inhalt erst nach dem Ausblenden einhängt) macht eine Probe nur kleiner, nie größer.
// Deshalb gilt die größte Probe des laufenden Spiels. Die Heartbeats des Kanals `game` (spätestens alle 2 s)
// liefern noch während des Countdowns frische Proben.

let versatz: number | null = null;
let spiel = '';
const gesehen = new Set<number>();

/** Neue Serverzeit-Probe. `schluessel` trennt die Spiele: ein neues Spiel beginnt ohne alte Proben. */
export function uhrProbe(serverNow: number, schluessel: string): void {
  if (schluessel !== spiel) {
    spiel = schluessel;
    versatz = null;
    gesehen.clear();
  }
  if (gesehen.has(serverNow)) return;
  gesehen.add(serverNow);
  const v = serverNow - Date.now();
  if (versatz === null || v > versatz) versatz = v;
}

/** Geschätzte Serverzeit in ms */
export function serverJetzt(): number {
  return Date.now() + (versatz ?? 0);
}

/** 8400 → "8,4 s" */
export function sekunden(ms: number): string {
  // Wie formatSeconds in ../text.ts: erst auf Zehntel runden, dann formatieren
  return `${(Math.round(Math.max(0, ms) / 100) / 10).toFixed(1).replace('.', ',')} s`;
}

/** Bewegung reduziert? (nur Flug- und Wackeleffekte hängen daran, gespielt wird gleich) */
export function wenigBewegung(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Kurzes Vibrieren, wo es das gibt (Android). iOS kennt es nicht, dann passiert nichts. */
export function vibriere(muster: number | number[]): void {
  // Ohne Bedienung der Seite (z. B. nach dem Neuladen mitten im Spiel) blockt Chrome die Vibration
  // und schreibt jedes Mal eine Warnung in die Konsole: dann gar nicht erst versuchen
  const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  if (ua && !ua.hasBeenActive) return;
  try {
    navigator.vibrate?.(muster);
  } catch {
    /* manche Browser werfen ohne Nutzergeste */
  }
}

/** sessionStorage, ohne dass ein gesperrter Speicher (privater Modus) das Spiel stört */
export function lies<T>(key: string): T | null {
  try {
    const s = sessionStorage.getItem(key);
    return s ? (JSON.parse(s) as T) : null;
  } catch {
    return null;
  }
}
export function schreibe(key: string, wert: unknown): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(wert));
  } catch {
    /* egal: dann gibt es nach dem Neuladen eben keinen Merker */
  }
}
