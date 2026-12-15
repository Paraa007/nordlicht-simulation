// Feste Testdaten im Stand der alten Inhaltsdatei (bis 14.12.2026), damit die Mechanik für Spätfolgen,
// Enden und Proberunde weiter getestet bleibt. content/scenario.json nutzt diese Felder nicht mehr.
export function legacyRaw(): any {
  const r = (id: number, title: string, options: any[], extra: any = {}) => ({ id, title, situation: `Lage ${id}`, question: `Frage ${id}`, options, ...extra });
  return {
    meta: { title: 'Mini-Mandat Nordlicht', client: 'Nordlicht GmbH' },
    showReactions: false,
    practiceRound: false,
    kpis: [
      { key: 'U', label: 'Umsatz', start: 50 },
      { key: 'P', label: 'Publicity', start: 50 },
      { key: 'Z', label: 'Kundenzufriedenheit', start: 50 },
    ],
    rounds: [
      r(0, 'Proberunde: Kick-off', [
        { key: 'A', label: 'Kaffee & Smalltalk', effects: { Z: 5 }, reaction: { type: 'social_post', title: 'T', text: 'X' } },
        { key: 'B', label: 'Direkt ins Thema', effects: { U: 5 } },
        { key: 'C', label: 'KI-Demo zum Einstieg', effects: { P: 5 } },
      ], { practice: true }),
      r(1, 'Angebot', [
        { key: 'A', label: 'Lösung in 2 Wochen versprechen', effects: { U: 10, P: 5, Z: 5 }, delayed: [{ round: 3, effects: { Z: -10 }, text: 'Zeitdruck: Der KI-Fehler trifft härter' }] },
        { key: 'B', label: 'Ehrlicher Pilot', effects: { U: 5, Z: 10 } },
        { key: 'C', label: 'Große Transformation verkaufen', effects: { U: 15, Z: -10 } },
      ]),
      r(2, 'Daten', [
        { key: 'A', label: 'Trotzdem nutzen, geht schneller', effects: { U: 5, Z: 5 }, delayed: [{ round: 4, effects: { P: -20, Z: -15 }, text: 'Datenschutz-Panne wird publik' }] },
        { key: 'B', label: 'Erst anonymisieren (+1 Woche)', effects: { U: -5 } },
        { key: 'C', label: 'Datenprozess mit Mandant aufbauen', effects: { U: 10, Z: 10 } },
      ]),
      r(3, 'KI-Fehler', [
        { key: 'A', label: 'Leise beheben', effects: {}, delayed: [{ round: 4, effects: { P: -10 }, text: 'Vertuschter Fehler landet in der Zeitung' }] },
        { key: 'B', label: 'Mandanten sofort informieren', effects: { Z: 10 } },
        { key: 'C', label: 'Bot komplett abschalten', effects: { U: -5, Z: -10 } },
      ]),
      r(4, 'Presse', [
        { key: 'A', label: 'Interview, KPMG im Fokus', effects: { P: 10, Z: -10 } },
        { key: 'B', label: 'Mandant im Rampenlicht', effects: { P: 10, Z: 10 } },
        { key: 'C', label: 'Kein Kommentar', effects: { P: -5 } },
      ]),
      r(5, 'Abschluss', [
        { key: 'A', label: 'Sofort Upselling', effects: { U: 15, Z: -10 } },
        { key: 'B', label: 'Mitarbeitende schulen', effects: { U: 10, P: 5, Z: 15 } },
        { key: 'C', label: 'Übergabe und Ende', effects: { Z: 5 } },
      ]),
    ],
    final: {
      endings: [
        { when: { avgMin: 65, notChose: [{ round: 2, option: 'A' }] }, title: 'Nordlicht-Chatbot: Mittelständler zeigt, wie KI-Service geht', text: 'Gut.' },
        { when: { avgMax: 45 }, title: 'Kundendaten im Chatbot: Datenschutzpanne bei Nordlicht', text: 'Schlecht.' },
        { title: 'Nordlicht testet KI im Kundenservice', text: 'Mittel.' },
      ],
    },
  };
}
