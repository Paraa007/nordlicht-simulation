# Nordlicht-Simulation

Live-Abstimmungsspiel für das KPMG-Recruiting-Event, Titel „Mission Nordlicht“. Bis zu 50 Studierende spielen auf dem Handy ein Beraterteam für den erfundenen Mandanten Nordlicht Reisen. Nach einer Proberunde stimmen sie über fünf Runden ab und spielen zwischendurch zwei kurze Handyspiele. Jede Stimme zählt anteilig, es gibt keinen Gewinner. Der Beamer zeigt zu jeder Runde ein Medium (Teams-Nachricht, Zeitung, Anruf, Video), dann Frage und Optionen mit Live-Balken und danach den Verlauf von Umsatz, Publicity und Kundenzufriedenheit. Die Moderation steuert alles von Hand.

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

## Ablauf

Eine Abstimmungsrunde hat bis zu fünf Schritte: Medium, Szenario, Frage (öffnet zugleich die Abstimmung), Verlauf und Auflösung. Schritte ohne Inhalt fallen weg, die Proberunde beginnt zum Beispiel direkt mit der Frage nach dem Medium. Der Weiter-Knopf in `/control` sagt jeweils, was der nächste Klick zeigt, etwa „Video zeigen“ oder „Auflösung zeigen“. In Runde 3 und 5 bekommt jedes Handy einen von drei Rollenhinweisen. Der Server teilt die Gruppen beim Beitritt gleichmäßig zu.

Die Spiele laufen in drei Schritten: Ankündigung, Spiel mit Countdown 3, 2, 1, Ergebnis. Im Belege-Marathon tippen alle 20 Sekunden lang so oft sie können. Das Ziel sind 30 Haken pro Person, gezählt beim Start. In der Phishing-Welle fliegen auf jedem Handy rund 20 Sekunden lang kleine Meldungen quer über das Feld, 25 rote und 5 grüne. Rote tippt man weg, die grüne Nachricht des Mandanten lässt man durch. Das Schild hält, wenn der Raum zusammen 80 Prozent der roten Meldungen abwehrt. Anzahl, Takt, Flugzeit und Kartengröße stehen in `content/scenario.json` und lassen sich dort nachstellen (Felder in `docs/SPEZIFIKATION.md`, Abschnitt 11.7). Erfolg oder Misserfolg ändert die Kennzahlen und gibt einen eigenen Punkt im Verlauf. Die Bilanz zeigt am Ende eine Schlagzeile, die Sieger:innen beider Spiele und das Abschluss-Video.

Das Spiel 1 endet von selbst nach der Spielzeit, das Spiel 2, sobald alle fertig sind, spätestens nach 60 Sekunden. „Spiel beenden“ in `/control` wertet sofort aus, „Zurück“ verwirft das Spiel, und es kann neu starten.

## Medien

Ton- und Videodateien kommen in den Ordner `content/media/`. In `content/scenario.json` steht beim Medium nur der Dateiname, zum Beispiel `"src": "r1-ceo.mp4"`. Der Server liefert sie unter `/media/<Datei>` aus. Fehlt die Datei oder das Feld `src`, zeigt der Beamer einen Platzhalter mit dem Skript als Text. Abgespielt wird nur, wenn die Moderation auf „Abspielen“ drückt.

Der Ton kommt aus dem Rechner, an dem der Beamer hängt. Vor dem Event deshalb den Ton am Beamer-Rechner einschalten, die Lautstärke prüfen und `/screen` einmal anklicken, sonst blockiert der Browser die Wiedergabe. Die Handys spielen keine Mediendateien ab.

## Inhalte ändern

Alle Texte, Optionen, Punkte, Medien, Hinweise, Auflösungen und Spiele stehen in `content/scenario.json`. Der Aufbau steht in der Spezifikation, Abschnitte 4 und 11.3. Nach dem Speichern liest der Server die Datei beim nächsten Reset in `/control` neu ein. Ist sie fehlerhaft, startet die neue Session mit dem bisherigen Inhalt und `/control` zeigt die Fehlermeldung an.

Eine Runde lässt sich mit `"enabled": false` abschalten, sie bleibt dann als Inhalt in der Datei. So ist zurzeit R5 „Projektende“ aus. Zum Einschalten bei dieser Runde `"enabled": true` setzen oder die Zeile löschen und einen Reset machen. Die Rundennummern auf dem Beamer zählen dann bis 6. Die Proberunde schaltet `"practiceRound"` ein und aus.

`npm run katalog` erzeugt aus `content/scenario.json` den Fragenkatalog mit allen Runden, Medien, Antworten, Punkten, Auflösungen, Hinweisen, beiden Spielen und den Schlagzeilen: `docs/katalog/Fragenkatalog.html` und daraus mit Headless-Chrome `docs/katalog/Fragenkatalog Nordlicht.pdf`. Nach jeder Änderung an den Inhalten neu ausführen. Das PDF steht nicht im Git, den Chrome-Pfad überschreibt bei Bedarf `CHROME=<pfad>`.

## Prüfen

```
npm run typecheck
npm test
node scripts/durchlauf.mjs [http://localhost:3200]
```

`scripts/durchlauf.mjs` spielt gegen einen laufenden Server eine ganze Mission mit 12 Handys durch, beide Spiele eingeschlossen, und prüft nach jedem Schritt den Zustand. Die erwarteten Wirkungen rechnet es selbst aus `content/scenario.json` nach. Es dauert etwa 40 Sekunden, weil Spiel 1 die volle Spielzeit läuft. PIN und Passwort nimmt es aus den Umgebungsvariablen `APP_PASSWORD` und `CONTROL_PIN`, sonst aus `.env`. Achtung: Es setzt die laufende Session zurück und schreibt Testnamen ins Namensarchiv. Vor dem ersten Workshop leert die Moderation das Archiv mit „Namensliste leeren“.

Mit `--halt=<Zustand>` bleibt das Skript stehen und hält die Verbindungen offen, zum Beispiel für Bildschirmfotos. Mögliche Zustände: `lobby`, `media`, `intro`, `voting`, `revealed`, `resolution`, `spiel1`, `spiel2`, `final`. Beenden mit Strg+C.

Für einen Testserver neben dem laufenden setzen `PORT`, `DATA_DIR` (eigener Datenordner) und `WEB_DIST` (eigene gebaute Oberfläche) die Werte aus `.env` außer Kraft.

## Auslieferung

`npm run build` legt zu JS, CSS, HTML und SVG der Oberfläche fertig gepackte `.gz`-Dateien ab. Der Server schickt sie an jeden Browser, der gzip versteht. Ein Handy lädt dadurch etwa ein Drittel der Datenmenge. `node server/build.mjs --gzip <Ordner>` packt nur einen Ordner, ohne den Server zu bauen.

## Aufbau

`shared/` enthält Typen, Schema und Spiellogik, `server/` Fastify und Socket.IO, `web/` die Oberfläche mit React und Vite. Das Designsystem der Event-Spiele liegt in `web/public/design/`, sein Leitfaden in `web/design-LEITFADEN.md`, damit er nicht öffentlich ausgeliefert wird.

Das Projekt ist ein einziges npm-Paket im Wurzelordner, ohne Workspaces. Alle Abhängigkeiten stehen in der `package.json` im Wurzelordner, die `package.json` in `shared/`, `server/` und `web/` legen nur `"type": "module"` fest. Der Import `@nordlicht/shared` zeigt direkt auf `shared/src/index.ts`: für TypeScript und tsx über `paths` in `tsconfig.base.json`, für Vite und Vitest über einen Alias, für den Server-Build über `server/build.mjs`. So legt `npm ci` in `node_modules` keine Verknüpfungen auf Projektordner an.
