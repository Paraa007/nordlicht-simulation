import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Scenario } from '@nordlicht/shared';
import { ParticipantArchive } from './archive.js';
import { Session } from './session.js';

// Speichert die Session nach data/session.json und das Namensarchiv aller Durchgänge nach
// data/teilnehmende.json. Schreiben synchron und atomar (temporäre Datei, dann umbenennen).
// Ältere Dateien teilnehmende-<Code>.json werden weder gelesen noch geschrieben.

const SOFT_DELAY_MS = 500;

function writeAtomic(file: string, data: unknown): void {
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(data, null, 2));
  renameSync(tmp, file);
}

export class Store {
  private timer: NodeJS.Timeout | null = null;
  private archiveSaved = -1; // Version des Archivs beim letzten Schreiben
  readonly sessionFile: string;
  readonly archiveFile: string;

  constructor(readonly dir: string) {
    mkdirSync(dir, { recursive: true });
    this.sessionFile = join(dir, 'session.json');
    this.archiveFile = join(dir, 'teilnehmende.json');
  }

  private setAside(file: string, base: string, what: string, e: unknown): void {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const aside = join(this.dir, `${base}.kaputt-${stamp}.json`);
    try {
      renameSync(file, aside);
    } catch {
      // nichts zu retten
    }
    console.error(`${what} nicht lesbar, beiseitegelegt als ${aside}.\n  Grund: ${(e as Error).message.split('\n')[0]}`);
  }

  /** Lädt das Namensarchiv. Kaputte Datei wird beiseitegelegt, dann ein leeres Archiv. */
  loadArchive(): ParticipantArchive {
    if (!existsSync(this.archiveFile)) return new ParticipantArchive();
    try {
      const a = ParticipantArchive.fromJSON(JSON.parse(readFileSync(this.archiveFile, 'utf8')));
      this.archiveSaved = a.version;
      return a;
    } catch (e) {
      this.setAside(this.archiveFile, 'teilnehmende', 'Namensarchiv', e);
      return new ParticipantArchive();
    }
  }

  /** Lädt den gespeicherten Stand. Kaputte Datei wird beiseitegelegt, dann null (frische Session). */
  load(scenario: Scenario, archive?: ParticipantArchive): Session | null {
    if (!existsSync(this.sessionFile)) return null;
    try {
      return Session.fromJSON(scenario, JSON.parse(readFileSync(this.sessionFile, 'utf8')), archive);
    } catch (e) {
      this.setAside(this.sessionFile, 'session', 'Gespeicherte Session', e);
      console.error('Es startet eine frische Session.');
      return null;
    }
  }

  /** Sofort schreiben (Phasenwechsel). */
  saveNow(session: Session): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    try {
      writeAtomic(this.sessionFile, session.toJSON());
      const archive = session.archive;
      if (archive.version !== this.archiveSaved) {
        writeAtomic(this.archiveFile, archive.toJSON());
        this.archiveSaved = archive.version;
      }
    } catch (e) {
      console.error(`Speichern fehlgeschlagen: ${(e as Error).message}`);
    }
  }

  /** Gebündelt schreiben (Stimmen, Beitritte): spätestens nach 500 ms. */
  saveSoon(session: Session): void {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.saveNow(session);
    }, SOFT_DELAY_MS);
  }

  /** Ausstehendes Schreiben sofort erledigen. */
  flush(session: Session): void {
    if (this.timer) this.saveNow(session);
  }
}
