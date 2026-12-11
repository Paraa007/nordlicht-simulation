// Namensliste eines Durchgangs als CSV, im selben Format wie der Download der Moderation
// (web/src/pages/control/namen.ts): Spalten Code, Nummer, Vorname, Beitritt (ISO-Zeit), Semikolon,
// UTF-8 mit BOM, CRLF, alle Felder in Anführungszeichen, Formel-Schutz mit Hochkomma.

export interface NameRow {
  code: string;
  number: number;
  name: string;
  joinedAt: string;
}

/** Zeichen, mit denen Excel und Co. eine Zelle als Formel lesen */
const FORMULA_START = /^[=+\-@\t\r]/;
const BOM = '﻿';
const CRLF = '\r\n';

/** Ein CSV-Feld: Formel-Schutz per Hochkomma, in Anführungszeichen, innere Anführungszeichen verdoppelt */
export function csvField(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** CSV der übergebenen Zeilen in der gegebenen Reihenfolge, mit Kopfzeile. */
export function namesCsv(rows: readonly NameRow[]): string {
  const lines = [
    ['Code', 'Nummer', 'Vorname', 'Beitritt'],
    ...rows.map((p) => [p.code, String(p.number), p.name, p.joinedAt]),
  ];
  return BOM + lines.map((r) => r.map(csvField).join(';')).join(CRLF) + CRLF;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** nordlicht-namen-<Code>-<JJJJ-MM-TT>_<HHMMSS>.csv, Zeit in Ortszeit. Enthält keine Eingaben von Teilnehmenden. */
export function namesFileName(code: string, date: Date): string {
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `nordlicht-namen-${code}-${day}_${time}.csv`;
}
