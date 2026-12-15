# Nordlicht-Simulation: Bauvorgabe für Version 1

Stand 10.12.2026, ergänzt am 15.12.2026 um Abschnitt 11 (Mission Nordlicht). Grundlage sind das Briefing (`../../BRIEFING_Nordlicht-Simulation.md`) und die Besprechung mit Yannik vom 10.12.2026. Wo beide sich widersprechen, gilt die Besprechung. Wo die Abschnitte 2 bis 10 dem Abschnitt 11 widersprechen, gilt Abschnitt 11.

## 1. Worum es geht

Live-Abstimmungsspiel für das KPMG-Recruiting-Event am 29.01.2027. Bis zu 50 Studierende pro Durchgang spielen gemeinsam ein KPMG-Team für den erfundenen Mandanten Nordlicht GmbH. Der Workshop läuft zwei- bis dreimal am Tag mit demselben Inhalt, jeder Durchgang ist eine eigene Session.

Drei Ansichten: `/vote` (Handy), `/screen` (Beamer oder Fernseher, 16:9), `/control` (Moderation). Dazu `/dev` als Testseite.

## 2. Entscheidungen aus der Besprechung

Seit 15.12.2026 überholt: Runden, Medien, Auflösung je Runde, Spiele, Rollenhinweise und Anrede regelt Abschnitt 11. Die Punkte unten gelten weiter, soweit Abschnitt 11 nichts anderes sagt.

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

Das Beispiel zeigt das Grundformat einer Abstimmungsrunde. Rundentypen (`type`), `enabled`, Medien, Rollenhinweise, Auflösung, Spielrunden, Platzhalter und die Schlagzeilen der Bilanz stehen in Abschnitt 11.3. Der aktuelle Inhalt ist `content/scenario.json`.

```json
{
  "meta": { "title": "Mission Nordlicht", "client": "Nordlicht Reisen" },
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
- `rounds[].id` ist eindeutig, auch über abgeschaltete Runden (`enabled: false`) hinweg. `practice: true` darf nur die erste Runde tragen, und nur eine Abstimmungsrunde.
- `situation` ist seit 15.12.2026 optional (ohne sie entfällt `intro`).
- `options[].key` ist `A`, `B`, `C` oder `D`, pro Runde zwei bis vier, eindeutig.
- `effects` nennt nur Schlüssel aus `kpis`. Fehlende Schlüssel zählen als 0.
- `delayed[].round` verweist auf eine spätere Runde.
- `reaction` ist optional. `type` ist `social_post`, `call`, `reel`, `newsbreak` oder `headline`. In Version 1 werden alle als einfacher Text-Baustein gezeigt.
- `showReactions` ist optional, Standard `false`. Nur bei `true` gibt es nach dem Verlauf jeder Runde den Schritt `reaction`. Bei `false` bleiben die Texte unter `reaction` in der Datei, werden aber nicht gezeigt. `content/scenario.json` setzt den Schalter ausdrücklich auf `false`.
- `practiceRound` ist optional, Standard `true`. Bei `false` fällt die Runde mit `practice: true` vollständig weg: Nach der Lobby kommt direkt Runde 1, `history` hat keinen Punkt "Probe", `PublicState.hasPractice` ist `false`. Die Proberunde bleibt als Inhalt in der Datei, damit man sie mit einem Wort wieder einschalten kann. `content/scenario.json` setzt den Schalter zurzeit auf `false`.
- `final.endings` ist seit 15.12.2026 optional (Standard leer, dann ist `FinalView.ending` `null`). Das erste passende Ende gilt, das letzte hat kein `when`. `avgMin` und `avgMax` beziehen sich auf den Durchschnitt der Endwerte (`avg >= avgMin`, `avg < avgMax`). Weil es keine gewählte Option gibt, prüfen `chose` und `notChose` den Stimmenanteil einer Option in einer Runde: `chose` ist erfüllt, wenn die Option mindestens die Hälfte der Stimmen hatte. `notChose` ist erfüllt, wenn sie weniger als die Hälfte hatte, auch bei übersprungener Runde oder ohne Stimmen. Die Schlüsselnamen bleiben.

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

Neue Phasen (`media`, `resolution`, `game_intro`, `game_live`, `game_result`), Spielrunden und die neuen Beschriftungen des Weiter-Knopfs regelt Abschnitt 11.2. Für `intro`, `voting`, `revealed` und `reaction` gilt weiter dieser Abschnitt.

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

Diese Typen stehen wörtlich in `shared/src/protocol.ts` (Stand 15.12.2026, Erklärungen zu den neuen Typen in Abschnitt 11). Server und Oberfläche benutzen nur sie.

```ts
// Protokoll zwischen Server und Oberfläche, wörtlich aus docs/SPEZIFIKATION.md, Abschnitte 7 und 11.

export type OptionKey = 'A' | 'B' | 'C' | 'D';

/** Phasen einer Abstimmungsrunde. media, intro, reaction und resolution entfallen, wenn ihr Inhalt fehlt (Abschnitt 11.2). */
export type VotePhase = 'media' | 'intro' | 'voting' | 'revealed' | 'reaction' | 'resolution';
/** Phasen einer Spielrunde. */
export type GamePhase = 'game_intro' | 'game_live' | 'game_result';
export type RoundPhase = VotePhase | GamePhase;
export type Phase = 'lobby' | RoundPhase | 'final';

export type RoundType = 'vote' | 'game';
export type GameKind = 'tap' | 'phishing';
export type MediaKind = 'teams' | 'news' | 'call' | 'video' | 'board';
export type ReactionType = 'social_post' | 'call' | 'reel' | 'newsbreak' | 'headline';
export type Effects = Record<string, number>;           // KPI-Schlüssel → Veränderung

/** Zahl der Gruppen für Rollenhinweise. Jede Runde mit Hinweisen hat genau so viele. */
export const HINT_GROUPS = 3;
/** Kanal `game`: höchstens alle 200 ms eine Nachricht (etwa 5 pro Sekunde). */
export const GAME_LIVE_INTERVAL_MS = 200;
/** Kanal `game`: spätestens alle 2 s eine Nachricht, auch ohne Änderung (Uhrabgleich). */
export const GAME_LIVE_HEARTBEAT_MS = 2000;
/** ControlState während game_live: höchstens einmal pro Sekunde. */
export const CONTROL_GAME_INTERVAL_MS = 1000;

// ---- Medien (Abschnitt 11.4) ----
// Die Objekte kommen unverändert aus content/scenario.json (Platzhalter {{…}} schon ersetzt).
// src ist nur ein Dateiname in content/media/, ausgeliefert unter /media/<src>.

export interface TeamsMedia {
  kind: 'teams';
  chat: string;              // Chatname, z. B. "Team Nordlicht"
  sender: string;            // Absender:in
  role?: string;
  text: string;
}
export interface NewsMedia {
  kind: 'news';
  paper: string;             // Zeitung
  edition?: string;          // z. B. "Online-Ausgabe"
  section: string;           // Rubrik
  headline: string;          // Schlagzeile
  subline: string;           // Unterzeile
  botReply: string;          // Chat-Ausschnitt: Antwort des Bots
  closing: string;           // letzter Satz
}
export interface CallMedia {
  kind: 'call';
  before: string;            // Einblendung vor dem Anruf
  caller: string;            // Anrufer-Anzeige, z. B. "Eingehender Anruf: Henrik Dahl, CFO"
  script: string;            // gesprochener Text
  scene?: string;            // Tonbeschreibung für die Produktion, nicht auf dem Beamer
  src?: string;              // Audiodatei; fehlt sie, zeigt der Beamer das Skript als Text
  after?: string;            // Einblendung nach dem Anruf
  durationSec?: number;      // ungefähre Länge
}
export interface VideoMedia {
  kind: 'video';
  title?: string;
  person: string;            // Person im Bild
  role?: string;             // Rolle, z. B. "CEO"
  scene?: string;            // Bildbeschreibung für die Produktion, nicht auf dem Beamer
  script: string;            // gesprochener Text
  src?: string;              // Videodatei; fehlt sie, zeigt der Beamer einen Platzhalter mit dem Skript
  banner?: string;           // Bauchbinde, z. B. "EILMELDUNG: …"
  durationSec?: number;
}
export interface BoardFigure { label: string; value: string }
export interface BoardMessage { chat?: string; sender: string; role?: string; text: string }
export interface BoardMedia {
  kind: 'board';
  headline: string;          // Kopfzeile
  figures: BoardFigure[];    // Zahlen in der Kopfzeile
  quotesTitle?: string;
  quotes: string[];          // Zitate
  message?: BoardMessage;    // dazu eine Teams-Nachricht
}
export type MediaView = TeamsMedia | NewsMedia | CallMedia | VideoMedia | BoardMedia;
/** Abspielzustand. token zählt bei jedem play hoch, damit der Beamer neu startet. Jeder Phasenwechsel setzt playing auf false. */
export interface MediaPlay { playing: boolean; token: number }

// ---- Spiele (Abschnitt 11.6 bis 11.8) ----

export interface GameEffects { success: Effects; failure: Effects }
export interface TapConfig {
  kind: 'tap';
  countdownSec: number;      // Countdown vor dem Start (3)
  durationSec: number;       // Spieldauer (20)
  tapsPerPlayer: number;     // Ziel je Teilnehmer:in (30)
  minTarget: number;         // Ziel mindestens (30)
  maxTapsPerSec: number;     // Obergrenze je Gerät (25), mehr wird verworfen
  sendIntervalMs: number;    // Handy sendet seinen Stand etwa so oft (400)
  graceMs: number;           // Nachlauf nach endsAt für späte Pakete (1000)
  effects: GameEffects;
}
export interface PhishingConfig {
  kind: 'phishing';
  countdownSec: number;      // 3
  red: string[];             // Kurztexte der roten Meldungen (10), wiederholen sich im Lauf
  green: string[];           // Kurztexte der grünen Nachrichten des Mandanten (2), "Absender: Text"
  redCount: number;          // rote Meldungen je Person und Lauf (25)
  greenCount: number;        // grüne Nachrichten je Person und Lauf (5)
  gapMinMs: number;          // Abstand zwischen zwei Starts, zufällig zwischen gapMinMs und gapMaxMs (350 bis 800)
  gapMaxMs: number;
  gapEndFactor: number;      // die Abstände schrumpfen bis zur letzten Meldung auf diesen Anteil (0.75)
  redFlightMinMs: number;    // Flugzeit einer roten Meldung für eine waagerechte Überquerung, zufällig (1100 bis 1700)
  redFlightMaxMs: number;
  greenFlightMs: number;     // Flugzeit einer grünen Nachricht (1700)
  cardScale: number;         // Größe der Karten, 1 = 176 × 58 px (0,8 bis 1,6; Vorgabe 1.15 = 202 × 67 px)
  greenPenaltyMs: number;    // Strafe fürs Wegtippen einer grünen Nachricht (1000)
  maxDurationSec: number;    // Welle endet spätestens (35)
  shieldShare: number;       // Schild hält ab diesem Anteil abgewehrter roter Meldungen (0.8)
  minAvgReactionMs: number;  // schnellere Läufe kommen nicht in die Rangliste (200)
  sendIntervalMs: number;    // Zwischenstand etwa so oft (400)
  graceMs: number;           // Nachlauf nach endsAt (1000)
  effects: GameEffects;
}
export type GameConfig = TapConfig | PhishingConfig;
/** Texte eines Spiels. Platzhalter [Ziel] und [Anzahl] setzt der Server ein, sobald die Zahl feststeht. */
export interface GameTexts {
  headline?: string;         // große Zeile, z. B. "ACHTUNG: Nordlicht wird angegriffen!"
  intro: string;             // Ankündigung (Start-Notification bzw. Beamer-Alarm)
  rule?: string;             // Spielregel
  success: string;           // Endtext Ziel erreicht / Schild hält
  failure: string;           // Endtext Ziel verfehlt / Schild bricht
  pointe?: string;           // Pointe bzw. KI-Moment im Ergebnis
}
/** Ergebnis eines Laufs der Phishing-Welle, vom Handy gemeldet. */
export interface PhishRun {
  totalMs: number;           // Reaktionszeiten auf rote Meldungen, durchgekommene mit ihrer vollen Flugzeit, plus Strafen
  closed: number;            // rote Meldungen abgewehrt
  leaked: number;            // rote Meldungen durchgekommen
  greenTapped: number;       // grüne Nachrichten weggetippt (je greenPenaltyMs Strafe)
}
/** Platz in einer Rangliste. value: tap = Taps, phishing = Gesamtzeit in ms. */
export interface TopEntry { rank: number; number: number; name: string; value: number }
export interface GameResultView {
  success: boolean;          // tap: Ziel erreicht; phishing: Schild hält
  participants: number;      // Teilnehmende beim Start
  value: number;             // tap: Summe der Taps; phishing: abgewehrte rote Meldungen im Raum
  target: number;            // tap: Ziel; phishing: nötige abgewehrte Meldungen
  redTotal: number | null;   // phishing: alle roten Meldungen; tap: null
  missed: number | null;     // phishing: durchgekommen = redTotal - value; tap: null
  top: TopEntry[];           // höchstens 3
  message: string;           // Endtext mit eingesetzten Zahlen
  effects: Effects;          // Wirkung auf die Kennzahlen, alle Schlüssel
}
export interface GameView {
  index: number;             // Position in rounds[]
  id: number;
  number: number;            // Spiel 1..m
  total: number;             // Anzahl Spiele
  kind: GameKind;
  title: string;
  month: string | null;
  texts: GameTexts;          // [Ziel] eingesetzt; [Anzahl] steht erst in result.message
  config: GameConfig;
  stands: string[];          // passende Stände am Karrieremarkt (nur im Ergebnis zeigen)
  participants: number;      // game_intro: aktuell Beigetretene (Vorschau); ab game_live: beim Start festgehalten
  target: number;            // tap: Ziel; phishing: nötige abgewehrte Meldungen; in game_intro Vorschau
  redTotal: number | null;   // phishing: redCount × participants; tap: null
  startsAt: number | null;   // Serverzeit (ms) am Ende des Countdowns; null in game_intro
  endsAt: number | null;     // tap: startsAt + durationSec·1000; phishing: startsAt + maxDurationSec·1000
  serverNow: number;         // Serverzeit beim Senden, für den Uhrversatz
  result: GameResultView | null; // nur in game_result
}
/** Kanal `game` (Server → alle) während game_live: nur Fortschritt, klein gehalten. */
export interface GameLive {
  index: number;             // Spielrunde (Position in rounds[]); Nachrichten anderer Runden verwerfen
  serverNow: number;
  startsAt: number;
  endsAt: number;
  participants: number;
  target: number;
  value: number;             // tap: Summe der Taps; phishing: abgewehrte rote Meldungen
  leaked: number;            // phishing: gemeldete durchgekommene Meldungen; tap: 0
  done: number;              // phishing: Geräte mit abgeschlossener Welle; tap: 0
  over: boolean;             // Zeit um, Auswertung folgt gleich
}
export type MyGameState =
  | { kind: 'tap'; playing: boolean; taps: number; rank: number | null }
  | {
      kind: 'phishing'; playing: boolean; done: boolean;
      closed: number; leaked: number; greenTapped: number;
      totalMs: number | null; ranked: boolean; rank: number | null;
    };

// ---- Runden, Auflösung, Hinweise ----

export interface KpiView { key: string; label: string; start: number; value: number; delta: number } // delta = value - start
export interface OptionView { key: OptionKey; label: string; description?: string }
export interface RoundView {
  index: number;            // Position in rounds[]
  id: number;
  number: number | null;    // 1..n für gewertete Abstimmungsrunden, null für die Proberunde
  total: number;            // Anzahl gewerteter Abstimmungsrunden (ohne Spiele)
  practice: boolean;
  title: string;
  month: string | null;     // Monat in der Geschichte, z. B. "März"
  situation: string | null; // null: Runde ohne Szenario, die Phase intro entfällt
  question: string;
  options: OptionView[];
  hasMedia: boolean;
  hasHints: boolean;        // true: Handys zeigen je Gruppe einen Rollenhinweis
  hasResolution: boolean;
}
export interface HintView { label: string; text: string }
export interface ResolutionView {
  text: string | null;
  pointsTitle: string | null; // z. B. "Warnsignale"
  points: string[];
  stands: string[];         // passende Stände am Karrieremarkt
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
export interface HistoryPoint { label: string; practice: boolean; values: Effects }   // erster Punkt "Start", dann "Probe", "Runde n", "Spiel n"
export interface RoundResultView {
  number: number;                    // Rundennummer 1..n
  skipped: boolean;                  // übersprungene Runde: shares leer
  shares: ShareView[];               // Verteilung der Stimmen, eine Zeile pro Option
}
export interface HeadlineView { source: string; kpi: string; title: string }
export interface GameSummaryView {
  index: number; number: number; title: string; kind: GameKind;
  skipped: boolean;                  // nicht gespielt oder übersprungen: result null
  result: GameResultView | null;
  winner: TopEntry | null;           // Platz 1
}
export interface FinalView {
  values: Effects; average: number;
  ending: { title: string; text: string } | null;  // null, wenn die Datei keine endings hat
  headline: HeadlineView | null;     // Schlagzeile nach stärkster Kennzahl (Gleichstand: Reihenfolge der kpis)
  rounds: RoundResultView[];         // eine Zeile pro gewerteter Abstimmungsrunde, ohne Proberunde
  games: GameSummaryView[];          // ein Eintrag pro Spiel
  media: MediaView | null;           // Abschluss-Video
}
export interface PublicState {
  sessionCode: string;
  title: string; client: string;
  phase: Phase;
  playerCount: number;
  hasPractice: boolean;              // false: Es gibt keine Proberunde, nach der Lobby kommt Runde 1
  round: RoundView | null;           // in den Phasen einer Abstimmungsrunde, sonst null
  game: GameView | null;             // in game_intro, game_live, game_result, sonst null
  media: MediaView | null;           // in media (Medium der Runde) und final (Abschluss-Video), sonst null
  mediaPlay: MediaPlay;
  resolution: ResolutionView | null; // nur in resolution
  votes: VoteView | null;            // ab voting
  kpis: KpiView[];                   // aktueller Stand (in der Proberunde der Probe-Stand)
  history: HistoryPoint[];           // Punkte für das Diagramm bis zum zuletzt gezeigten Ergebnis
  reveal: RevealView | null;         // in revealed, reaction und resolution
  reaction: ReactionView | null;     // in reaction
  final: FinalView | null;           // in final
}
export interface MeState {
  joined: boolean; name: string | null; number: number | null; vote: OptionKey | null;
  group: number | null;              // 0, 1 oder 2; null, solange nicht beigetreten
  hint: HintView | null;             // eigener Rollenhinweis in media, intro und voting einer Runde mit Hinweisen
  game: MyGameState | null;          // in game_live und game_result
}
export interface StepView { index: number; kind: 'practice' | 'vote' | 'game'; label: string; title: string } // label "Probe", "Runde 2", "Spiel 1"
export interface ControlMediaView {
  kind: MediaKind;
  label: string;                     // "Nachricht", "Zeitung", "Anruf", "Video", "Einblendung"
  src: string | null;
  canPlay: boolean;                  // true in media und final; nur dann nimmt der Server play/stop an
  playing: boolean;
}
export interface ControlGameView {
  index: number; number: number; kind: GameKind; title: string;
  participants: number; target: number; value: number; leaked: number; done: number;
  startsAt: number | null; endsAt: number | null; serverNow: number;
  top: TopEntry[];                   // tap: aktuelle Spitze; phishing: beste fertige Läufe; höchstens 3
  result: GameResultView | null;
}
export interface ControlState {
  canNext: boolean; canBack: boolean; canSkip: boolean; nextLabel: string;
  nextHint: string | null;           // kleine Zeile unter Weiter, z. B. "öffnet zugleich die Abstimmung"
  counts: Partial<Record<OptionKey, number>>;
  players: { number: number; name: string; group: number }[];                       // aktueller Durchgang
  participants: { code: string; number: number; name: string; joinedAt: string }[]; // alle Durchgänge, neueste zuerst
  /** Zuletzt beim Reset auf dem Server gespeicherte Namensliste (Dateiname ohne Pfad, Zahl der Namen), sonst null. */
  lastExport: { file: string; count: number } | null;
  steps: StepView[];                 // Ablauf ohne Lobby und Bilanz
  stepIndex: number;                 // -1 Lobby, 0..steps.length-1 laufender Schritt, steps.length Bilanz
  groups: number[];                  // Beigetretene je Gruppe, Länge HINT_GROUPS
  media: ControlMediaView | null;    // Medium der laufenden Runde (in allen ihren Phasen) bzw. Abschluss-Video in final
  note: string | null;               // Hinweis nur für die Moderation (resolution.note bzw. note der Spielrunde)
  game: ControlGameView | null;      // in den Spielphasen
}
export type ControlAction =
  | { type: 'next' } | { type: 'back' } | { type: 'skipRound' }
  | { type: 'reset'; newCode: boolean }   // true: neuer Code, alle Geräte draußen; false: Code und Geräte bleiben
  | { type: 'clearParticipants' }         // Archiv leeren bis auf den laufenden Durchgang
  | { type: 'media'; cmd: 'play' | 'stop' }; // Medium abspielen oder anhalten (nur in media und final)
export type Ack = { ok: true } | { ok: false; error: string };

// Socket.IO-Ereignisse
export interface ClientToServer {
  join: (p: { name: string }, ack: (r: Ack) => void) => void;
  vote: (p: { option: OptionKey }, ack: (r: Ack) => void) => void;
  'control:auth': (p: { pin: string }, ack: (r: Ack) => void) => void;
  'control:action': (a: ControlAction, ack: (r: Ack) => void) => void;
  /** Belege-Marathon: eigener Stand (alle Taps seit Spielstart, kein Zuwachs). Ohne Bestätigung. */
  'game:taps': (p: { taps: number }) => void;
  /** Phishing-Welle: eigener Zwischenstand (Summen seit Start, kein Zuwachs). Ohne Bestätigung. */
  'game:phish': (p: { closed: number; leaked: number }) => void;
  /** Phishing-Welle: Ergebnis des eigenen Laufs, einmal; das Handy wiederholt, bis ok kommt. */
  'game:phishDone': (p: PhishRun, ack: (r: Ack) => void) => void;
}
export interface ServerToClient {
  state: (s: PublicState) => void;
  me: (m: MeState) => void;
  control: (c: ControlState) => void;   // nur an angemeldete Control-Verbindungen
  game: (g: GameLive) => void;          // nur in game_live, an alle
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
- Texte auf Deutsch, Anrede „Sie“ (seit 15.12.2026, Abschnitt 11.1).
- Keine Browser-Dialoge (`alert`, `confirm`, `prompt`). Rückfragen stehen in der Oberfläche.

## 11. Mission Nordlicht: Medien, Spiele, Rollenhinweise, Bilanz

Stand 15.12.2026. Fachliche Grundlage ist das Konzept „Mission Nordlicht“ vom 15.12.2026 (liegt außerhalb dieses Ordners, alle Texte daraus stehen schon in `content/scenario.json`). Wo die Abschnitte 2 bis 10 diesem Abschnitt widersprechen, gilt Abschnitt 11. Typen: `shared/src/protocol.ts`, Schema: `shared/src/schema.ts`, Rechenlogik: `shared/src/engine.ts` (getestet in `shared/test/mission.test.ts`). Server und Oberfläche rechnen nichts selbst nach, was es dort schon gibt.

### 11.1 Ablauf eines Durchgangs

Reihenfolge in `content/scenario.json`: Proberunde „Kick-off“, R1 „Die Anfrage“, R2 „Die Prüfung“, Spiel 1 „Belege-Marathon“, R3 „Die Schlagzeile“, Spiel 2 „Phishing-Welle“, R4 „Der Anruf“, R5 „Projektende“ (abgeschaltet), R6 „Die Übernahme“, dann die Bilanz.

- Jede Runde hat `type: "vote"` (Abstimmung) oder `type: "game"` (Spiel). Fehlt `type`, gilt `vote`.
- `enabled: false` lässt eine Runde beim Laden weg. Sie steht vollständig in der Datei, wird geprüft, kommt aber nicht im Ablauf vor und zählt nirgends mit. R5 ist so abgeschaltet.
- Nummern: Abstimmungsrunden ohne Proberunde heißen „Runde 1“ bis „Runde 5“ (`RoundView.number`, `total` = 5). R6 erscheint deshalb als „Runde 5 von 5“. Spiele heißen „Spiel 1“ und „Spiel 2“ (`GameView.number`, `total` = 2) und zählen nicht in „Runde x von n“.
- `practiceRound: true`: Die Proberunde läuft wieder, wie in Abschnitt 5 ohne Wirkung auf die Wertung.
- `meta.title` „Mission Nordlicht“, `meta.client` „Nordlicht Reisen“. Kennzahlen `U` Umsatz, `P` Publicity, `Z` Kundenzufriedenheit (im Konzept „K“), Start 50.
- Spätfolgen (`delayed`) und Reaktionen (`reaction`) stehen nicht mehr in der Datei. Die Mechanik bleibt im Code und ist mit festen Testdaten getestet (`shared/test/legacy.ts`). Enden (`final.endings`) sind optional und in der Datei leer, `FinalView.ending` ist dann `null`.
- Anrede in allen Texten der Datei und in allen neuen Oberflächentexten: „Sie“. Bestehende Oberflächentexte mit „du“ oder „ihr“ werden beim Umbau auf „Sie“ umgestellt (z. B. „Ihre Stimme“, „Schauen Sie auf die Leinwand.“).

### 11.2 Phasen

Abstimmungsrunde: `media` → `intro` → `voting` → `revealed` → `reaction` → `resolution` → nächste Runde. Spielrunde: `game_intro` → `game_live` → `game_result` → nächste Runde. Nach der letzten Runde kommt `final`.

Phasen ohne Inhalt entfallen: `media` nur mit `media` an der Runde, `intro` nur mit `situation`, `reaction` nur mit `showReactions: true` und Text (bleibt aus), `resolution` nur mit `resolution`. Die Liste der Phasen einer Runde liefert `roundPhases(scenario, index, { reaction })`. Damit sieht die Mission so aus:

| Runde | Phasen |
|---|---|
| Proberunde | `media` (Teams), `voting`, `revealed` (ohne `situation` kein `intro`) |
| R1, R3, R4, R6 | `media`, `intro`, `voting`, `revealed`, `resolution` |
| R2 | `media`, `intro`, `voting`, `revealed`, `resolution` (nur Stände) |
| Spiel 1, Spiel 2 | `game_intro`, `game_live`, `game_result` |

Regeln für die Moderation (gelten in jeder Phase):

- `next` geht zur nächsten Phase der Runde, nach der letzten Phase zur ersten Phase der nächsten Runde, nach der letzten Runde nach `final`. Vorher merkt sich der Server, in welcher Phase die Runde verlassen wurde (`left`, wie bisher).
- `back` geht zur vorigen Phase der Runde. Aus der ersten Phase einer Runde geht es in die vorige Runde in genau der Phase, in der sie verlassen wurde, aus der ersten Phase der ersten Runde in die Lobby. Aus `final` in die letzte Runde in ihrer Verlassens-Phase. Ein Überspringen wird dabei rückgängig gemacht, wie bisher.
- `skipRound` markiert die laufende Runde als übersprungen (keine Wirkung, kein Punkt im Verlauf) und geht zur ersten Phase der nächsten Runde bzw. nach `final`.
- `nextLabel` beschreibt, was der nächste Klick zeigt, und kommt aus `nextLabel(scenario, ziel)`; `nextHint` aus `nextHint(ziel)`. `ziel` ist `{ index, phase }` der nächsten Phase oder `null` für die Bilanz.

| Phase | Beamer | Handy | Steuerung | `next` | `back` | `skipRound` |
|---|---|---|---|---|---|---|
| `lobby` | wie bisher | wie bisher | `nextLabel` der ersten Phase, z. B. „Nachricht zeigen“ | erste Phase der ersten Runde | Fehler „Weiter zurück geht es nicht“ | nicht erlaubt |
| `media` | Kopfzeile mit Rundenangabe und `month`. Darunter groß das Medium (11.4), sonst nichts | „Schauen Sie auf die Leinwand.“, darunter der eigene Rollenhinweis, falls die Runde welche hat | Medienblock: Art, Datei oder „ohne Datei“, Knöpfe „Abspielen“ und „Stopp“, Zustand „läuft“ | nächste Phase, `mediaPlay.playing` wird false | vorige Runde bzw. Lobby | nächste Runde |
| `intro` | wie bisher, dazu `month` in der Kopfzeile | wie bisher, darunter der eigene Rollenhinweis | Situationstext, Label „Frage zeigen“ mit Hinweis „öffnet zugleich die Abstimmung“ | `voting` | `media`, sonst vorige Runde | nächste Runde |
| `voting` | wie bisher. Hat die Runde Hinweise (`hasHints`), steht über den Optionen klein „Jede Gruppe hat einen eigenen Hinweis auf dem Handy.“ | wie bisher, der eigene Rollenhinweis steht über den Optionen | wie bisher | `revealed` | `intro`, sonst `media` (Stimmen bleiben) | nächste Runde |
| `revealed` | wie bisher (Verlauf) | wie bisher | wie bisher | `resolution` bzw. nächste Runde | `voting`, Wirkung verschwindet | nächste Runde, Wirkung verschwindet |
| `resolution` | Bereichsmarke „Auflösung“, Rundentitel, groß `resolution.text`, darunter `pointsTitle` mit den `points` als Liste, unten „Passende Stände am Karrieremarkt“ mit `stands`. Hat die Auflösung nur Stände, stehen nur diese da. Kein Diagramm | eigene Stimme wie in `revealed`, darunter „Passende Stände am Karrieremarkt“ mit `stands` | wie `revealed`, dazu `note` (nur Moderation) | nächste Runde | `revealed` | nächste Runde, Wirkung verschwindet |
| `game_intro` | Spieltitel, `texts.headline` (falls da) groß, `texts.intro` mit eingesetztem Ziel, `texts.rule`. Spiel 1: „Ziel: 360 Haken“ als Vorschau. Spiel 2: Alarm-Look (Flackern, Alarmton beim Erscheinen) | Spieltitel, `texts.intro`, `texts.rule`, „Gleich geht es los.“ | Spielblock: Teilnehmende jetzt, Ziel-Vorschau, `note` | `game_live`: Start mit Countdown | vorige Runde | nächste Runde |
| `game_live` | vor `startsAt` Countdown 3, 2, 1 groß. Danach Spiel 1: Fortschrittsbalken `value` von `target`, Restzeit, Ton. Spiel 2: Schutzschild füllt sich mit `value` bis `target`, `leaked` als Risse, Restzeit, Ton. Nach `endsAt` „Zeit um“ | Countdown, dann das Spiel (11.6, 11.7). Wer erst nach dem Start beigetreten ist: „Das Spiel läuft schon. Beim nächsten Spiel sind Sie dabei.“ | Live-Zahlen und Top 3, höchstens einmal pro Sekunde; Label „Spiel beenden“. Pfeil rechts und Leertaste lösen hier nichts aus, beenden geht nur über den Knopf | beendet sofort und wertet aus: `game_result` | `game_intro`, das Spiel wird verworfen (alle Spieldaten weg) | Spiel verworfen, nächste Runde |
| `game_result` | `result.message` groß, Ziel und Ergebnis, Top 3 (Nummer, Vorname, Wert), Wirkung auf die Kennzahlen mit dem neuen Punkt „Spiel n“ im Verlauf, `texts.pointe`, bei Spiel 2 die `stands` | eigenes Ergebnis (11.6, 11.7) und `result.message` | Ergebnis und Top 3 | nächste Runde | `game_intro`, Ergebnis und Wirkung verworfen, das Spiel kann neu laufen | nächste Runde, Wirkung verschwindet |
| `final` | wie bisher, dazu Schlagzeile (11.9), Siegerehrung je Spiel, Abschluss-Video über `mediaPlay` | wie bisher, dazu eigene Plätze in den Spielen, wenn vorhanden. Sie kommen aus `final.games[].result.top` (Spielernummer), es gibt sie also nur für die Top 3 | Medienblock für das Abschluss-Video | nicht erlaubt | letzte Runde in ihrer Verlassens-Phase | nicht erlaubt |

Kennzahlen: In `media`, `intro`, `voting` und `game_intro`, `game_live` gilt der Stand vor der Runde, ab `revealed` bzw. `game_result` der Stand danach. `history` bekommt den Punkt der Runde ab `revealed` bzw. `game_result`. `reveal` ist in `revealed`, `reaction` und `resolution` gesetzt.

Die Phase `reaction` bleibt im Code (Abschnitt 6), ist aber ausgeschaltet.

### 11.3 Szenario-Format, neue Felder

Abstimmungsrunde (`type: "vote"`, Standard):

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `enabled` | nein, Standard `true` | `false`: wird beim Laden weggelassen |
| `month` | nein | Monat in der Geschichte, z. B. „März“, steht in der Kopfzeile |
| `situation` | nein (bisher Pflicht) | fehlt sie, entfällt `intro` |
| `media` | nein | ein Medium (11.4) |
| `hints` | nein | genau 3 Einträge `{ label, text }`, Eintrag i gehört zu Gruppe i |
| `resolution` | nein | `{ text?, pointsTitle?, points?, stands, note? }`. Mindestens eins von `text`, `points`, `stands` muss gefüllt sein. `note` sieht nur die Moderation |

Spielrunde (`type: "game"`): `id`, `title`, `month?`, `enabled?`, `game` (Konfiguration, 11.6 und 11.7), `texts` (`headline?`, `intro`, `rule?`, `success`, `failure`, `pointe?`), `stands` (Standard leer), `note?` (nur Moderation). Spielrunden haben keine `options`, keine `question`, kein `practice`.

Weitere neue Felder:

- `meta.placeholders`: `{ "startup": "Fjordly" }`. Jedes `{{startup}}` in einem Text der Datei wird beim Laden ersetzt. So steht der fiktive Start-up-Name nur an einer Stelle. Ein Platzhalter ohne Wert ist ein Ladefehler.
- `final.headlines`: `{ source, titles }`, `titles` hat genau einen Text je KPI-Schlüssel.
- `final.media`: Abschluss-Video.
- In Spieltexten sind nur die Platzhalter `[Ziel]` und `[Anzahl]` erlaubt. Der Server setzt sie mit `fillPlaceholders` bzw. `gameTextsWithTarget` ein (Zahlen mit Tausenderpunkt, z. B. „1.500“).

`parseScenario` prüft alles mit deutschen Meldungen, z. B. „Runde 3 „Die Schlagzeile“, Feld hints: genau 3 Hinweise nötig, einer je Gruppe“, „Feld media.kind: unbekannte Art "podcast", erlaubt: teams, news, call, video, board“, „Spielrunde 101 „Belege-Marathon“, Feld game.tapsPerPlayer: Pflichtfeld fehlt“. Danach sind die Platzhalter ersetzt und abgeschaltete Runden entfernt. `scenario.rounds` enthält also nur den Ablauf. Spielrunden lassen sich mit `isGameRound` bzw. `isVoteRound` unterscheiden.

### 11.4 Medien

Ein Medium hängt an einer Abstimmungsrunde (`media`) oder an der Bilanz (`final.media`). Arten (`kind`) und Felder (Typen in `protocol.ts`, `MediaView`):

| Art | Felder | So zeigt es der Beamer |
|---|---|---|
| `teams` | `chat`, `sender`, `role?`, `text` | als Teams-Nachricht: Chatname oben, Absender:in mit Anfangsbuchstaben-Kreis, Text in einer Sprechblase |
| `news` | `paper`, `edition?`, `section`, `headline`, `subline`, `botReply`, `closing` | als Online-Zeitung: Zeitungsname, Ausgabe und Rubrik, Schlagzeile, Unterzeile, darunter ein gezeichneter Chat-Ausschnitt mit der Bot-Antwort, unten der letzte Satz |
| `call` | `before`, `caller`, `script`, `scene?`, `src?`, `ring?`, `after?`, `durationSec?` | zuerst `before`, kurz danach die Anrufer-Anzeige `caller` (klingelndes Telefon). Mit `ring` klingelt es dabei hörbar in einer Schleife (nur mit freigegebenem Ton, höchstens eine Minute). Nach „Abspielen“ Ton aus `src`. Ohne `src`: das Skript läuft als Text mit. Am Ende (Audio zu Ende bzw. nach `durationSec`) erscheint `after` |
| `video` | `title?`, `person`, `role?`, `scene?`, `script`, `src?`, `banner?`, `durationSec?` | Vorher das Standbild (gleicher Dateiname mit `.jpg`), beim Abspielen das Video aus `src` bildschirmfüllend. Name und Rolle stehen als Namensschild oben links im Video selbst, die App legt dort nichts darüber. `banner` als rote Eilmeldungs-Laufleiste unten. Ohne `src` ein Platzhalter: Name und Rolle, darunter das Skript als Text |
| `board` | `headline`, `figures[] { label, value }`, `quotesTitle?`, `quotes[]`, `message? { chat?, sender, role?, text }` | Kopfzeile mit den Zahlen, darunter die Zitate als Karten, daneben die Teams-Nachricht |

`scene` (Bild- bzw. Tonbeschreibung) und `durationSec` sind Angaben für die Produktion. Der Beamer zeigt `scene` nicht.

Dateien: `src` ist nur ein Dateiname (Muster `[A-Za-z0-9][A-Za-z0-9._-]*`). Die Dateien liegen in `content/media/`. Der Server liefert sie unter `GET /media/<datei>` aus, ohne Passwort (ein `<video>`-Element kann keinen Header schicken), mit Range-Anfragen und nur für Namen nach dem Muster. Fehlt die Datei, antwortet er 404 und der Beamer zeigt den Platzhalter. Handys laden keine Mediendateien.

Abspielen: `ControlAction { type: 'media', cmd: 'play' | 'stop' }`. Der Server nimmt es nur an, wenn `PublicState.media` gesetzt ist (Phase `media` und `final`), sonst `{ ok: false, error: 'Gerade gibt es kein Medium zum Abspielen' }`. `play` setzt `mediaPlay.playing = true` und zählt `mediaPlay.token` hoch, `stop` setzt `playing = false`. Jeder Phasenwechsel und jeder Reset setzt `playing = false`, `token` zählt nie zurück. Der Beamer startet bei jedem neuen `token` mit `playing: true` von vorn und hält bei `playing: false` an. Läuft ein Video zu Ende, bleibt das letzte Bild stehen, `playing` bleibt true, bis die Moderation weiterklickt oder stoppt. Bei `teams`, `news` und `board` erscheint das Medium beim Betreten der Phase; `play` spielt nur die Einblend-Animation mit Benachrichtigungston noch einmal ab.

`PublicState.media` ist in `media` das Medium der Runde und in `final` das Abschluss-Video, sonst `null`. `ControlState.media` nennt in allen Phasen einer Runde ihr Medium (`canPlay` nur in `media` und `final`), damit die Moderation weiß, was kommt.

Zuordnung in der Datei: Proberunde `teams` (Lena Hartmann), R1 `video` (Freya Lindqvist, CEO, `r1-ceo-anfrage.mp4`), R2 `teams` (Lena Hartmann), R3 `news`, R4 `call` (Henrik Dahl, CFO, `r4-anruf-cfo.mp3`, Klingeln `r4-klingeln.mp3`), R5 `board`, R6 `video` mit `banner` (`r6-ceo-uebernahme.mp4`), Bilanz `video` (Lena Hartmann, `bilanz-lena-abschluss.mp4`). Die Dateien liegen in `content/media/` und kommen nicht ins Repository (`.gitignore`), Herkunft und Technik stehen in `content/media/LIESMICH.md`.

Die Zeitungsseite (`news`) zeigt im Kopf statt eines Tagesdatums den Monat der Runde (`month`), die Schlagzeile der Bilanz „Jahresrückblick“.

### 11.5 Rollenhinweise

- Beim ersten `join` eines Geräts lost der Server eine Gruppe 0, 1 oder 2 mit `pickGroup(anzahlJeGruppe)`: eine der Gruppen mit den wenigsten Mitgliedern, bei Gleichstand zufällig. Eine Namensänderung behält die Gruppe. Ein Reset mit `newCode: false` behält sie, mit `newCode: true` ist sie weg wie der Beitritt. Geladene ältere Stände ohne Gruppe bekommen beim Laden eine.
- `MeState.group` ist die eigene Gruppe. `MeState.hint` ist `hintFor(runde, group)`, aber nur in `media`, `intro` und `voting` einer Runde mit `hints`, sonst `null`.
- `RoundView.hasHints` sagt dem Beamer, dass es Hinweise gibt. Die Hinweistexte selbst gehen nie an alle, nur über `me` an das eine Gerät.
- Das Handy zeigt den Hinweis als Karte: oben `label` (z. B. „Recht“), darunter `text`.
- `ControlState.groups` nennt die Zahl der Beigetretenen je Gruppe, `players[].group` die Gruppe jeder Person.

### 11.6 Spiel 1: Belege-Marathon (`kind: "tap"`)

Konfiguration in der Datei: `countdownSec` 3, `durationSec` 20, `tapsPerPlayer` 30, `minTarget` 30, `maxTapsPerSec` 25, `sendIntervalMs` 400, `graceMs` 1000, Wirkung `success` Z +5, `failure` U −5.

1. `next` aus `game_intro`: Der Server hält `participants` = Zahl der Beigetretenen fest, merkt sich deren Geräte, setzt `target = tapTarget(config, participants)` (Teilnehmende × 30, mindestens 30, also 360 bei 12 und 1.500 bei 50), `startsAt = jetzt + countdownSec · 1000`, `endsAt = startsAt + durationSec · 1000`.
2. Handy: Countdown bis `startsAt` (Serverzeit, 11.8). Danach eine große Tippfläche, die fast den ganzen Bildschirm einnimmt. Jeder Tipp zählt lokal (sofortige Rückmeldung, eigene Zahl groß). Etwa alle `sendIntervalMs` schickt das Handy `'game:taps' { taps }` mit dem Gesamtstand seit Start, aber nur, wenn er sich geändert hat, und sofort noch einmal bei `endsAt`. Tipps vor `startsAt` und nach `endsAt` zählen nicht. Nach einem Neuladen beginnt das Handy bei `me.game.taps`.
3. Server: nimmt `'game:taps'` nur in `game_live`, nur von Geräten aus `participants` an. Neuer Stand = `acceptTaps(config, bisher, gemeldet, jetzt − startsAt)`: höchstens `maxTapsPerSec` je Sekunde Spielzeit, der Stand sinkt nie, der Rest wird verworfen. Mehr als 10 Meldungen pro Sekunde von einem Gerät werden ignoriert.
4. Ende: Der Server wechselt bei `endsAt + graceMs` selbst nach `game_result`, oder früher mit `next`. Ergebnis = `tapResult(scenario, round, participants, [{ number, name, taps }])`: Summe, Ziel erreicht ja oder nein, Top 3 nach Taps (Gleichstand: kleinere Spielernummer zuerst, nur Geräte mit mindestens einem Tipp), Endtext „Geschafft: [Anzahl] Haken!“ bzw. „Knapp verfehlt: [Anzahl] von [Ziel] Haken.“, Wirkung.
5. `MeState.game` = `{ kind: 'tap', playing, taps, rank }`: `taps` ist der angenommene eigene Stand (in `game_live` nur bei Start und Wiederverbindung aktualisiert), `rank` der Platz in `rankTap(...)` ab `game_result`, sonst `null`. Handy in `game_result`: „Ihre Haken: 214 · Platz 3“ und `result.message`.

### 11.7 Spiel 2: Phishing-Welle (`kind: "phishing"`)

Ein schneller Strom kleiner Meldungen, die quer über das Spielfeld fliegen; meist sind zwei bis vier gleichzeitig im Bild, man tippt ununterbrochen.

Konfiguration in der Datei (alles lässt sich dort nachstellen):

| Feld | Vorgabe | Wirkung |
|---|---|---|
| `countdownSec` | 3 | Countdown vor der Welle |
| `red`, `green` | 10 bzw. 2 Kurztexte | Texte der Karten, höchstens zwei kurze Zeilen; grün als „Absender: Text“. Sie wiederholen sich im Lauf |
| `redCount`, `greenCount` | 25, 5 | Meldungen je Person und Lauf |
| `gapMinMs`, `gapMaxMs` | 350, 800 | Abstand zwischen zwei Starts, zufällig dazwischen |
| `gapEndFactor` | 0.75 | die Abstände schrumpfen bis zur letzten Meldung linear auf diesen Anteil (gegen Ende dichter, im Mittel rund 0,5 s) |
| `redFlightMinMs`, `redFlightMaxMs` | 1100, 1700 | Flugzeit einer roten Meldung, zufällig dazwischen; so lange braucht sie für eine waagerechte Überquerung |
| `greenFlightMs` | 1700 | Flugzeit einer grünen Nachricht |
| `cardScale` | 1.15 | Kartengröße, 1 = 176 × 58 px, 1.15 = 202 × 67 px, etwa ein Drittel der früheren Fenster (erlaubt 0,8 bis 1,6) |
| `greenPenaltyMs` | 1000 | Strafe fürs Wegtippen einer grünen Nachricht |
| `maxDurationSec` | 35 | Welle endet spätestens; muss die längste mögliche Welle plus 1 s fassen (`parseScenario` prüft das) |
| `shieldShare` | 0.8 | Schild hält ab diesem Anteil abgewehrter roter Meldungen |
| `minAvgReactionMs` | 200 | Läufe mit kürzerer mittlerer Reaktionszeit kommen nicht in die Rangliste |
| `sendIntervalMs`, `graceMs` | 400, 1000 | Zwischenstand, Nachlauf |

Wirkung `success` P +5 und Z +5, `failure` P −5 und Z −5. Ein Lauf dauert so etwa 17 bis 20 s.

Abgestimmt mit einem simulierten Menschen auf dem echten Handy-Code (`node .vorschau/phish2.mjs spieltest`, Reaktion, Fingerbewegung nach Fitts, Streuung, Aussetzer): Wer aufmerksam ist (350 bis 600 ms), wehrt etwa 95 % ab, wer langsam ist (700 bis 1000 ms), etwa 70 bis 75 %, auf 390 × 844 und 360 × 640 gleich. Schwerer wird es mit kürzeren Flugzeiten, kleineren Karten oder kleineren Abständen.

1. `next` aus `game_intro`: `participants` wie bei Spiel 1, `target` = `shieldTotals(config, participants).needed` (aufgerundet 80 % von `redTotal` = `redCount` × Teilnehmende, also 240 von 300 bei 12 und 1.000 von 1.250 bei 50), `redTotal` dazu, `startsAt = jetzt + countdownSec · 1000`, `endsAt = startsAt + maxDurationSec · 1000`.
2. Handy, alles lokal (`shared/src/welle.ts`, `web/src/pages/vote/games/phishLauf.ts`): Countdown bis `startsAt`. Der Zeitplan des ganzen Laufs entsteht vorab aus einem Zufallsstartwert (`planeWelle`): Reihenfolge (die ersten zwei rot, grüne möglichst nie direkt hintereinander), Texte, Startzeiten, Flugzeiten, Bahnen. Gleicher Startwert, gleicher Lauf (Tests, Fotos).
   - Meldungen starten nach der Uhr, unabhängig davon, ob die vorige noch im Bild ist. Jede fliegt von einem zufälligen Rand (oben, unten je 30 %, links, rechts je 20 %) zum gegenüberliegenden, leicht gebogen und leicht geneigt; quer zur Flugrichtung bleibt sie ganz im Feld. Beim Start sind 18 px von ihr zu sehen, am Ende ist sie ganz draußen.
   - Geschwindigkeit: `flugMs` gilt für eine waagerechte Überquerung (Feldbreite plus Kartenbreite). Längere Wege (senkrecht, steil schräg) dauern entsprechend länger, höchstens 1,6-fach (`WELLE_DEHNUNG_MAX`). So fliegen alle Meldungen gleich schnell, egal in welchem Winkel; die Geschwindigkeit hängt an der Feldbreite, nicht an festen Pixeln.
   - Bewegung nur über `transform` in einer `requestAnimationFrame`-Schleife; React rendert eine Karte nur beim Erscheinen und Verschwinden. Treffer über `pointerdown` direkt auf der Karte (die Trefferfläche ist rundum 8 bis 10 px größer als die Karte), mehrere Finger gleichzeitig gehen.
   - Rot: Ein Tipp wehrt sie ab, die Zeit seit dem Erscheinen (erstes gemaltes Bild) kommt zur Gesamtzeit. Verlässt sie das Feld ungetroffen, zählt ihre volle Flugzeit und sie gilt als durchgekommen. Rückmeldung: Karte zerplatzt, „+1“, kurze Vibration; bei Durchgekommen leuchtet der Feldrand kurz orange.
   - Grün: fliegt genauso und soll durchgelassen werden. Wer sie wegtippt, bekommt `greenPenaltyMs` Strafe; „Das war Ihr Mandant! +1,0 s“ erscheint über der Kopfzeile, nicht über dem Feld, dazu ein roter Feldrand und Vibration.
   - Kopfzeile: wie viele Meldungen noch kommen, abgewehrt und durchgekommen, eigene Zeit (läuft mit).
   - `prefers-reduced-motion`: Die Karten erscheinen ohne Flug an wechselnden Stellen (6 Zeilen, waagerecht zufällig, nie eine der letzten vier Zeilen, damit sich sichtbare Karten nicht überdecken) im selben Takt und verschwinden nach ihrer Zeit.
   - Tab im Hintergrund: Ein Zeitgeber springt zusätzlich von Frist zu Frist. Was in der Zeit abgelaufen ist, gilt als durchgekommen bzw. durchgelassen.
   - Zwischenstand: etwa alle `sendIntervalMs` bei Änderung `'game:phish' { closed, leaked }` mit den Summen seit Start (keine Zuwächse).
   - Ende des eigenen Laufs: `'game:phishDone' { totalMs, closed, leaked, greenTapped }` mit Bestätigung. Das Handy wiederholt alle 2 s, bis `ok` kommt oder das Spiel vorbei ist. Danach zeigt es „Fertig. Ihre Zeit: 14,2 s“ und wartet.
   - Ist `endsAt` erreicht, bricht das Handy den Lauf ab und schickt nichts mehr.
3. Server: `'game:phish'` und `'game:phishDone'` nur in `game_live` und nur von Geräten aus `participants`. Zwischenstand = `acceptPhishProgress(config, bisher, gemeldet, jetzt − startsAt)`: sinkt nie, `closed + leaked` höchstens `redCount` und höchstens `maxMessagesAt` (so viele Meldungen können nach der Zeit gestartet sein, vor jeder mindestens `gapMinMs × gapEndFactor`). `'game:phishDone'` prüft `checkPhishRun(config, run, jetzt − startsAt)`: nicht `valid` → `{ ok: false, error: 'Ungültiges Ergebnis' }`, sonst wird der Lauf gespeichert (nur der erste gilt, ein zweites Senden bekommt `ok` ohne Änderung) und `closed`/`leaked` des Zwischenstands auf die Werte des Laufs gehoben. Nach Spielende: `{ ok: false, error: 'Das Spiel ist schon ausgewertet' }`.
   - `valid`: ganze Zahlen ≥ 0, `closed + leaked ≤ redCount`, `greenTapped ≤ greenCount`, Reaktionszeit (`totalMs − greenTapped × greenPenaltyMs`) zwischen `leaked × redFlightMinMs` und `(closed + leaked) × redFlightMaxMs × 1,6`.
   - plausibel: mittlere Reaktionszeit der abgewehrten Meldungen mindestens `minAvgReactionMs` (die durchgekommenen werden mit `redFlightMinMs` herausgerechnet, im Zweifel für die Person), und ein vollständiger Lauf kann erst nach `(redCount + greenCount) × gapMinMs × gapEndFactor` fertig sein. Weil jetzt mehrere Meldungen gleichzeitig offen sind, ist die Reaktionszeit je Meldung eher länger als früher; 200 ms im Mittel schafft kein Mensch über einen ganzen Lauf.
4. Ende: wenn alle Geräte aus `participants` ihr Ergebnis gemeldet haben, spätestens bei `endsAt + graceMs`, oder mit `next`. Ergebnis = `phishingResult(scenario, round, participants, eintraege)`:
   - Schild (Team): `value` = Summe der abgewehrten roten Meldungen aller Teilnehmenden. Es hält, wenn `redTotal > 0` und `value >= target`. Alles nicht Abgewehrte zählt als durchgekommen (`missed = redTotal − value`), auch die Meldungen von Geräten, die nichts gemeldet haben. Endtext „Schild gehalten! Nur [Anzahl] Angriffe sind durchgekommen.“ bzw. „Schild gebrochen: [Anzahl] Angriffe sind durchgekommen.“ mit `[Anzahl]` = `missed`.
   - Rangliste (einzeln): nur vollständige Läufe (`closed + leaked = redCount`), die plausibel sind. Kleinste `totalMs` zuerst, Gleichstand: kleinere Spielernummer. Top 3. Ein unplausibler Lauf zählt trotzdem fürs Schild.
5. `MeState.game` = `{ kind: 'phishing', playing, done, closed, leaked, greenTapped, totalMs, ranked, rank }`. `ranked` false heißt „nicht in der Rangliste“ (unvollständig oder unplausibel). Handy in `game_result`: „Ihre Zeit: 14,2 s · Platz 2“ bzw. „Ohne Platzierung“, darunter `result.message`.
6. Beamer in `game_intro`: Alarm mit drei kleinen roten Beispielkarten im Flug und einer grünen, darunter „Rote Meldungen wegtippen“ bzw. „Grüne Nachricht durchlassen“ und die Regel. In `game_live`: Schild mit Füllstand `value / redTotal` und einer Marke bei `target / redTotal` (ab dort hält es), Risse nach `leaked` gemessen an den Meldungen, die durchkommen dürfen (`redTotal − target`), Zeile „x von y fertig“ (`done` von `participants`), Restzeit bis `endsAt`. Im Ergebnis dieselbe Darstellung mit `result.value` und `result.target`.

Regeltext für die Studierenden (`texts.rule`): „Tippen Sie jede rote Meldung weg. Die grüne Nachricht Ihres Mandanten lassen Sie durch.“

### 11.8 Live-Kanal `game` und Zeit

- Während `game_live` sendet der Server `game` (`GameLive`) an alle: beim Start, danach höchstens alle 200 ms (`GAME_LIVE_INTERVAL_MS`) und nur bei Änderung, aber mindestens alle 2 s (`GAME_LIVE_HEARTBEAT_MS`). Neue Verbindungen bekommen sofort den aktuellen Stand. Mit `over: true` meldet er das Ende der Spielzeit, bevor er nach `game_result` wechselt.
- Felder: `index` (Spielrunde), `serverNow`, `startsAt`, `endsAt`, `participants`, `target`, `value`, `leaked`, `done`, `over`. Beim Belege-Marathon sind `leaked` und `done` 0.
- `state` geht in `game_live` nicht bei jedem Tipp, nur bei Phasenwechseln und Beitritten (wie bisher höchstens alle 250 ms). `ControlState` geht in `game_live` höchstens einmal pro Sekunde (`CONTROL_GAME_INTERVAL_MS`). `me` geht beim Spielstart an alle, nach `phishDone` an das Gerät und beim Wechsel nach `game_result` an alle.
- Zeiten sind Serverzeit in ms (`Date.now()` auf dem Server). Jedes Gerät rechnet `versatz = serverNow − Date.now()` beim Empfang (`useGame` liefert `serverOffset`) und vergleicht `Date.now() + versatz` mit `startsAt` und `endsAt`.

### 11.9 Zustand und Bilanz

Zusätze in den Typen (vollständig in Abschnitt 7):

- `Phase`: neu `media`, `resolution`, `game_intro`, `game_live`, `game_result`.
- `RoundView`: `month`, `situation` jetzt `string | null`, `hasMedia`, `hasHints`, `hasResolution`. `round` ist nur in den Phasen einer Abstimmungsrunde gesetzt.
- `PublicState`: `game` (`GameView`, nur in den Spielphasen), `media`, `mediaPlay`, `resolution` (nur in `resolution`, damit die Auflösung vorher nicht auf den Handys liegt).
- `GameView`: `index`, `id`, `number`, `total`, `kind`, `title`, `month`, `texts` (mit eingesetztem Ziel), `config` (für das Handy), `stands`, `participants`, `target`, `redTotal`, `startsAt`, `endsAt`, `serverNow`, `result`. In `game_intro` sind `participants` und `target` Vorschau mit der aktuellen Zahl der Beigetretenen.
- `GameResultView`: `success`, `participants`, `value`, `target`, `redTotal`, `missed`, `top` (höchstens 3 `TopEntry { rank, number, name, value }`), `message`, `effects`.
- `MeState`: `group`, `hint`, `game`.
- `ControlState`: `nextHint`, `players[].group`, `steps` (aus `stepViews`), `stepIndex` (−1 Lobby, `steps.length` Bilanz), `groups`, `media`, `note`, `game`.
- `FinalView`: `ending` jetzt `| null`, dazu `headline`, `games`, `media`.

Wertung der Spiele: `computeTimeline(scenario, votes, games)` und `evaluateFinal(scenario, votes, games)` bekommen zusätzlich je Runde das Spielergebnis (`GameResultView` oder `null`). Der Server gibt für eine Spielrunde das Ergebnis mit, sobald sie in `game_result` steht oder verlassen wurde, außer sie wurde übersprungen. Die Wirkung kommt aus `game.effects` der Datei, wird auf den Stand addiert und auf 0 bis 100 begrenzt. Im Verlauf erscheint sie als eigener Punkt „Spiel 1“ bzw. „Spiel 2“.

Bilanz (`FinalView`):

- `headline`: `headlineFor(scenario, values)`: `{ source: 'Wirtschaftsecho', kpi, title }` mit dem Text der Kennzahl mit dem höchsten Endwert, bei Gleichstand in der Reihenfolge U, P, Z. Der Beamer zeigt sie im Zeitungs-Look wie das Medium `news` (Zeitungsname, Schlagzeile).
- `games`: je Spiel `index`, `number`, `title`, `kind`, `skipped`, `result`, `winner` (Platz 1 oder `null`). Siegerehrung auf dem Beamer: je Spiel Titel, Erfolg („Ziel erreicht“ bzw. „Schild gehalten“), Platz 1 groß mit Nummer und Vorname, Platz 2 und 3 kleiner. Bei Spiel 2 steht die Zeit in Sekunden mit einer Nachkommastelle („8,4 s“).
- `media`: Abschluss-Video, abgespielt über `mediaPlay` wie in 11.4. Läuft es, zeigt der Beamer es bildschirmfüllend, nach „Stopp“ wieder die Bilanz.
- Darunter wie bisher Endstand, Verlauf und „Ihre Abstimmungen“. `ending` ist `null` und wird nicht gezeigt.

### 11.10 Grenzfälle

- **0 Teilnehmende beim Spielstart:** Spiel 1 hat Ziel 30 und ist verfehlt (U −5). Spiel 2 hat `redTotal` 0, das Schild bricht (P −5, Z −5). Das Spiel läuft trotzdem bis `endsAt + graceMs` oder `next`.
- **Verbindung bricht im Spiel ab:** Das Handy spielt lokal weiter. Socket.IO puffert die Meldungen und schickt sie nach der Wiederverbindung. Weil Gesamtstände gemeldet werden, schadet eine verlorene Zwischenmeldung nicht. Was nach `endsAt + graceMs` ankommt, zählt nicht. `phishDone` wiederholt das Handy, bis `ok` kommt.
- **Neuladen der Seite im Spiel:** Spiel 1 macht mit `me.game.taps` weiter. Spiel 2: Das Handy merkt sich den Start seiner Welle im `sessionStorage` (Schlüssel aus Session-Code und Rundenindex). Findet es beim Neuladen einen gestarteten Lauf, startet es keine neue Welle und zeigt „Ihre Welle wurde unterbrochen.“ Die bis dahin gemeldeten Meldungen zählen fürs Schild, in die Rangliste kommt es nicht. Ohne Merker (das Gerät war beim Start nicht verbunden) startet es seine Welle nach einem eigenen kurzen Countdown (`countdownSec`), wenn die ganze Welle (nach Plan, mit längster Dehnung) plus 1 s noch vor `endsAt` passt, sonst zeigt es den Hinweis für Zuschauende.
- **Beitritt während eines Spiels:** Wer in `game_live` oder `game_result` beitritt, bekommt eine Gruppe, spielt aber nicht mit (`me.game.playing = false`). Der Server ignoriert Spielmeldungen von Geräten außerhalb von `participants`. Ziel und `redTotal` ändern sich nicht. In `game_intro` zählt ein Beitritt noch mit.
- **`back` aus `game_result`:** zurück nach `game_intro`. Ergebnis, Spieldaten und Wirkung sind weg, der Punkt „Spiel n“ verschwindet aus dem Verlauf. Das nächste `next` startet das Spiel neu mit neuer Teilnehmerzahl.
- **`back` aus `game_live`:** zurück nach `game_intro`, Timer stoppen, alle Spieldaten weg. Handys brechen ab, sobald `state` nicht mehr `game_live` meldet.
- **`back` in eine Spielrunde hinein** (aus der ersten Phase der Folgerunde): Die Spielrunde steht wieder in `game_result`, das Ergebnis bleibt.
- **`next` während des Countdowns:** beendet das Spiel sofort mit dem Stand 0 (verfehlt bzw. gebrochen). Wer nur abbrechen will, nimmt `back`.
- **`skipRound` in einer Spielphase:** Spieldaten weg, keine Wirkung, kein Punkt, `FinalView.games[i].skipped = true`.
- **Reset während eines Spiels:** Timer stoppen, alle Spieldaten weg, Lobby wie bisher.
- **Neustart des Servers:** Spielstand (Teilnehmende, Zeiten, Stände je Gerät, Läufe, Ergebnis, übersprungen) und die Gruppen werden mit `data/session.json` gespeichert, bei `game_live` höchstens alle 500 ms. Lädt der Server einen Stand in `game_live`, läuft das Spiel mit den gespeicherten Zeiten weiter, solange `endsAt + graceMs` noch nicht vorbei ist: Die Handys verbinden sich neu, spielen lokal weiter und melden ihre Gesamtstände, der Server wertet bei `endsAt + graceMs` aus. Ist die Zeit schon um, wertet er sofort aus. `mediaPlay` wird nicht gespeichert und startet mit `playing: false`.
- **Gespeicherte Stände aus der Zeit vor dem Umbau** passen nicht zum neuen Szenario (andere Rundenzahl). Sie werden wie bisher beiseitegelegt, und eine frische Session startet.
- **Spielmeldungen außerhalb von `game_live`, für eine andere Runde oder ohne Beitritt** ignoriert der Server ohne Antwort; `phishDone` bekommt dann `{ ok: false, error: … }`.

### 11.11 Rechenfunktionen in `shared/src/engine.ts`

| Funktion | Zweck |
|---|---|
| `isVoteRound`, `isGameRound` | Rundentyp |
| `roundPhases(scenario, index, { reaction })` | Phasen einer Runde in Reihenfolge |
| `nextLabel(scenario, ziel)`, `nextHint(ziel)`, `MEDIA_LABELS` | Beschriftung des Weiter-Knopfs |
| `stepViews(scenario)` | `ControlState.steps` |
| `roundNumber`, `scoredRoundCount`, `gameNumber`, `gameCount` | Nummern |
| `computeTimeline(scenario, votes, games)`, `evaluateFinal(scenario, votes, games)` | Wertung, Verlauf, Bilanz |
| `applyEffects`, `gameEffects` | Wirkung, begrenzt auf 0 bis 100 |
| `headlineFor` | Schlagzeile der Bilanz |
| `pickGroup`, `hintFor` | Rollenhinweise |
| `tapTarget`, `acceptTaps`, `rankTap`, `tapResult` | Spiel 1 |
| `shieldTotals`, `shieldHolds`, `maxMessagesAt`, `acceptPhishProgress`, `checkPhishRun`, `rankPhishing`, `phishingResult` | Spiel 2 |
| `planeWelle`, `welleBahn`, `welleRuhig`, `welleDehnung`, `welleMaxMs`, `welleMinAbstand` (in `shared/src/welle.ts`, ohne zod, auch vom Handy eingebunden) | Spiel 2: Zeitplan und Flugbahnen |
| `fillPlaceholders`, `gameTextsWithTarget`, `formatNumberDe` | Texte mit Zahlen |

Konstanten in `protocol.ts`: `HINT_GROUPS` (3), `GAME_LIVE_INTERVAL_MS` (200), `GAME_LIVE_HEARTBEAT_MS` (2000), `CONTROL_GAME_INTERVAL_MS` (1000).

### 11.12 Oberfläche: `useGame`

`useGame` liefert zusätzlich `live` (letzte `GameLive`-Nachricht der laufenden Spielrunde, sonst `null`), `serverOffset` (ms), `media(cmd)` (Moderation), `sendTaps(taps)`, `sendPhish(closed, leaked)` (beide ohne Bestätigung) und `sendPhishDone(run)` (mit Bestätigung). Alles andere bleibt, wie es war.

## 12. Abnahme Version 1

- `npm test` und `npm run typecheck` laufen ohne Fehler.
- `npm start` baut alles und startet den Server auf Port 3200.
- Proberunde und fünf Runden lassen sich mit den Platzhalter-Inhalten bis zur Bilanz durchspielen.
- Anteilige Wertung mit Rundung, eine Runde ohne Stimme, Zurück aus dem Verlauf, Runde überspringen, `practiceRound` an und aus und beide Arten von Reset funktionieren. Das Namensarchiv zeigt Beitritte mehrerer Durchgänge.
- Verzögerte Effekte erscheinen in der richtigen Runde in Pink.
- `/dev` zeigt Control, Beamer und drei Handys auf einem Bildschirm.
