# Nordlicht-Simulation

Live-Abstimmungsspiel für das KPMG-Recruiting-Event. Bis zu 50 Studierende spielen auf dem Handy ein Beraterteam für den erfundenen Mandanten Nordlicht GmbH. Sie stimmen über fünf Runden ab (eine Proberunde davor lässt sich mit `"practiceRound": true` in `content/scenario.json` einschalten, zurzeit ist sie aus). Jede Stimme zählt anteilig, es gibt keinen Gewinner. Der Beamer zeigt Frage und Optionen mit Live-Balken in Prozent und nach jeder Runde das Ergebnis neben dem Verlauf von Umsatz, Publicity und Kundenzufriedenheit. Die Moderation steuert den Ablauf von Hand.

Verbindlich ist `docs/SPEZIFIKATION.md`. Dort stehen Spielregeln, Phasen, Protokoll und Aussehen.

## Starten

Voraussetzung ist Node.js 20.11 oder neuer.

```
cp .env.example .env     # CONTROL_PIN und APP_PASSWORD eintragen
npm install
npm start                # baut Oberfläche und Server, startet auf Port 3200
```

`npm run dev` startet den Server und Vite (Port 5273) mit Neuladen bei Änderungen. In `.env` legt `PUBLIC_BASE_URL` die Adresse im QR-Code fest, wenn die automatisch ermittelte nicht passt. `DEV_TOOLS=1` schaltet die Testseite frei, am Event bleibt der Wert auf 0.

Beim Start zeigt die Konsole die Adressen im lokalen Netz. Der Spielstand liegt in `data/session.json` und überlebt einen Neustart. Bei jedem Reset legt der Server die Namensliste des endenden Durchgangs als CSV in `data/namenslisten/` ab.

## Adressen

| Adresse | Wer | Zugang |
|---|---|---|
| `/screen` | Beamer, 16:9 | Passwort einmal über `/screen#k=<Passwort>` oder das Passwortfeld |
| `/vote` | Handys | QR-Code auf dem Beamer, darin stecken Session-Code und Passwort. Ohne QR-Code reicht der Session-Code, von Hand eingegeben |
| `/control` | Moderation | Passwort wie oben, dazu die PIN |
| `/dev` | Tests | nur mit `DEV_TOOLS=1`; Steuerung, Beamer und bis zu sechs Handys auf einer Seite |

`/` leitet auf `/screen` weiter.

## Inhalte ändern

Alle Texte, Optionen, Effekte, verzögerten Folgen und Enden stehen in `content/scenario.json`. Der Aufbau ist in der Spezifikation, Abschnitt 4, beschrieben. Nach dem Speichern liest der Server die Datei beim nächsten Reset in `/control` neu ein. Ist sie fehlerhaft, startet die neue Session mit dem bisherigen Inhalt und `/control` zeigt die Fehlermeldung an.

`npm run katalog` erzeugt aus `content/scenario.json` den Fragenkatalog mit allen Runden, Optionen und Punkten: `docs/katalog/Fragenkatalog.html` und daraus mit Headless-Chrome `docs/katalog/Fragenkatalog Nordlicht.pdf` (A4, höchstens drei Seiten).
Nach jeder Änderung an den Inhalten neu ausführen. Das PDF steht nicht im Git, den Chrome-Pfad überschreibt bei Bedarf `CHROME=<pfad>`.

## Prüfen

```
npm run typecheck
npm test
node scripts/durchlauf.mjs [http://localhost:3200]
```

`scripts/durchlauf.mjs` spielt gegen einen laufenden Server ein ganzes Spiel mit 12 Spielern durch und prüft nach jedem Schritt den Zustand: anteilige Wertung mit Rundung (7/3/2, 6 zu 6), eine Runde ohne Stimme, Zurück aus dem Verlauf, Spätfolgen mit Anteil in Runde 3 und 4, die abgelehnte frühere Aktion `override`, die Proberunde je nach `practiceRound`, geänderte Stimme, Neuverbindung, übersprungene Runde, ein Gerät mit altem Session-Code, das Namensarchiv und einen Reset ohne neuen Code. PIN und Passwort liest das Skript aus `.env`. Achtung: Es setzt die laufende Session zurück und schreibt Testnamen ins Namensarchiv. Vor dem ersten Workshop leert die Moderation das Archiv mit der Aktion `clearParticipants`.

Mit `--halt=<Zustand>` bleibt das Skript stehen und hält die Verbindungen offen, zum Beispiel für Bildschirmfotos. Mögliche Zustände: `lobby`, `intro`, `voting`, `probe` (nur mit Proberunde), `revealed`, `folge`, `final`. Beenden mit Strg+C.

## Was Version 1 nicht kann

Reaktionen gibt es nur als Text-Baustein, und sie sind im Ablauf ausgeschaltet (`"showReactions": false` in `content/scenario.json`, mit `true` erscheinen sie nach dem Verlauf jeder Runde). Anrufe, Reels und Eilmeldungen als echte Medien kommen später. Es gibt keinen Timer, die Moderation schließt jede Abstimmung von Hand. Moderationsnotizen, Export und ein getrennter Probemodus fehlen ebenfalls.

## Aufbau

`shared/` enthält Typen, Schema und Spiellogik, `server/` Fastify und Socket.IO, `web/` die Oberfläche mit React und Vite. Das Designsystem der Event-Spiele liegt in `web/public/design/`, sein Leitfaden in `web/design-LEITFADEN.md`, damit er nicht öffentlich ausgeliefert wird.

Das Projekt ist ein einziges npm-Paket im Wurzelordner, ohne Workspaces. Alle Abhängigkeiten stehen in der `package.json` im Wurzelordner, die `package.json` in `shared/`, `server/` und `web/` legen nur `"type": "module"` fest. Der Import `@nordlicht/shared` zeigt direkt auf `shared/src/index.ts`: für TypeScript und tsx über `paths` in `tsconfig.base.json`, für Vite und Vitest über einen Alias, für den Server-Build über `server/build.mjs`. So legt `npm ci` in `node_modules` keine Verknüpfungen auf Projektordner an.
