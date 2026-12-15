// Kleine Helfer der Medienbühne: Adressen der Dateien, Sätze, Zeiten, Namen.

/** Wandelt einen Dateinamen aus dem Szenario in eine Adresse. Standard: /media/<datei> vom Server. */
let aufloesen: (datei: string) => string = (datei) => `/media/${encodeURIComponent(datei)}`;

/** Nur für die Vorschau ohne Server: Dateien über den Vite-Dev-Server holen. */
export function setMediaResolver(fn: (datei: string) => string): void {
  aufloesen = fn;
}

/** Adresse einer Mediendatei; null ohne Dateinamen */
export function mediaUrl(datei: string | undefined | null): string | null {
  return datei ? aufloesen(datei) : null;
}

/** Standbild zum Video: gleicher Dateiname mit .jpg ("r1-ceo-anfrage.mp4" → "r1-ceo-anfrage.jpg") */
export function standbildName(datei: string | undefined | null): string | null {
  if (!datei) return null;
  const punkt = datei.lastIndexOf('.');
  return `${punkt > 0 ? datei.slice(0, punkt) : datei}.jpg`;
}

/** Text in Sätze teilen (nach . ! ? … gefolgt von Leerraum) */
export function saetze(text: string): string[] {
  return text
    .split(/(?<=[.!?…])\s+/u)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Ungefähre Sprechdauer, wenn das Szenario keine nennt: etwa 14 Zeichen pro Sekunde */
export function sprechdauer(text: string, durationSec?: number): number {
  return durationSec && durationSec > 0 ? durationSec : Math.max(6, Math.round(text.length / 14));
}

/**
 * Wann jeder Satz erscheint (Sekunden ab Start): verteilt die Gesamtdauer nach der Länge der Sätze.
 * Der erste Satz steht sofort da.
 */
export function satzZeiten(teile: string[], dauer: number): number[] {
  const gesamt = teile.reduce((s, t) => s + t.length, 0) || 1;
  let bisher = 0;
  return teile.map((t) => {
    const ab = (bisher / gesamt) * dauer;
    bisher += t.length;
    return ab;
  });
}

/** Sekunden als m:ss */
export function uhr(sekunden: number): string {
  const s = Math.max(0, Math.floor(sekunden));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Anfangsbuchstaben von Vor- und Nachname ("Lena Hartmann" → "LH") */
export function initialen(name: string): string {
  const teile = name.trim().split(/\s+/).filter(Boolean);
  const erst = Array.from(teile[0] ?? '?')[0] ?? '?';
  const letzt = teile.length > 1 ? Array.from(teile[teile.length - 1]!)[0] ?? '' : '';
  return `${erst}${letzt}`.toLocaleUpperCase('de-DE');
}

/**
 * Anrufer-Anzeige zerlegen: "Eingehender Anruf: Henrik Dahl, CFO" → Name "Henrik Dahl", Rolle "CFO".
 * Ohne Vorsatz oder Komma bleibt der Text als Name stehen.
 */
export function anrufer(caller: string): { name: string; rolle: string | null } {
  const ohneVorsatz = caller.replace(/^[^:]*anruf[^:]*:\s*/iu, '').trim();
  const komma = ohneVorsatz.lastIndexOf(',');
  if (komma > 0) return { name: ohneVorsatz.slice(0, komma).trim(), rolle: ohneVorsatz.slice(komma + 1).trim() || null };
  return { name: ohneVorsatz || caller, rolle: null };
}

/** Bauchbinde zerlegen: "EILMELDUNG: Wettbewerber …" → Marke "EILMELDUNG", Text "Wettbewerber …" */
export function bannerTeile(banner: string): { marke: string | null; text: string } {
  const m = /^([A-ZÄÖÜ ]{3,24}):\s*(.+)$/u.exec(banner.trim());
  return m ? { marke: m[1]!.trim(), text: m[2]! } : { marke: null, text: banner };
}

/** Uhrzeit hh:mm in deutscher Schreibweise */
export function jetztUhrzeit(): string {
  return new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}
