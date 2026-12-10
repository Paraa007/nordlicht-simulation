// Kleine Anzeige-Helfer

const MINUS = '−';

/** Veränderung mit Vorzeichen: +5, −10, ±0. */
export function formatDelta(n: number): string {
  const r = Math.round(n);
  if (r > 0) return `+${r}`;
  if (r < 0) return `${MINUS}${Math.abs(r)}`;
  return '±0';
}

/** Zahl mit echtem Minuszeichen, ohne Pluszeichen. */
export function formatValue(n: number): string {
  const r = Math.round(n);
  return r < 0 ? `${MINUS}${Math.abs(r)}` : String(r);
}

/** Anfangsbuchstabe eines Namens, groß. Leerer Name ergibt "?". */
export function initial(name: string | null | undefined): string {
  const first = Array.from((name ?? '').trim())[0];
  return first ? first.toLocaleUpperCase('de-DE') : '?';
}
