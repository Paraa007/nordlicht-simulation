import { z } from 'zod';
import type { ControlState } from '@nordlicht/shared';

// Namensarchiv über alle Durchgänge (data/teilnehmende.json). Ein Eintrag pro Gerät und Session-Code.
// Die Geräte-Kennung bleibt auf dem Server und geht nicht an die Oberfläche.

export const ARCHIVE_MAX = 2000;

export type ParticipantEntry = ControlState['participants'][number];

interface Entry extends ParticipantEntry {
  device: string;
}

const fileSchema = z.object({
  v: z.literal(1),
  entries: z.array(
    z.object({
      code: z.string().min(1).max(10),
      device: z.string().min(1).max(100),
      number: z.number().int().min(1),
      name: z.string(),
      joinedAt: z.string(),
    }),
  ),
});
export type ArchiveData = z.infer<typeof fileSchema>;

export class ParticipantArchive {
  private entries: Entry[] = []; // älteste zuerst
  /** Steigt bei jeder Änderung; der Store schreibt die Datei nur, wenn sie sich geändert hat. */
  version = 0;

  /** Beitritt oder Namensänderung eintragen. */
  record(code: string, device: string, number: number, name: string, joinedAt: string): void {
    const found = this.entries.find((e) => e.code === code && e.device === device);
    if (found) {
      if (found.name === name && found.number === number) return;
      found.name = name;
      found.number = number;
    } else {
      this.entries.push({ code, device, number, name, joinedAt });
      if (this.entries.length > ARCHIVE_MAX) this.entries.splice(0, this.entries.length - ARCHIVE_MAX);
    }
    this.version++;
  }

  /** Nur die Einträge des genannten Codes behalten. */
  keepOnly(code: string): void {
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => e.code === code);
    if (this.entries.length !== before) this.version++;
  }

  /** Alle bisher verwendeten Session-Codes */
  codes(): Set<string> {
    return new Set(this.entries.map((e) => e.code));
  }

  /** Für ControlState: neueste zuerst, ohne Geräte-Kennung */
  list(): ParticipantEntry[] {
    const out: ParticipantEntry[] = [];
    for (let i = this.entries.length - 1; i >= 0; i--) {
      const e = this.entries[i]!;
      out.push({ code: e.code, number: e.number, name: e.name, joinedAt: e.joinedAt });
    }
    return out;
  }

  get size(): number {
    return this.entries.length;
  }

  toJSON(): ArchiveData {
    return { v: 1, entries: this.entries.map((e) => ({ ...e })) };
  }

  /** Wirft einen Fehler, wenn die Daten nicht passen. */
  static fromJSON(data: unknown): ParticipantArchive {
    const d = fileSchema.parse(data);
    const a = new ParticipantArchive();
    a.entries = d.entries.slice(-ARCHIVE_MAX).map((e) => ({ ...e }));
    return a;
  }
}
