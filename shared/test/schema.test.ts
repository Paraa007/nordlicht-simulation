import { describe, expect, it } from 'vitest';
import { isGameRound, isVoteRound, parseScenario } from '../src/index.js';
import { legacyRaw } from './legacy.js';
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

/** Position einer Runde in der Datei (nicht im geladenen Ablauf). */
const at = (data: any, id: number) => data.rounds.findIndex((r: any) => r.id === id);

describe('parseScenario: content/scenario.json', () => {
  it('nimmt die Datei an, lässt R5 aus und behält die Reihenfolge', () => {
    const s = parseScenario(rawScenario());
    expect(s.meta.title).toBe('Mission Nordlicht');
    expect(s.meta.client).toBe('Nordlicht Reisen');
    expect(s.practiceRound).toBe(true);
    expect(s.showReactions).toBe(false);
    expect(s.rounds.map((r) => r.id)).toEqual([0, 1, 2, 101, 3, 102, 4, 6]);
    expect(s.rounds.map((r) => r.type)).toEqual(['vote', 'vote', 'vote', 'game', 'vote', 'game', 'vote', 'vote']);
    expect(s.final.endings).toEqual([]);
  });

  it('R5 steht vollständig in der Datei und wird mit enabled: true wieder geladen', () => {
    const raw = rawScenario();
    expect(raw.rounds[at(raw, 5)].enabled).toBe(false);
    raw.rounds[at(raw, 5)].enabled = true;
    const s = parseScenario(raw);
    expect(s.rounds.map((r) => r.id)).toEqual([0, 1, 2, 101, 3, 102, 4, 5, 6]);
    const r5 = s.rounds[7]!;
    expect(isVoteRound(r5) && r5.media?.kind).toBe('board');
  });

  it('ersetzt den Platzhalter {{startup}} an allen Stellen', () => {
    const s = parseScenario(rawScenario());
    const r6 = s.rounds.find((r) => r.id === 6)!;
    if (!isVoteRound(r6) || r6.media?.kind !== 'video') throw new Error('R6 erwartet');
    expect(r6.situation).toContain('KI-Start-up Fjordly kaufen');
    expect(r6.media.banner).toBe('EILMELDUNG: Wettbewerber bietet für KI-Start-up Fjordly');
    expect(JSON.stringify(s.rounds)).not.toContain('{{');
    const other = rawScenario();
    other.meta.placeholders.startup = 'Polarbyte';
    expect(JSON.stringify(parseScenario(other).rounds)).toContain('KI-Start-up Polarbyte');
  });

  it('Medien je Runde: Proberunde teams, R1 video, R2 teams, R3 news, R4 call, R6 video mit Bauchbinde, Bilanz video', () => {
    const s = parseScenario(rawScenario());
    const kinds = s.rounds.map((r) => (isVoteRound(r) ? (r.media?.kind ?? null) : 'spiel'));
    expect(kinds).toEqual(['teams', 'video', 'teams', 'spiel', 'news', 'spiel', 'call', 'video']);
    expect(s.final.media?.kind).toBe('video');
    expect(s.final.media && 'person' in s.final.media && s.final.media.person).toBe('Lena Hartmann');
  });

  it('Rollenhinweise in R3 und R6, Auflösungen wie im Konzept', () => {
    const s = parseScenario(rawScenario());
    const byId = (id: number) => {
      const r = s.rounds.find((x) => x.id === id)!;
      if (!isVoteRound(r)) throw new Error('Abstimmungsrunde erwartet');
      return r;
    };
    expect(byId(3).hints?.map((h) => h.label)).toEqual(['Recht', 'IT', 'Kommunikation']);
    expect(byId(6).hints?.map((h) => h.label)).toEqual(['Transaktion', 'Steuern', 'Recht']);
    expect(byId(0).resolution).toBeUndefined();
    expect(byId(2).resolution).toEqual({ stands: ['Wirtschaftsprüfung', 'Accounting & Controlling'] });
    expect(byId(4).resolution?.points).toEqual(['Zeitdruck', 'Geheimhaltung', 'ungewöhnlicher Zahlungsweg']);
    expect(byId(0).situation).toBeUndefined();
  });

  it('Spielkonfiguration mit allen Zahlen', () => {
    const s = parseScenario(rawScenario());
    const games = s.rounds.filter(isGameRound);
    expect(games.map((g) => g.game.kind)).toEqual(['tap', 'phishing']);
    const phishing = games[1]!.game;
    if (phishing.kind !== 'phishing') throw new Error('phishing erwartet');
    expect([phishing.red.length, phishing.green.length, phishing.redCount, phishing.greenCount, phishing.shieldShare]).toEqual([10, 2, 25, 5, 0.8]);
  });
});

describe('parseScenario: Fehler', () => {
  it('meldet ein fehlendes Pflichtfeld mit Ort', () => {
    const data = rawScenario();
    delete data.rounds[at(data, 2)].question;
    expectError(data, 'Runde 2 „Die Prüfung“', 'Feld question', 'Pflichtfeld fehlt');
  });

  it('lehnt doppelte Runden-IDs ab, auch mit abgeschalteter Runde', () => {
    const data = rawScenario();
    data.rounds[at(data, 6)].id = 5;
    expectError(data, 'id 5 ist doppelt vergeben');
  });

  it('lehnt doppelte Optionsschlüssel und falsche Optionszahlen ab', () => {
    const dup = rawScenario();
    dup.rounds[at(dup, 1)].options[2].key = 'A';
    expectError(dup, 'Runde 1 „Die Anfrage“', 'Optionsschlüssel A ist doppelt vergeben');
    const few = rawScenario();
    few.rounds[at(few, 4)].options = few.rounds[at(few, 4)].options.slice(0, 1);
    expectError(few, 'Runde 4 „Der Anruf“', 'zu wenige Einträge (mindestens 2)');
  });

  it('erlaubt practice nur in der ersten Runde', () => {
    const data = rawScenario();
    data.rounds[at(data, 3)].practice = true;
    expectError(data, 'nur die erste Runde darf eine Proberunde sein');
  });

  it('lehnt Effekte mit unbekannter Kennzahl ab, auch bei Spielen', () => {
    const data = rawScenario();
    data.rounds[at(data, 2)].options[1].effects = { K: 5 };
    expectError(data, 'Runde 2 „Die Prüfung“, Option B', 'unbekannte Kennzahl „K“');
    const game = rawScenario();
    game.rounds[at(game, 101)].game.effects.success = { K: 5 };
    expectError(game, 'Spielrunde 101 „Belege-Marathon“', 'unbekannte Kennzahl „K“');
  });

  it('verlangt genau 3 Rollenhinweise', () => {
    const data = rawScenario();
    data.rounds[at(data, 3)].hints.pop();
    expectError(data, 'Runde 3 „Die Schlagzeile“', 'Feld hints', 'genau 3 Hinweise nötig, einer je Gruppe');
    const many = rawScenario();
    many.rounds[at(many, 6)].hints.push({ label: 'X', text: 'Y' });
    expectError(many, 'Runde 6 „Die Übernahme“', 'genau 3 Hinweise nötig');
  });

  it('kennt nur die fünf Medienarten und prüft deren Felder', () => {
    const data = rawScenario();
    data.rounds[at(data, 1)].media.kind = 'podcast';
    expectError(data, 'Runde 1 „Die Anfrage“', 'Feld media.kind', 'unbekannte Art "podcast"', 'teams, news, call, video, board');
    const missing = rawScenario();
    delete missing.rounds[at(missing, 3)].media.headline;
    expectError(missing, 'Runde 3', 'Feld media.headline', 'Pflichtfeld fehlt');
    const path = rawScenario();
    path.rounds[at(path, 4)].media.src = '../geheim.mp3';
    expectError(path, 'Runde 4', 'Feld media.src', 'nur ein Dateiname ohne Pfad');
  });

  it('verlangt eine vollständige Spielkonfiguration', () => {
    const data = rawScenario();
    delete data.rounds[at(data, 101)].game.tapsPerPlayer;
    expectError(data, 'Spielrunde 101 „Belege-Marathon“', 'Feld game.tapsPerPlayer', 'Pflichtfeld fehlt');
    const kind = rawScenario();
    kind.rounds[at(kind, 102)].game.kind = 'memory';
    expectError(kind, 'Spielrunde 102', 'Feld game.kind', 'erlaubt: tap, phishing');
    const abstand = rawScenario();
    abstand.rounds[at(abstand, 102)].game.gapMinMs = 2000;
    expectError(abstand, 'Spielrunde 102', 'gapMinMs darf nicht größer als gapMaxMs sein');
    const flug = rawScenario();
    flug.rounds[at(flug, 102)].game.redFlightMinMs = 9000;
    expectError(flug, 'Spielrunde 102', 'redFlightMinMs darf nicht größer als redFlightMaxMs sein');
    const kurz = rawScenario();
    kurz.rounds[at(kurz, 102)].game.maxDurationSec = 5;
    expectError(kurz, 'Spielrunde 102', 'maxDurationSec ist zu kurz');
    const alt = rawScenario();
    alt.rounds[at(alt, 102)].game.redTimeoutMs = 3000;
    expectError(alt, 'Spielrunde 102', 'redTimeoutMs');
    const gross = rawScenario();
    gross.rounds[at(gross, 102)].game.cardScale = 3;
    expectError(gross, 'Feld game.cardScale', 'Wert zu groß');
    const share = rawScenario();
    share.rounds[at(share, 102)].game.shieldShare = 1.5;
    expectError(share, 'Feld game.shieldShare', 'Wert zu groß');
  });

  it('kennt nur die Rundentypen vote und game; ohne type gilt vote', () => {
    const data = rawScenario();
    data.rounds[at(data, 1)].type = 'quiz';
    expectError(data, 'Feld type', 'unbekannte Art "quiz"', 'erlaubt: vote, game');
    const explicit = rawScenario();
    explicit.rounds[at(explicit, 1)].type = 'vote';
    expect(parseScenario(explicit).rounds[1]!.type).toBe('vote');
  });

  it('prüft Platzhalter in Spieltexten und {{…}} in allen Texten', () => {
    const data = rawScenario();
    data.rounds[at(data, 101)].texts.success = 'Geschafft: [Summe] Haken!';
    expectError(data, 'Feld texts.success', 'unbekannter Platzhalter [Summe]');
    const curly = rawScenario();
    delete curly.meta.placeholders.startup;
    expectError(curly, 'Platzhalter {{startup}}', 'fehlt aber in meta.placeholders');
  });

  it('verlangt Schlagzeilen für jede Kennzahl', () => {
    const data = rawScenario();
    delete data.final.headlines.titles.P;
    expectError(data, 'Schlagzeile für Kennzahl „P“ fehlt');
  });

  it('lehnt eine leere Auflösung ab', () => {
    const data = rawScenario();
    data.rounds[at(data, 2)].resolution = { stands: [] };
    expectError(data, 'Feld resolution: braucht text, points oder stands');
  });

  it('meldet unbekannte Felder', () => {
    const data = rawScenario();
    data.rounds[at(data, 1)].options[0].delay = [];
    expectError(data, 'Runde 1 „Die Anfrage“, Option A', 'unbekanntes Feld „delay“');
  });

  it('verlangt mindestens eine gewertete Abstimmungsrunde', () => {
    const data = rawScenario();
    for (const r of data.rounds) if (!r.practice && r.type !== 'game') r.enabled = false;
    expectError(data, 'keine gewertete Abstimmungsrunde');
  });
});

describe('parseScenario: Schalter und alte Felder', () => {
  it('showReactions und practiceRound: Standardwerte und Typprüfung', () => {
    const missing = rawScenario();
    delete missing.showReactions;
    delete missing.practiceRound;
    const s = parseScenario(missing);
    expect([s.showReactions, s.practiceRound]).toEqual([false, true]);
    const wrong = rawScenario();
    wrong.showReactions = 'ja';
    expectError(wrong, 'Feld showReactions', 'erwartet true oder false');
  });

  it('Spätfolgen, Reaktionen und Enden laden weiter (Testdaten im alten Stand)', () => {
    const s = parseScenario(legacyRaw());
    const r0 = s.rounds[0]!;
    expect(isVoteRound(r0) && r0.options[0]!.reaction?.type).toBe('social_post');
    expect(s.final.endings).toHaveLength(3);
    const back = legacyRaw();
    back.rounds[3].options[0].delayed[0].round = 2;
    expectError(back, 'Runde 3 „KI-Fehler“, Option A', 'muss aber auf eine spätere Runde zeigen');
    const last = legacyRaw();
    last.final.endings[2].when = { avgMin: 0 };
    expectError(last, 'das letzte Ende ist der Rückfall und darf kein „when“ haben');
  });
});
