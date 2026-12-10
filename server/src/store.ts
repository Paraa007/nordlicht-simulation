import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Scenario } from '@nordlicht/shared';
import { Session } from './session.js';

// Speichert die Session nach data/session.json und die Vornamen nach data/teilnehmende-<Code>.json.
// Schreiben synchron und atomar (temporäre Datei, dann umbenennen); die Dateien sind klein.

const SOFT_DELAY_MS = 500;

function writeAtomic(file: string, data: unknown): void {
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(data, null, 2));
  renameSync(tmp, file);
}

export class Store {
  private timer: NodeJS.Timeout | null = null;
  readonly sessionFile: string;

  constructor(readonly dir: string) {
    mkdirSync(dir, { recursive: true });
    this.sessionFile = join(dir, 'session.json');
  }

  /** Lädt den gespeicherten Stand. Kaputte Datei wird beiseitegelegt, dann null (frische Session). */
  load(scenario: Scenario): Session | null {
    if (!existsSync(this.sessionFile)) return null;
    try {
      return Session.fromJSON(scenario, JSON.parse(readFileSync(this.sessionFile, 'utf8')));
    } catch (e) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const aside = join(this.dir, `session.kaputt-${stamp}.json`);
      try {
        renameSync(this.sessionFile, aside);
      } catch {
        // nichts zu retten
      }
      console.error(`Gespeicherte Session nicht lesbar, beiseitegelegt als ${aside}. Es startet eine frische Session.\n  Grund: ${(e as Error).message.split('\n')[0]}`);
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
      const people = session.participants();
      if (people.length > 0) writeAtomic(join(this.dir, `teilnehmende-${session.code}.json`), people);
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
