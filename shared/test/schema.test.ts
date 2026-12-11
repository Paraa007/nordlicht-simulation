import { describe, expect, it } from 'vitest';
import { parseScenario } from '../src/index.js';
import { rawScenario } from './load.js';

// Erwartet, dass parseScenario mit einer Meldung scheitert, die alle Teile enthält.
function expectError(data: unknown, ...parts: string[]) {
  let message = '';
  try {
    parseScenario(data);
  } catch (e) {
    message = (e as Error).message;
  }
  expect(message, 'parseScenario hätte scheitern müssen').not.toBe('');
  for (const part of parts) expect(message).toContain(part);
}

describe('parseScenario', () => {
  it('nimmt content/scenario.json an', () => {
    const s = parseScenario(rawScenario());
    expect(s.rounds).toHaveLength(6);
    expect(s.rounds[0]!.practice).toBe(true);
    expect(s.rounds.slice(1).every((r) => r.options.length === 3)).toBe(true);
    expect(s.final.endings).toHaveLength(3);
  });

  it('meldet ein fehlendes Pflichtfeld mit Ort', () => {
    const data = rawScenario();
    delete data.rounds[2].question;
    expectError(data, 'Runde 2 „Daten“', 'Feld question', 'Pflichtfeld fehlt');
  });

  it('lehnt doppelte Runden-IDs ab', () => {
    const data = rawScenario();
    data.rounds[3].id = 2;
    expectError(data, 'id 2 ist doppelt vergeben');
  });

  it('lehnt doppelte Optionsschlüssel ab', () => {
    const data = rawScenario();
    data.rounds[1].options[2].key = 'A';
    expectError(data, 'Runde 1 „Angebot“', 'Optionsschlüssel A ist doppelt vergeben');
  });

  it('lehnt weniger als zwei und mehr als vier Optionen ab', () => {
    const few = rawScenario();
    few.rounds[4].options = few.rounds[4].options.slice(0, 1);
    expectError(few, 'Runde 4 „Presse“', 'zu wenige Einträge (mindestens 2)');

    const many = rawScenario();
    const opts = many.rounds[4].options;
    many.rounds[4].options = [...opts, { ...opts[0], key: 'D' }, { ...opts[0], key: 'D' }];
    expectError(many, 'Runde 4 „Presse“', 'zu viele Einträge (höchstens 4)');
  });

  it('lehnt ungültige Optionsschlüssel ab', () => {
    const data = rawScenario();
    data.rounds[2].options[1].key = 'E';
    expectError(data, 'Runde 2 „Daten“', 'Feld key', 'ungültiger Wert "E"');
  });

  it('erlaubt practice nur in der ersten Runde', () => {
    const data = rawScenario();
    data.rounds[3].practice = true;
    expectError(data, 'nur die erste Runde darf eine Proberunde sein');
  });

  it('lehnt Effekte mit unbekannter Kennzahl ab', () => {
    const data = rawScenario();
    data.rounds[2].options[1].effects = { X: 5 };
    expectError(data, 'Runde 2 „Daten“, Option B', 'unbekannte Kennzahl „X“');
  });

  it('lehnt verzögerte Effekte ab, die nicht auf eine spätere Runde zeigen', () => {
    const back = rawScenario();
    back.rounds[3].options[0].delayed[0].round = 2;
    expectError(back, 'Runde 3 „KI-Fehler“, Option A', 'muss aber auf eine spätere Runde zeigen');

    const missing = rawScenario();
    missing.rounds[1].options[0].delayed[0].round = 9;
    expectError(missing, 'Runde 1 „Angebot“, Option A', 'Runde 9, die es nicht gibt');
  });

  it('verlangt ein letztes Ende ohne when', () => {
    const data = rawScenario();
    data.final.endings[2].when = { avgMin: 0 };
    expectError(data, 'das letzte Ende ist der Rückfall und darf kein „when“ haben');
  });

  it('meldet unbekannte Felder', () => {
    const data = rawScenario();
    data.rounds[1].options[0].delay = [];
    expectError(data, 'Runde 1 „Angebot“, Option A', 'unbekanntes Feld „delay“');
  });

  it('Schalter showReactions: in der Datei false, fehlt er, gilt false, sonst nur true oder false', () => {
    expect(parseScenario(rawScenario()).showReactions).toBe(false);
    const missing = rawScenario();
    delete missing.showReactions;
    expect(parseScenario(missing).showReactions).toBe(false);
    const on = rawScenario();
    on.showReactions = true;
    expect(parseScenario(on).showReactions).toBe(true);
    // Die Reaktions-Texte bleiben erhalten, auch wenn der Schalter aus ist
    expect(parseScenario(rawScenario()).rounds[0]!.options[0]!.reaction?.type).toBe('social_post');
    const wrong = rawScenario();
    wrong.showReactions = 'ja';
    expectError(wrong, 'Feld showReactions', 'erwartet true oder false');
  });

  it('Schalter practiceRound: in der Datei false, fehlt er, gilt true, die Proberunde bleibt als Inhalt', () => {
    const s = parseScenario(rawScenario());
    expect(s.practiceRound).toBe(false);
    expect(s.rounds[0]!.practice).toBe(true);
    const missing = rawScenario();
    delete missing.practiceRound;
    expect(parseScenario(missing).practiceRound).toBe(true);
    const wrong = rawScenario();
    wrong.practiceRound = 'nein';
    expectError(wrong, 'Feld practiceRound', 'erwartet true oder false');
  });
});
