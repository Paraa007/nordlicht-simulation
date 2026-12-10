# Nordlicht-Simulation: Bauvorgabe für Version 1

Stand 10.12.2026. Grundlage sind das Briefing (`../../BRIEFING_Nordlicht-Simulation.md`) und die Besprechung mit Yannik vom 10.12.2026. Wo beide sich widersprechen, gilt die Besprechung.

## 1. Worum es geht

Live-Abstimmungsspiel für das KPMG-Recruiting-Event am 29.01.2027. Bis zu 50 Studierende pro Durchgang spielen gemeinsam ein KPMG-Team für den erfundenen Mandanten Nordlicht GmbH. Der Workshop läuft zwei- bis dreimal am Tag mit demselben Inhalt, jeder Durchgang ist eine eigene Session.

Drei Ansichten: `/vote` (Handy), `/screen` (Beamer oder Fernseher, 16:9), `/control` (Moderation). Dazu `/dev` als Testseite.

## 2. Entscheidungen aus der Besprechung

- Drei Kennzahlen, Start bei 50: Umsatz, Publicity, Kundenzufriedenheit. Es wird kein Höchstwert kommuniziert. Gezeigt werden Wert und Veränderung zum Start. Intern auf 0 bis 100 begrenzt.
- Fünf Runden plus Proberunde. Pro Runde zwei bis vier Optionen.
- Die Mehrheit entscheidet. Kein Timer, die Moderation schließt von Hand.
- Die Moderation kann das Ergebnis von Hand setzen (Override), eine Runde überspringen und alles zurücksetzen.
- Keine Moderationsnotizen, kein Export, kein Probe/Live-Modus.
- Auf dem Beamer wenige, große Elemente, lesbar aus 15 Metern. Im Mittelpunkt steht ein Diagramm mit dem Verlauf der drei Kennzahlen über die Runden. Kein Laufband, keine Kachelreihe.
- Auf dem Handy nur die Abstimmung. Frage und Optionen stehen dort als Rückfalllösung mit. Keine Einleitung, kein Avatar.
- Beitritt über QR-Code. Session-Code und Passwort stecken im QR-Code. Die Person tippt nur ihren Vornamen ein und sieht danach oben rechts einen Kreis mit ihrem Anfangsbuchstaben. Die Vornamen werden pro Session als Liste gespeichert.
- Jede Session hat einen neuen Code, damit niemand aus dem vorigen Durchgang weiterspielt.
- Schutz: ein einfaches App-Passwort, dazu eine PIN für `/control`.
- Medien-Reaktionen (Anruf, Reel, Newsbreak) sind nicht Teil von Version 1. Vorgesehen ist nur ein einfacher Text-Baustein "Reaktion" pro Option, der später ausgebaut wird.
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
    "bestPath": ["B", "C", "B", "B", "B"],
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
- `final.bestPath` hat einen Eintrag pro gewerteter Runde (ohne Proberunde).
- `final.endings`: Das erste passende Ende gilt, das letzte hat kein `when`. `avgMin` und `avgMax` beziehen sich auf den Durchschnitt der Endwerte (`avg >= avgMin`, `avg < avgMax`). `chose` und `notChose` prüfen einzelne Entscheidungen.

Die Platzhalter-Inhalte kommen aus dem Briefing, Abschnitte 3 und 5.

## 5. Spiellogik

- Eine Entscheidung pro Runde: die Option mit den meisten Stimmen. Bei Gleichstand an der Spitze gibt es keinen Sieger. Dann startet die Moderation eine Stichwahl (nur die gleichauf liegenden Optionen, alle Stimmen neu) oder setzt das Ergebnis von Hand.
- Werte nach einer Runde: Wert davor, plus Effekte der gewählten Option, plus alle verzögerten Effekte, die auf diese Runde zeigen und deren Auslöser tatsächlich gewählt wurde. Danach auf 0 bis 100 begrenzen.
- Die Proberunde wird berechnet und gezeigt, zählt aber nicht: Runde 1 startet wieder bei den Startwerten. Verzögerte Effekte aus der Proberunde gibt es nicht.
- Eine übersprungene Runde hat keine Entscheidung und ändert nichts. Verzögerte Effekte, die auf sie zeigen, verfallen.
- Am Ende: Durchschnitt der drei Endwerte, passendes Ende, Vergleich mit dem besten Pfad.

## 6. Ablauf (Phasen)

`lobby` → pro Runde `intro` → `voting` → `closed` → `revealed` → `reaction` → nächste Runde → `final`.

| Phase | Beamer | Handy | Weiter mit |
|---|---|---|---|
| `lobby` | QR-Code groß, Zahl der Beigetretenen | Vorname eingeben, dann warten | Next |
| `intro` | Rundentitel, Situation, Frage, Optionen | warten | Next |
| `voting` | wie `intro`, dazu Zahl der abgegebenen Stimmen und Live-Balken | Optionen wählen, absenden, bis zum Schließen änderbar | Next schließt |
| `closed` | Balken, Sieger hervorgehoben oder "Gleichstand" | "Danke, schau auf die Leinwand" | Next (nur mit Sieger), Stichwahl oder Override |
| `revealed` | Diagramm rückt eine Runde weiter, Veränderungen pro Kennzahl, verzögerte Effekte in Pink mit Verweis auf die frühere Entscheidung | Ergebnis der Runde | Next |
| `reaction` | Text-Baustein der gewählten Option. Fehlt er, wird die Phase übersprungen. | wie `revealed` | Next |
| `final` | Endstand, Verlauf, Ende (Titel und Text), Vergleich mit dem besten Pfad | "Danke fürs Mitspielen" | Reset |

Aktionen der Moderation: `next`, `back` (eine Phase zurück, ohne Stimmen zu löschen), `override` (Option festlegen, möglich in `voting` und `closed`, führt nach `closed` mit diesem Sieger), `runoff` (nur in `closed` bei Gleichstand, führt nach `voting`), `skipRound` (springt zum `intro` der nächsten Runde, nach der letzten zu `final`), `reset` (neue Session mit neuem Code, alle Stimmen und Beitritte weg).

## 7. Protokoll

Diese Typen stehen wörtlich in `shared/src/protocol.ts`. Server und Oberfläche benutzen nur sie.

```ts
export type OptionKey = 'A' | 'B' | 'C' | 'D';
export type Phase = 'lobby' | 'intro' | 'voting' | 'closed' | 'revealed' | 'reaction' | 'final';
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
  allowed: OptionKey[];                            // wählbare Optionen (bei Stichwahl eingeschränkt)
  runoff: boolean;
  winner: OptionKey | null;                        // ab closed, falls eindeutig oder per Override
  tie: OptionKey[] | null;                         // ab closed bei Gleichstand
  overridden: boolean;
}
export interface DelayedHit { fromRoundTitle: string; fromOption: OptionKey; fromLabel: string; text: string; effects: Effects }
export interface RevealView { option: OptionKey; label: string; effects: Effects; delayed: DelayedHit[]; before: Effects; after: Effects }
export interface ReactionView { type: ReactionType; source?: string; title: string; text: string }
export interface HistoryPoint { label: string; practice: boolean; values: Effects }   // erster Punkt: label "Start"
export interface FinalView {
  values: Effects; average: number;
  ending: { title: string; text: string };
  path: (OptionKey | null)[];        // gewählter Pfad, gewertete Runden
  bestPath: OptionKey[];
  bestValues: Effects;
}
export interface PublicState {
  sessionCode: string;
  title: string; client: string;
  phase: Phase;
  playerCount: number;
  round: RoundView | null;           // null in lobby und final
  votes: VoteView | null;            // ab voting
  kpis: KpiView[];                   // aktueller Stand (in der Proberunde der Probe-Stand)
  history: HistoryPoint[];           // Punkte für das Diagramm bis zur zuletzt aufgelösten Runde
  reveal: RevealView | null;         // in revealed und reaction
  reaction: ReactionView | null;     // in reaction
  final: FinalView | null;           // in final
}
export interface MeState { joined: boolean; name: string | null; number: number | null; vote: OptionKey | null }
export interface ControlState { canNext: boolean; canBack: boolean; canRunoff: boolean; canOverride: boolean; canSkip: boolean; nextLabel: string; counts: Partial<Record<OptionKey, number>>; players: { number: number; name: string }[] }
export type ControlAction =
  | { type: 'next' } | { type: 'back' } | { type: 'runoff' } | { type: 'skipRound' } | { type: 'reset' }
  | { type: 'override'; option: OptionKey };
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

`votes.counts` ist für alle sichtbar in `voting` (Live-Balken) und danach. `ControlState.counts` ist immer gefüllt.

HTTP: `GET /api/info` liefert `{ joinUrl, sessionCode, devTools }` und verlangt das Passwort im Header `x-app-key`. `joinUrl` ist `<Basis>/vote?s=<Code>#k=<Passwort>`.

## 8. Geräte und Zugang

- Die Oberfläche liest `#k=…` aus der Adresse, legt das Passwort im `localStorage` ab und entfernt es aus der Adresszeile. Fehlt es, erscheint ein kleines Passwortfeld.
- Geräte-Kennung: zufällige UUID im `localStorage` unter `nl_device`. Mit `?dev=<n>` in der Adresse heißt der Schlüssel `nl_device_<n>` und wird im `sessionStorage` gehalten, damit mehrere Test-Handys in einem Browser als verschiedene Geräte zählen.
- Eine Stimme pro Gerät und Runde, bis zum Schließen änderbar.
- Höchstens 150 Geräte pro Session.
- Die PIN für `/control` bleibt im `sessionStorage`, damit ein Neuladen nicht aussperrt.

## 9. Zustand und Last

- Der Zustand liegt im Arbeitsspeicher. Bei jedem Phasenwechsel und spätestens 500 ms nach einer Stimme wird er nach `data/session.json` geschrieben (atomar über eine temporäre Datei). Beim Start wird er wieder geladen.
- Die Vornamen stehen zusätzlich in `data/teilnehmende-<Code>.json`.
- `state` geht bei Phasenwechseln sofort an alle, bei Stimmen höchstens alle 250 ms.
- Ausgelegt und getestet für 50 Geräte gleichzeitig, Luft bis 150.

## 10. Aussehen

- Designsystem der Event-Spiele: `web/public/design/kpmg-spiele.css` mit Farbvariablen, Schrift Open Sans (lokal eingebunden, Rückfall Arial), Logos `KPMG-Logo-Weiss.svg` und `KPMG-Logo-Blau.svg`. Der Leitfaden dazu liegt in `web/design-LEITFADEN.md` und wird nicht ausgeliefert. Farben nur über die Variablen.
- Warnfarbe für verzögerte Effekte: Pink `#FD349C`.
- Kennzahlen-Farben im Diagramm: Umsatz `#00B8F5`, Publicity `#ACEAFF`, Kundenzufriedenheit Weiß `#FFFFFF` (Lila ist auf dunklem Grund zu schwach). Jede Linie trägt am Ende ihren Namen und Wert als Beschriftung, damit sie nicht nur über die Farbe unterscheidbar ist.
- Jede Ansicht zeigt oben links das weiße KPMG-Logo und unten "Powered by AI Center of Excellence".
- Beamer: Schrift mindestens 28 px bei 1920 × 1080, Überschriften deutlich größer, höchstens drei Blöcke gleichzeitig.
- Handy: Tippflächen mindestens 56 px hoch, alles ohne Scrollen bedienbar, Kreis mit Anfangsbuchstabe oben rechts.
- Texte auf Deutsch, Anrede "ihr".
- Keine Browser-Dialoge (`alert`, `confirm`, `prompt`). Rückfragen stehen in der Oberfläche.

## 11. Abnahme Version 1

- `npm test` und `npm run typecheck` laufen ohne Fehler.
- `npm start` baut alles und startet den Server auf Port 3200.
- Proberunde und fünf Runden lassen sich mit den Platzhalter-Inhalten bis zur Bilanz durchspielen.
- Gleichstand, Stichwahl, Override, Runde überspringen und Reset funktionieren.
- Verzögerte Effekte erscheinen in der richtigen Runde in Pink.
- `/dev` zeigt Control, Beamer und drei Handys auf einem Bildschirm.
