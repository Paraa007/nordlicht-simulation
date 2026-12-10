// Namensliste der Moderation: Gruppen je Session-Code, Uhrzeit und CSV-Datei. Reine Funktionen, ohne DOM.
import type { ControlState } from '@nordlicht/shared';

export type Participant = ControlState['participants'][number];

export interface ParticipantGroup {
  code: string;
  /** Code des laufenden Durchgangs */
  current: boolean;
  /** Nach Spielernummer aufsteigend */
  entries: Participant[];
}

/** Gruppen je Code: der laufende Code zuerst, danach wie geliefert (neueste zuerst) */
export function groupParticipants(list: readonly Participant[], currentCode: string): ParticipantGroup[] {
  const byCode = new Map<string, Participant[]>();
  for (const p of list) {
    const g = byCode.get(p.code);
    if (g) g.push(p);
    else byCode.set(p.code, [p]);
  }
  const groups = [...byCode].map(([code, entries]) => ({
    code,
    current: code === currentCode,
    entries: [...entries].sort((a, b) => a.number - b.number),
  }));
  return [...groups.filter((g) => g.current), ...groups.filter((g) => !g.current)];
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Uhrzeit des Beitritts als HH:MM in Ortszeit, leer bei ungültiger Zeit */
export function joinTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "1 Person", "12 Personen" */
export function personCount(n: number): string {
  return `${n} ${n === 1 ? 'Person' : 'Personen'}`;
}

/** Zeichen, mit denen Excel und Co. eine Zelle als Formel lesen */
const FORMULA_START = /^[=+\-@\t\r]/;

/** Ein CSV-Feld: Formel-Schutz per Hochkomma, in Anführungszeichen, innere Anführungszeichen verdoppelt */
export function csvField(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** Byte Order Mark, damit Excel die Datei als UTF-8 liest */
const BOM = '﻿';
const CRLF = '\r\n';

/**
 * CSV aller Beitritte: Spalten Code, Nummer, Vorname, Beitritt (ISO-Zeit), Trennzeichen Semikolon,
 * UTF-8 mit BOM, Zeilenende CRLF. Reihenfolge wie geliefert, also neueste zuerst.
 */
export function participantsCsv(list: readonly Participant[]): string {
  const rows = [
    ['Code', 'Nummer', 'Vorname', 'Beitritt'],
    ...list.map((p) => [p.code, String(p.number), p.name, p.joinedAt]),
  ];
  return BOM + rows.map((r) => r.map(csvField).join(';')).join(CRLF) + CRLF;
}

/** nordlicht-namen-2026-12-10.csv, Datum in Ortszeit */
export function csvFileName(date: Date = new Date()): string {
  return `nordlicht-namen-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.csv`;
}
