# Nordlicht-Simulation: Bauvorgabe für Version 1

Stand 10.12.2026. Grundlage sind das Briefing (`../../BRIEFING_Nordlicht-Simulation.md`) und die Besprechung mit Yannik vom 10.12.2026. Wo beide sich widersprechen, gilt die Besprechung.

## 1. Worum es geht

Live-Abstimmungsspiel für das KPMG-Recruiting-Event am 29.01.2027. Bis zu 50 Studierende pro Durchgang spielen gemeinsam ein KPMG-Team für den erfundenen Mandanten Nordlicht GmbH. Der Workshop läuft zwei- bis dreimal am Tag mit demselben Inhalt, jeder Durchgang ist eine eigene Session.

Drei Ansichten: `/vote` (Handy), `/screen` (Beamer oder Fernseher, 16:9), `/control` (Moderation). Dazu `/dev` als Testseite.

## 2. Entscheidungen aus der Besprechung

- Drei Kennzahlen, Start bei 50: Umsatz, Publicity, Kundenzufriedenheit. Es wird kein Höchstwert kommuniziert. Gezeigt werden Wert und Veränderung zum Start. Intern auf 0 bis 100 begrenzt.
- Fünf Runden, dazu eine Proberunde, die sich mit `practiceRound` abschalten lässt (Abschnitt 4). Pro Runde zwei bis vier Optionen.
- Jede Stimme zählt anteilig (Vorgabe des Auftraggebers vom 10.12.2026, ersetzt die frühere Mehrheitsregel). Es gibt keinen Gewinner, keinen Gleichstand und kein Festlegen von Hand. Kein Timer, die Moderation schließt von Hand.
- Die Moderation kann eine Runde überspringen, einen Schritt zurückgehen und alles zurücksetzen.
- Keine Moderationsnotizen, kein Probe/Live-Modus. Einziger Export ist die Namensliste als CSV in der Moderation (Wunsch vom 10.12.2026, nach der Besprechung).
- Auf dem Beamer wenige, große Elemente, lesbar aus 15 Metern. Während einer Runde stehen Frage und Optionen im Mittelpunkt, ab der Abstimmung mit Live-Balken in Prozent. Nach dem Schließen zeigt der Beamer das Ergebnis neben dem Diagramm mit dem Verlauf der drei Kennzahlen (Rückmeldung des Auftraggebers vom 10.12.2026). Kein Laufband, keine Kachelreihe.
- Auf dem Handy nur die Abstimmung. Frage und Optionen stehen dort als Rückfalllösung mit. Keine Einleitung, kein Avatar.
- Beitritt über QR-Code. Session-Code und Passwort stecken im QR-Code. Die Person tippt nur ihren Vornamen ein und sieht danach oben rechts einen Kreis mit ihrem Anfangsbuchstaben. Die Vornamen werden pro Session als Liste gespeichert.
- Jede Session hat einen neuen Code, damit niemand aus dem vorigen Durchgang weiterspielt.
- Schutz: ein einfaches App-Passwort, dazu eine PIN für `/control`.
- Medien-Reaktionen (Anruf, Reel, Newsbreak) sind nicht Teil von Version 1. Vorgesehen ist nur ein einfacher Text-Baustein "Reaktion" pro Option, der später ausgebaut wird. Im Ablauf ist er vorerst ausgeschaltet (`showReactions: false`, Abschnitt 4).
- Nach jeder Runde gibt es keine eigene Auflösung (Wunsch vom 10.12.2026). Die Moderation schließt die Abstimmung, danach sieht die Gruppe sofort den Verlauf. Die Auflösung gibt es erst am Ende in der Bilanz.
- Alle Inhalte stehen in einer Datei `content/scenario.json`.
- Aussehen: KPMG-Logo oben, unten "Powered by AI Center of Excellence". Grundlage ist das Designsystem der Event-Spiele (`web/public/design/`), dunkle Bühne von KPMG-Blau nach Navy.
- Schlank halten.

## 3. Aufbau

```
nordlicht/
  content/scenario.json     alle Inhalte
  shared/                   Typen, Schema, Spiellogik (ohne Ein- und Ausgabe), Tests
  server/                   Fastify + Socket.IO, hält die Session
  web/                      React + Vite, alle Ansichten
  docs/
```

TypeScript überall, npm-Workspaces, Paketnamen `@nordlicht/shared`, `@nordlicht/server`, `@nordlicht/web`. `shared` wird als Quelltext eingebunden (`"main": "src/index.ts"`), ohne eigenen Build-Schritt. Tests mit vitest. Der Server läuft auf Port 3200 und liefert im Betrieb `web/dist` aus. Im Entwicklungsmodus läuft Vite auf Port 5273 und leitet `/api` und `/socket.io` an den Server weiter.

## 4. Inhaltsdatei

```json
{
  "meta": { "title": "Mini-Mandat Nordlicht", "client": "Nordlicht GmbH" },
  "showReactions": false,
  "practiceRound": false,
  "kpis": [
    { "key": "U", "label": "Umsatz", "start": 50 },
    { "key": "P", "label": "Publicity", "start": 50 },
    { "key": "Z", "label": "Kundenzufriedenheit", "start": 50 }
  ],
  "rounds": [
    {
      "id": 0, "practice": true, "title": "Proberunde: Kick-off",
      "situation": "Der Mandant lädt zum Kick-off ein.",
      "question": "Wie startet ihr?",
      "options": [
        { "key": "A", "label": "Kaffee & Smalltalk", "effects": { "Z": 5 },
          "reaction": { "type": "social_post", "source": "…", "title": "…", "text": "…" } }
      ]
    },
    {
      "id": 1, "title": "Angebot", "situation": "…", "question": "Wie positionieren wir uns?",
      "options": [
        { "key": "A", "label": "Lösung in 2 Wochen versprechen",
          "effects": { "U": 10, "P": 5, "Z": 5 },
          "delayed": [ { "round": 3, "effects": { "Z": -10 }, "text": "Zeitdruck: Der KI-Fehler trifft härter" } ] }
      ]
    }
  ],
  "final": {
    "endings": [
      { "when": { "avgMin": 65, "notChose": [ { "round": 2, "option": "A" } ] }, "title": "…", "text": "…" },
      { "when": { "avgMax": 45 }, "title": "…", "text": "…" },
      { "title": "…", "text": "…" }
    ]
  }
}
```

Regeln:
- `rounds[].id` ist eindeutig. `practice: true` darf nur die erste Runde tragen.
- `options[].key` ist `A`, `B`, `C` oder `D`, pro Runde zwei bis vier, eindeutig.
- `effects` nennt nur Schlüssel aus `kpis`. Fehlende Schlüssel zählen als 0.
- `delayed[].round` verweist auf eine spätere Runde.
- `reaction` ist optional. `type` ist `social_post`, `call`, `reel`, `newsbreak` oder `headline`. In Version 1 werden alle als einfacher Text-Baustein gezeigt.
- `showReactions` ist optional, Standard `false`. Nur bei `true` gibt es nach dem Verlauf jeder Runde den Schritt `reaction`. Bei `false` bleiben die Texte unter `reaction` in der Datei, werden aber nicht gezeigt. `content/scenario.json` setzt den Schalter ausdrücklich auf `false`.
- `practiceRound` ist optional, Standard `true`. Bei `false` fällt die Runde mit `practice: true` vollständig weg: Nach der Lobby kommt direkt Runde 1, `history` hat keinen Punkt "Probe", `PublicState.hasPractice` ist `false`. Die Proberunde bleibt als Inhalt in der Datei, damit man sie mit einem Wort wieder einschalten kann. `content/scenario.json` setzt den Schalter zurzeit auf `false`.
- `final.endings`: Das erste passende Ende gilt, das letzte hat kein `when`. `avgMin` und `avgMax` beziehen sich auf den Durchschnitt der Endwerte (`avg >= avgMin`, `avg < avgMax`). Weil es keine gewählte Option gibt, prüfen `chose` und `notChose` den Stimmenanteil einer Option in einer Runde: `chose` ist erfüllt, wenn die Option mindestens die Hälfte der Stimmen hatte. `notChose` ist erfüllt, wenn sie weniger als die Hälfte hatte, auch bei übersprungener Runde oder ohne Stimmen. Die Schlüsselnamen bleiben.

Die Platzhalter-Inhalte kommen aus dem Briefing, Abschnitte 3 und 5.

## 5. Spiellogik

- Es gibt keinen Gewinner. Jede Stimme zählt anteilig. Wirkung einer Runde je Kennzahl = Summe über alle Optionen aus (Stimmenanteil der Option) mal (Punkte der Option für diese Kennzahl). Beispiel: A gibt Umsatz +10, C gibt Umsatz −4; 6 von 12 Stimmen für A und 6 für C ergeben Umsatz +3. Stimmen alle für A, sind es +10.
- Spätfolgen (`delayed`) wirken in ihrer Zielrunde mit dem Stimmenanteil, den die auslösende Option in ihrer eigenen Runde hatte. Spätfolgen von Optionen ohne Stimme gibt es nicht.
- Rundung: Die Wirkung der Runde und alle Spätfolgen dieser Runde werden als Kommazahlen addiert und dann einmal je Kennzahl kaufmännisch auf eine ganze Zahl gerundet (0,5 weg von null, also 2,5 → 3 und −2,5 → −3). Das Ergebnis kommt auf den Stand, danach wird auf 0 bis 100 begrenzt. Die Stände bleiben ganze Zahlen. `RevealView.effects` ist diese gerundete Gesamtänderung ohne Begrenzung, `before` und `after` sind die Stände. `DelayedHit.effects` ist für die Anzeige einzeln gerundet, `DelayedHit.percent` der Anteil der auslösenden Option.
- Ohne eine einzige Stimme ist die eigene Wirkung der Runde 0. Spätfolgen früherer Runden wirken trotzdem. Das Spiel bleibt nicht stehen, die Runde bekommt im Verlauf ihren Punkt.
- Anteile für die Anzeige (`ShareView.percent`): ganze Prozent mit Summe 100 nach dem größten Rest, bei gleichem Rest bekommt die Option mit mehr Stimmen den Punkt, dann die frühere. Ohne Stimmen überall 0.
- Die Proberunde wird berechnet und gezeigt, zählt aber nicht: Runde 1 startet wieder bei den Startwerten. Verzögerte Effekte aus der Proberunde gibt es nicht. Mit `practiceRound: false` gibt es sie im Ablauf gar nicht.
- Eine übersprungene Runde ändert nichts. Verzögerte Effekte, die auf sie zeigen, verfallen.
- Am Ende: Durchschnitt der drei Endwerte, passendes Ende und je gewerteter Runde die Verteilung der Stimmen (`FinalView.rounds`, übersprungene Runden mit `skipped: true` und ohne Anteile). Es gibt keinen Vergleich mit einem besten Weg.
- Reaktionen (nur mit `showReactions: true`): gezeigt wird der Text-Baustein der Option mit den meisten Stimmen, bei gleich vielen der früheren Option. Ohne Stimme gibt es keine Reaktion, die Phase entfällt.

## 6. Ablauf (Phasen)

`lobby` → pro Runde `intro` → `voting` → `revealed` → nächste Runde → `final`.

Die Moderation klickt pro Runde dreimal: "Frage zeigen", "Abstimmung schließen", "Nächste Runde" (nach Runde 5 "Bilanz zeigen"). `intro` zeigt nur das Szenario, "Frage zeigen" führt nach `voting`, zeigt die Frage mit den Antworten und öffnet damit zugleich die Abstimmung. Das Schließen führt immer sofort in den Verlauf (`revealed`), auch ohne Stimme. Eine Phase `closed` gibt es nicht mehr. Mit `showReactions: true` folgt auf `revealed` noch `reaction` ("Reaktion zeigen"). In der Oberfläche heißt die Rundenansicht mit Diagramm "Verlauf"; das Wort "Auflösung" kommt je Runde nicht vor.

| Phase | Beamer | Handy | Weiter mit |
|---|---|---|---|
| `lobby` | QR-Code groß, darunter groß der Session-Code mit "Oder <Adresse>/vote öffnen und Code eingeben" (Adresse ohne Passwort), ob schon jemand dabei ist (ohne Zahl) | ohne QR-Code zuerst den Session-Code eingeben, dann Vorname eingeben, dann warten | Next |
| `intro` | Kopfzeile (Rundenangabe "Proberunde" mit "zählt nicht" bzw. "Runde 2 von 5"), darunter nur das Szenario: Bereichsmarke "Situation", Titel der Runde und groß der Situationstext. Keine Frage, keine Optionen | Rundenangabe, Titel und Situationstext, darunter "Gleich kommt die Frage." | Next ("Frage zeigen", öffnet zugleich die Abstimmung) |
| `voting` | Kopfzeile wie `intro`, darunter die Bereichsmarke "Frage" mit dem Rundentitel, groß die Frage und die Optionen als gleich hohe Karten: Buchstabe in einer Kachel, Text, ein Balken, der live mit den Stimmen wächst, und rechtsbündig der Anteil in ganzen Prozent (ohne Stimme 0 %). Das Szenario steht nicht mehr da. Keine Personenzahlen | Frage und Optionen, wählen, absenden, bis zum Schließen änderbar | Next schließt |
| `revealed` (Verlauf) | Kopfzeile wie `intro`. Links in einem Drittel das Ergebnis: Frage, alle Optionen mit ihrem Stimmenanteil in Prozent, keine Option ist hervorgehoben. Ohne Stimmen überall 0 % und der Hinweis "Keine Stimmen, die Werte bleiben." Rechts groß das Verlaufsdiagramm mit dem Punkt der Runde (die Linie wächst aus dem alten Punkt heraus), die aktuellen Werte stehen am Linienende. Die Wirkung steht nicht in Worten da, keine Veränderungen, keine Spätfolgen. In der Proberunde bleibt das Diagramm im Startzustand, darüber steht "Proberunde, zählt nicht" | eigene Stimme ("Deine Stimme" mit Buchstabe und Titel oder "Du hast nicht abgestimmt."), "Schau auf die Leinwand, dort siehst du den Verlauf." | Next ("Nächste Runde", nach der letzten Runde "Bilanz zeigen"; mit `showReactions: true` "Reaktion zeigen") |
| `reaction` | nur mit `showReactions: true`: wie `revealed`, der Text-Baustein erscheint auf dem Beamer nicht. Fehlt er, wird die Phase übersprungen. | wie `revealed` | Next |
| `final` | Ende (Titel und Text), Verlauf, Endstand mit Veränderung seit Start, "Eure Abstimmungen": pro gewerteter Runde die Nummer und je Option Buchstabe und Stimmenanteil in Prozent, übersprungene Runden als "übersprungen", ohne Proberunde | "Danke fürs Mitspielen", Ende, Veränderung seit Start | Reset |

Aktionen der Moderation: `next`, `back` (eine Phase zurück, ohne Stimmen zu löschen), `skipRound` (springt zum `intro` der nächsten Runde, nach der letzten zu `final`), `reset` und `clearParticipants`. Die frühere Aktion `override` gibt es nicht mehr, der Server lehnt sie als unbekannte Aktion ab.

`back` aus `revealed` öffnet die Abstimmung wieder (`voting`). Die Stimmen bleiben, die Wirkung der Runde verschwindet aus Kennzahlen und Verlauf. `back` aus dem `intro` der ersten Runde im Ablauf führt in die Lobby. `back` aus `reaction` führt nach `revealed`, aus dem `intro` einer Runde bzw. aus `final` in die vorige Runde in der Phase, in der sie verlassen wurde.

`reset` führt immer zurück in die Lobby, alle Stimmen und Ergebnisse sind danach weg. Mit `newCode: true` gibt es einen neuen Session-Code, alle Geräte sind draußen und müssen den neuen QR-Code scannen. Mit `newCode: false` bleibt der Code, und alle beigetretenen Geräte bleiben mit Name und Spielernummer angemeldet. Beide Varianten lesen `content/scenario.json` neu ein.

`clearParticipants` leert das Namensarchiv (Abschnitt 9) bis auf die Beigetretenen des laufenden Durchgangs. Damit räumt die Moderation vor dem ersten Workshop Testeinträge weg.

Die Moderations-Seite `/control` zeigt links Stand, Weiter und Zurück, die Stimmen und ab Spielstart dasselbe Verlaufsdiagramm wie der Beamer (gleiche Daten aus `history` und `kpis`). Unter der Rundenangabe steht im `intro` der Situationstext der Runde, ab `voting` die Frage. Den Text im Weiter-Knopf liefert der Server (`nextLabel`, im `intro` "Frage zeigen"); darunter steht im `intro` klein "öffnet zugleich die Abstimmung", auf dem Laptop wie auf dem Handy. Der Rundenfortschritt zeigt Lobby, "Probe" (nur wenn es eine Proberunde gibt, `hasPractice`), die Runden 1 bis n und Bilanz. Die Stimmen stehen mit Zahl je Option und "x von y haben abgestimmt" da, im Verlauf zusätzlich mit dem Anteil in Prozent aus `reveal.shares`; ohne Stimmen steht dort "Keine Stimmen, die Kennzahlen bleiben." Keine Option ist hervorgehoben. Weiter ist nur gesperrt, wenn `canNext` false ist oder die Verbindung fehlt. Rechts stehen Eingreifen (nur "Runde überspringen", mit Rückfrage), Spätfolgen und Session. In der Bilanz steht unter dem Ende "Eure Abstimmungen" mit der Verteilung je Runde wie auf dem Beamer:

- Immer sichtbar sind der Code und als große Zahl, wie viele im laufenden Durchgang beigetreten sind. Ist `lastExport` gesetzt, steht darüber die ruhige Zeile "Namensliste gespeichert: <Datei> (<n> Namen)".
- "Namen anzeigen" klappt die Namensliste aller Durchgänge auf (anfangs zugeklappt). Sie zeigt Code, Spielernummer, Vorname und Uhrzeit des Beitritts, gruppiert nach Code mit einer Zwischenzeile wie "K7Q2X · 23 Personen · läuft gerade". Der laufende Code steht oben, die Liste aktualisiert sich live und scrollt innen.
- "Namen als CSV herunterladen" erzeugt die Datei im Browser aus `participants`: Spalten Code, Nummer, Vorname, Beitritt (ISO-Zeit), Semikolon, UTF-8 mit BOM, CRLF, alle Felder in Anführungszeichen. Beginnt ein Feld mit `=`, `+`, `-`, `@`, Tab oder Wagenrücklauf, steht ein Hochkomma davor. Dateiname `nordlicht-namen-<JJJJ-MM-TT>.csv`. Ohne Namen ist der Knopf gesperrt.
- "Namensliste leeren" schickt nach einer Rückfrage auf der Seite `clearParticipants`.
- "Neuer Durchgang (Reset)" öffnet eine Ebene über der Seite: "Spiel zurücksetzen" mit dem Satz "Die Namensliste wird vorher auf dem Server gespeichert.", dann "Auch den QR-Code ändern?" mit "Ja, neuer QR-Code" (`newCode: true`), "Nein, QR-Code behalten" (`newCode: false`) und "Abbrechen". Der Fokus steht auf Abbrechen, Escape schließt.

Pfeil rechts und Leertaste lösen Weiter aus, Pfeil links Zurück, außer solange eine Rückfrage offen ist oder ein Eingabefeld den Fokus hat. Der Hinweis "Pfeil rechts oder Leertaste" im Knopf erscheint nur auf Geräten mit Maus und Tastatur.

Die Moderation hat das Handy in der Hand. Unter 700 px Breite ist die Seite deshalb für den Daumen gebaut. Oben stehen Runde und Phase in einer Zeile, die Frage (höchstens zwei Zeilen) und der Rundenfortschritt, darunter die Stimmen. Weiter und ein schmales Zurück stehen in einer festen Leiste am unteren Rand über der Fußzeile. Weiter ist dort mindestens 72 px hoch und immer ohne Scrollen erreichbar, nur der Inhalt darüber scrollt. Alles Weitere steht in aufklappbaren Abschnitten, die anfangs zu sind: "Verlauf", "Eingreifen", "Session und Namen" und "Neuer Durchgang (Reset)". Auf dem Laptop bleibt alles offen in zwei Spalten.

Weiter und Zurück sperren sich nach dem Auslösen für eine halbe Sekunde. So löst ein versehentlicher Doppeltipp keine zwei Schritte aus, auch wenn der Server schneller antwortet. In einer Rückfrage zählt Bestätigen erst 0,4 Sekunden nach dem Erscheinen. Ohne Verbindung ist Weiter gesperrt und zeigt "Gesperrt, keine Verbindung".

## 7. Protokoll

Diese Typen stehen wörtlich in `shared/src/protocol.ts`. Server und Oberfläche benutzen nur sie.

```ts
export type OptionKey = 'A' | 'B' | 'C' | 'D';
export type Phase = 'lobby' | 'intro' | 'voting' | 'revealed' | 'reaction' | 'final';
export type ReactionType = 'social_post' | 'call' | 'reel' | 'newsbreak' | 'headline';
export type Effects = Record<string, number>;           // KPI-Schlüssel → Veränderung

export interface KpiView { key: string; label: string; start: number; value: number; delta: number } // delta = value - start
export interface OptionView { key: OptionKey; label: string; description?: string }
export interface RoundView {
  index: number;            // Position in rounds[]
  id: number;
  number: number | null;    // 1..n für gewertete Runden, null für die Proberunde
  total: number;            // Anzahl gewerteter Runden
  practice: boolean;
  title: string; situation: string; question: string;
  options: OptionView[];
}
export interface VoteView {
  total: number;                                   // abgegebene Stimmen
  counts: Partial<Record<OptionKey, number>> | null; // null, solange nicht sichtbar
}
/** Anteil einer Option an den Stimmen einer Runde. percent ganzzahlig, Summe 100 (größter Rest); ohne Stimmen überall 0. */
export interface ShareView { key: OptionKey; label: string; percent: number }
/** Spätfolge einer früheren Runde. effects ist schon mit dem Stimmenanteil der auslösenden Option gewichtet und gerundet. */
export interface DelayedHit { fromRoundTitle: string; fromOption: OptionKey; fromLabel: string; text: string; effects: Effects; percent: number }
/** Wirkung einer Runde: effects = Summe über alle Optionen aus Stimmenanteil mal Punkte, je Kennzahl auf ganze Zahlen gerundet. */
export interface RevealView { shares: ShareView[]; effects: Effects; delayed: DelayedHit[]; before: Effects; after: Effects }
export interface ReactionView { type: ReactionType; source?: string; title: string; text: string }
export interface HistoryPoint { label: string; practice: boolean; values: Effects }   // erster Punkt: label "Start"
export interface RoundResultView {
  number: number;                    // Rundennummer 1..n
  skipped: boolean;                  // übersprungene Runde: shares leer
  shares: ShareView[];               // Verteilung der Stimmen, eine Zeile pro Option
}
export interface FinalView {
  values: Effects; average: number;
  ending: { title: string; text: string };
  rounds: RoundResultView[];         // eine Zeile pro gewerteter Runde, ohne Proberunde
}
export interface PublicState {
  sessionCode: string;
  title: string; client: string;
  phase: Phase;
  playerCount: number;
  hasPractice: boolean;              // false: Es gibt keine Proberunde, nach der Lobby kommt Runde 1
  round: RoundView | null;           // null in lobby und final
  votes: VoteView | null;            // ab voting
  kpis: KpiView[];                   // aktueller Stand (in der Proberunde der Probe-Stand)
  history: HistoryPoint[];           // Punkte für das Diagramm bis zur Runde, deren Verlauf zuletzt gezeigt wurde
  reveal: RevealView | null;         // in revealed und reaction
  reaction: ReactionView | null;     // in reaction
  final: FinalView | null;           // in final
}
export interface MeState { joined: boolean; name: string | null; number: number | null; vote: OptionKey | null }
export interface ControlState {
  canNext: boolean; canBack: boolean; canSkip: boolean; nextLabel: string;
  counts: Partial<Record<OptionKey, number>>;
  players: { number: number; name: string }[];                                      // aktueller Durchgang
  participants: { code: string; number: number; name: string; joinedAt: string }[]; // alle Durchgänge, neueste zuerst
  /** Zuletzt beim Reset auf dem Server gespeicherte Namensliste (Dateiname ohne Pfad, Zahl der Namen), sonst null. */
  lastExport: { file: string; count: number } | null;
}
export type ControlAction =
  | { type: 'next' } | { type: 'back' } | { type: 'skipRound' }
  | { type: 'reset'; newCode: boolean }   // true: neuer Code, alle Geräte draußen; false: Code und Geräte bleiben
  | { type: 'clearParticipants' };        // Archiv leeren bis auf den laufenden Durchgang
export type Ack = { ok: true } | { ok: false; error: string };

// Socket.IO-Ereignisse
export interface ClientToServer {
  join: (p: { name: string }, ack: (r: Ack) => void) => void;
  vote: (p: { option: OptionKey }, ack: (r: Ack) => void) => void;
  'control:auth': (p: { pin: string }, ack: (r: Ack) => void) => void;
  'control:action': (a: ControlAction, ack: (r: Ack) => void) => void;
}
export interface ServerToClient {
  state: (s: PublicState) => void;
  me: (m: MeState) => void;
  control: (c: ControlState) => void;   // nur an angemeldete Control-Verbindungen
}
// Handshake: io({ auth: { k: <App-Passwort>, s: <Session-Code oder ''>, device: <Geräte-Kennung oder ''> } })
// Der Server lehnt die Verbindung mit dem Fehler 'auth' ab, wenn k nicht stimmt.
// Geräte mit device und gültigem s gelten als Teilnehmende. Ist s veraltet, bekommt das Gerät me.joined=false.
```

Beitritt ohne QR-Code: Stimmt `k` nicht, nimmt der Server die Verbindung trotzdem als Teilnehmer-Verbindung an, wenn `s` der Code des laufenden Durchgangs ist (Groß- und Kleinschreibung egal, Leerzeichen werden entfernt) und eine Geräte-Kennung in `device` steht. Eine solche Verbindung bekommt `state` und `me` und darf `join` und `vote`. `control:auth` und `control:action` beantwortet der Server dort mit `{ ok: false, error: 'Die Moderation geht nur mit dem App-Passwort' }`, auch bei richtiger PIN. Fehler beim Verbinden (`connect_error`, Feld `message`):

- `auth`: `k` stimmt nicht, und es gibt keinen Code, oder der Code ist gültig, aber `device` fehlt.
- `code`: `k` stimmt nicht, und `s` ist kein Code des laufenden Durchgangs (unbekannt oder durch einen Reset mit neuem Code veraltet).
- `rate`: Von dieser IP-Adresse kamen in der laufenden Minute schon 20 abgelehnte Versuche (`auth` oder `code`). Bis die Minute ab dem ersten Fehlversuch um ist, lehnt der Server jede Verbindung ohne richtiges `k` ab, auch mit gültigem Code. Verbindungen mit richtigem `k` sind davon nicht betroffen. Der Zähler liegt nur im Arbeitsspeicher.

Mit richtigem `k` und veraltetem `s` bleibt alles wie bisher: Verbindung steht, `me.joined` ist false. Eine Teilnehmer-Verbindung nur mit Code, die nach einem Reset mit neuem Code noch offen ist, bekommt ebenfalls `me.joined=false`; verbindet sie neu, lehnt der Server sie mit `code` ab.

`votes.counts` ist für alle sichtbar in `voting` (Live-Balken) und danach. `ControlState.counts` ist immer gefüllt.

`ControlState.players` nennt die Beigetretenen des laufenden Durchgangs. `ControlState.participants` ist das Namensarchiv über alle Durchgänge, neueste zuerst. Beides geht nur an angemeldete Control-Verbindungen, nie an Beamer oder Handys.

HTTP: `GET /api/info` liefert `{ joinUrl, sessionCode, devTools }` und verlangt das Passwort im Header `x-app-key`, auch für Teilnehmende, die nur mit Code verbunden sind. `joinUrl` ist `<Basis>/vote?s=<Code>#k=<Passwort>`.

## 8. Geräte und Zugang

- Die Oberfläche liest `#k=…` aus der Adresse, legt das Passwort im `localStorage` ab und entfernt es aus der Adresszeile. Fehlt es, erscheint ein kleines Passwortfeld.
- Geräte-Kennung: zufällige UUID im `localStorage` unter `nl_device`. Mit `?dev=<n>` in der Adresse heißt der Schlüssel `nl_device_<n>` und wird im `sessionStorage` gehalten, damit mehrere Test-Handys in einem Browser als verschiedene Geräte zählen.
- Eine Stimme pro Gerät und Runde, bis zum Schließen änderbar.
- Höchstens 150 Geräte pro Session.
- Ohne QR-Code kann man unter `/vote` den Session-Code von Hand eingeben und nimmt dann ohne Passwort teil (Abschnitt 7, Beitritt ohne QR-Code). Die Moderation braucht immer das Passwort.
- Nach einem Reset mit neuem Code gilt der alte Code als veraltet. Nach einem Reset ohne neuen Code bleiben die Geräte angemeldet.
- Die PIN für `/control` bleibt im `sessionStorage`, damit ein Neuladen nicht aussperrt.

## 9. Zustand und Last

- Der Zustand liegt im Arbeitsspeicher. Bei jedem Phasenwechsel und spätestens 500 ms nach einer Stimme wird er nach `data/session.json` geschrieben (atomar über eine temporäre Datei). Beim Start wird er wieder geladen. Ältere Stände laden weiter: Die Felder `winner`, `tie` und `overridden` werden ignoriert, die Phase `closed` wird als `voting` geladen, die Stimmen bleiben. Steht ein gespeicherter Stand in einer Proberunde, die inzwischen abgeschaltet ist, wird er beiseitegelegt und eine frische Session startet.
- Namensarchiv: Der Server führt eine Liste aller Beitritte über alle Durchgänge, einen Eintrag pro Gerät und Session-Code mit Code, Spielernummer, Vorname und Zeitpunkt des Beitritts. Ändert jemand den Namen, wird der Eintrag aktualisiert. Die Liste steht in `data/teilnehmende.json` (atomar geschrieben wie `session.json`) und übersteht Reset und Neustart. Sie hält höchstens 2000 Einträge, die ältesten fallen heraus. Ein neuer Session-Code ist nie einer, der schon im Archiv steht.
- Namensliste beim Reset: Vor jedem `reset` (mit und ohne neuen Code) schreibt der Server die Beigetretenen des endenden Durchgangs als CSV nach `data/namenslisten/nordlicht-namen-<Code>-<JJJJ-MM-TT>_<HHMMSS>.csv` (Ortszeit, Ordner wird bei Bedarf angelegt, atomar über eine temporäre Datei). Format wie der Download der Moderation: Spalten Code, Nummer, Vorname, Beitritt (ISO-Zeit), Semikolon, UTF-8 mit BOM, CRLF, alle Felder in Anführungszeichen, Formel-Schutz mit Hochkomma. Die Zeilen stehen nach Spielernummer aufsteigend. Der Dateiname enthält nur Code und Zeit. Ist niemand beigetreten, entsteht keine Datei. `ControlState.lastExport` nennt Dateiname und Zahl der Namen der zuletzt geschriebenen Liste und wird mit `session.json` gespeichert. Schlägt das Schreiben fehl, läuft der Reset trotzdem durch, der Fehler steht im Server-Log und `lastExport` bleibt wie vorher. `data/teilnehmende.json` bleibt davon unberührt.
- Dateien `data/teilnehmende-<Code>.json` aus älteren Versionen werden weder gelesen noch geschrieben. Sie bleiben liegen.
- `state` geht bei Phasenwechseln sofort an alle, bei Stimmen höchstens alle 250 ms.
- Ausgelegt und getestet für 50 Geräte gleichzeitig, Luft bis 150.

## 10. Aussehen

- Designsystem der Event-Spiele: `web/public/design/kpmg-spiele.css` mit Farbvariablen, Schrift Open Sans (lokal eingebunden, Rückfall Arial), Logos `KPMG-Logo-Weiss.svg` und `KPMG-Logo-Blau.svg`. Der Leitfaden dazu liegt in `web/design-LEITFADEN.md` und wird nicht ausgeliefert. Farben nur über die Variablen.
- Warnfarbe für verzögerte Effekte: Pink `#FD349C`.
- Kennzahlen-Farben im Diagramm: Umsatz `#00B8F5`, Publicity `#B17DF3` (aufgehelltes Purple, reines Purple ist auf dunklem Grund zu schwach), Kundenzufriedenheit Weiß `#FFFFFF`. Jede Linie trägt am Ende ihren Namen und Wert als Beschriftung, damit sie nicht nur über die Farbe unterscheidbar ist.
- Diagramm: Die y-Achse reicht immer fest von 0 bis 100 und trägt Zahlen in Zehnerschritten. Die Linien laufen als weiche Kurven. Die x-Achse zeigt "Start" und "Runde 1" bis "Runde 5". Die Proberunde hat im Diagramm weder Punkt noch Spalte, auf dem Beamer und in der Moderation; die Linien beginnen beim Startpunkt mit den Startwerten. Der Punkt "Probe" bleibt in `history` (mit `practice: true`), das Diagramm lässt ihn weg.
- Stimmenzahlen sieht nur die Moderation. Der Beamer zeigt die Stimmen als Balken mit Anteilen in ganzen Prozent, gerundet nach dem größten Rest, damit die Summe 100 ergibt. Personenzahlen zeigt er nicht. Das Handy zeigt weder Balken noch Anteile, nach dem Schließen nur die eigene Stimme und "Schau auf die Leinwand, dort siehst du den Verlauf." In der Bilanz zeigt es Ende und Veränderung seit Start, die Verteilung der Abstimmungen steht nur auf der Leinwand. Sätze wie "9 von 12 haben abgestimmt" oder "12 Stimmen" gibt es auf Beamer und Handy nicht. Die Lobby sagt nur "Noch niemand dabei" oder "Die Ersten sind dabei". Das Ende gibt es erst in der Bilanz.
- Jede Ansicht zeigt oben links das weiße KPMG-Logo und unten klein "Powered by AI Center of Excellence", durch eine dünne waagerechte Linie über die Inhaltsbreite vom Rest getrennt (Beamer 16 px, Handy und Moderation 12 px).
- Beamer: Schrift mindestens 28 px bei 1920 × 1080 (außer der Fußzeile), Überschriften deutlich größer, höchstens drei Blöcke gleichzeitig. Oben steht in allen Phasen dieselbe feste Kopfzeile: Logo links, daneben hinter einem senkrechten Strich die Rundenangabe als deutliche Marke, rechts klein und zurückgenommen der QR-Code mit "Noch nicht dabei?"; eine dünne Linie trennt sie vom Inhalt. Darunter steht je Phase genau eine Hauptaussage als größtes Element, vertikal mittig: in `intro` das Szenario ("Situation", Titel, Situationstext, links eine Linie in Pacific), in `voting` die Frage mit den Optionskarten in festem Raster und gleichem Abstand. Einen Hinweis wie "Stimmt ab" gibt es nicht. In `revealed` stehen links das Ergebnis (Frage, je Option eine Karte wie in `voting` mit dem Anteil in Prozent und Balken aus `reveal.shares`, alle Optionen gleich lesbar, keine hervorgehoben; ohne Stimmen überall 0 % und der Hinweis "Keine Stimmen, die Werte bleiben.") und rechts das Verlaufsdiagramm, dieselbe Grafik wie in der Moderation. In der Bilanz heißt der Block "Eure Abstimmungen": je gewerteter Runde eine Zeile mit Rundennummer und je Option Buchstabe und Anteil in Prozent, übersprungene Runden als "übersprungen", ohne Proberunde. Lange Texte brechen um und werden bei Bedarf kleiner, abgeschnitten wird nichts. Logo, kleiner QR-Code oben rechts und Fußzeile bleiben.
- Handy: Tippflächen mindestens 56 px hoch, alles ohne Scrollen bedienbar, Kreis mit Anfangsbuchstabe oben rechts. Ohne `?s=` in der Adresse, mit einem Code, den der Server ablehnt (`connect_error` mit `code`), oder nach einem Reset mit neuem Code erscheint die Code-Eingabe: "Mitspielen", "Der Code steht auf der Leinwand.", Feld "Session-Code" (4 Zeichen, automatisch in Großbuchstaben, ohne Autovervollständigung) und "Weiter". Nach der Eingabe verbindet sich das Handy ohne App-Passwort mit `auth.s` und `auth.device`, schreibt den Code als `?s=<Code>` in die Adresse (ohne Neuladen) und zeigt die Namenseingabe. Fehlermeldungen: "Diesen Code gibt es nicht. Schau auf die Leinwand." und bei `rate` "Zu viele Versuche. Warte einen Moment." Nach einem Reset steht darüber "Dieser Durchgang ist vorbei. Gib den neuen Code von der Leinwand ein." Mit QR-Code (Passwort in `#k=`) läuft alles wie bisher.
- Übergänge: Alle Bewegungen laufen auf einer weichen Kurve ohne Nachfedern (`--ease-weich` in `web/src/styles/app.css`, dort stehen alle Dauern). Auf dem Beamer gleitet der alte Inhalt in etwa 300 ms nach oben hinaus, der neue kommt in etwa 650 ms von unten, seine Blöcke folgen im Abstand von 110 ms, und die Balken wachsen danach in etwa 600 ms auf ihren Wert; auf dem Handy dauert das 240 und 480 ms, und nach dem Abstimmen geht der Knopf in den Bestätigungskasten an derselben Stelle über. In der Moderation wartet nichts auf eine Animation: Runde, Phase und Beschriftung des Weiter-Knopfs gleiten in etwa 280 ms um, die Blöcke darunter kommen gestaffelt, Knöpfe geben beim Drücken in 90 ms nach und gehen in 300 ms weich zurück, und im Weiter-Knopf läuft vom Druckpunkt eine Lichtwelle, ohne dass er sich verschiebt. Bei schnellem Weiterklicken gilt sofort der neueste Stand; bei reduzierter Bewegung (`prefers-reduced-motion`) wechselt alles ohne Animation (Bausteine `web/src/components/Uebergang.tsx` und `Wechseltext.tsx`).
- Texte auf Deutsch, Anrede "ihr".
- Keine Browser-Dialoge (`alert`, `confirm`, `prompt`). Rückfragen stehen in der Oberfläche.

## 11. Abnahme Version 1

- `npm test` und `npm run typecheck` laufen ohne Fehler.
- `npm start` baut alles und startet den Server auf Port 3200.
- Proberunde und fünf Runden lassen sich mit den Platzhalter-Inhalten bis zur Bilanz durchspielen.
- Anteilige Wertung mit Rundung, eine Runde ohne Stimme, Zurück aus dem Verlauf, Runde überspringen, `practiceRound` an und aus und beide Arten von Reset funktionieren. Das Namensarchiv zeigt Beitritte mehrerer Durchgänge.
- Verzögerte Effekte erscheinen in der richtigen Runde in Pink.
- `/dev` zeigt Control, Beamer und drei Handys auf einem Bildschirm.
