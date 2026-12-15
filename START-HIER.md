# Start hier: Nordlicht-Simulation auf einem neuen Rechner

Diese Datei richtet sich an die Person am zweiten Rechner und an den KI-Assistenten, der dort hilft. Wer sie Schritt für Schritt abarbeitet, hat am Ende das Spiel lokal laufen.

Im Repository liegt nur der Quellcode. Die Abhängigkeiten werden auf dem Rechner selbst installiert, in den Projektordner, nichts global.

## Auftrag an den Assistenten

1. Prüfe die Voraussetzungen und richte das Projekt nach „Erstes Einrichten" ein.
2. Installiere nichts global. Alles bleibt im Projektordner.
3. Ändere keinen Quellcode, committe nichts und pushe nichts. Der Code wird an anderer Stelle gepflegt und kommt per `git pull`.
4. Lege PIN und Passwort nur in der Datei `.env` ab. Schreibe sie in keine andere Datei.
5. Starte am Ende den Server und nenne die Adressen aus dem Abschnitt „Benutzen".
6. Wenn ein Schritt scheitert, sieh unter „Wenn etwas hakt" nach und nenne die genaue Fehlermeldung.

## Voraussetzungen

- Git
- Node.js 20.11 oder neuer (`node -v` zeigt die Version)
- Ein aktueller Browser

## Erstes Einrichten

Den Ordner nicht in OneDrive, Dropbox oder einen anderen Cloud-Ordner legen. Der Abgleich sperrt Dateien während der Installation und lädt tausende kleine Dateien hoch. Ein lokaler Ordner wie `C:\Users\<Name>\dev` oder `~/dev` ist richtig.

```
git clone <Adresse des Repositorys> nordlicht
cd nordlicht
npm ci
```

`npm ci` lädt die Abhängigkeiten in den Ordner `node_modules` im Projekt. Das dauert ein bis zwei Minuten.

Danach die Einstellungen anlegen. Unter macOS und Linux:

```
cp .env.example .env
```

Unter Windows:

```
copy .env.example .env
```

In `.env` zwei Werte eintragen:

- `CONTROL_PIN`: eine eigene PIN für die Moderation, mindestens 4 Ziffern
- `APP_PASSWORD`: ein eigenes Passwort für die App, 6 bis 64 Zeichen

Zum Ausprobieren kann zusätzlich `DEV_TOOLS=1` gesetzt werden. Am Event bleibt der Wert auf 0.

Dann starten:

```
npm start
```

Der Befehl baut Oberfläche und Server und startet auf Port 3200. Die Konsole zeigt die Adressen im lokalen Netz.

## Benutzen

| Adresse | Wofür |
|---|---|
| `http://localhost:3200/screen#k=<Passwort>` | Beamer. Das Passwort hinter `#k=` nur beim ersten Aufruf nötig. |
| `http://localhost:3200/control` | Moderation. Fragt nach der PIN. |
| `http://localhost:3200/vote?s=<Code>&dev=1` | Ein Handy zum Testen im Browser. Der Code steht auf dem Beamer. Mit `dev=2`, `dev=3` weitere Handys. |

Ablauf einer Runde in der Moderation: Zuerst zeigt der Beamer das Medium der Runde, etwa eine Teams-Nachricht oder ein Video („Abspielen“ startet Ton und Video). Dann folgen das Szenario und mit „Frage zeigen“ Frage und Antworten, das öffnet zugleich die Abstimmung. Nach „Abstimmung schließen“ zeigt der Beamer den Verlauf, danach die Auflösung. Der Weiter-Knopf nennt immer, was als Nächstes kommt. Zwei Runden sind Handyspiele: „Spiel starten“ zählt 3, 2, 1 herunter, danach spielen alle auf dem Handy, und das Ergebnis erscheint von selbst.

Ton und Videos kommen aus dem Rechner am Beamer. Dort den Ton einschalten und `/screen` einmal anklicken, damit der Browser abspielen darf. Die Dateien liegen in `content/media/`, Einzelheiten im `README.md`.

Echte Handys im selben WLAN scannen den QR-Code auf dem Beamer.

Fragen, Antworten, Punkte, Medien und Spiele stehen in `content/scenario.json`. Eine Runde mit `"enabled": false` ist abgeschaltet, zurzeit R5 „Projektende“. Mehr dazu im `README.md`.

## Aktualisieren

In den nächsten Tagen und Wochen kommen immer wieder neue Stände. So holen Sie sie:

```
git pull
npm ci
npm start
```

Vorher den laufenden Server mit Strg+C beenden. Die Datei `.env` und der Ordner `data` mit Spielstand und Namensliste bleiben dabei erhalten, sie stehen nicht im Git.

Meldet `git pull` einen Konflikt, wurde lokal etwas am Code geändert. Dann die lokalen Änderungen sichern oder verwerfen und erneut ziehen. Am einfachsten ist es, am Code auf diesem Rechner nichts zu ändern.

## Wenn etwas hakt

- **`npm ci` druckt nur seine Hilfe aus oder findet keine `package-lock.json`:** Das Terminal steht im falschen Ordner. Erst mit `cd` in den geklonten Ordner wechseln, in dem `package.json` liegt.
- **Der Projektordner liegt in OneDrive:** Außerhalb davon neu klonen, siehe „Erstes Einrichten".
- **`node -v` zeigt eine Version unter 20.11:** Node.js aktualisieren.
- **`npm ci` bricht mit einem Netzwerkfehler ab:** Das Firmennetz blockiert vermutlich den Zugriff auf `registry.npmjs.org`. Proxy-Einstellungen prüfen oder ein anderes Netz nehmen.
- **`npm ci` bricht mit `EPERM: operation not permitted` ab:** Die Umgebung, in der der Assistent Befehle ausführt, ist eingeschränkt. Den Befehl selbst in einem normalen Terminal außerhalb der Sandbox des Assistenten ausführen, im Projektordner.
- **Der Server meldet, dass `CONTROL_PIN` oder `APP_PASSWORD` fehlt:** `.env` fehlt oder ist unvollständig.
- **Port 3200 ist belegt:** In `.env` einen anderen Wert für `PORT` eintragen und die Adressen entsprechend anpassen.
- **Der Beamer zeigt ein Passwortfeld:** Das Passwort aus `.env` eingeben oder die Adresse mit `#k=<Passwort>` aufrufen.
- **Ein Handy meldet „Dieser Durchgang ist vorbei":** Es hat einen alten Session-Code. Den QR-Code neu scannen oder den Code in der Adresse anpassen.
- **Ein Video oder Anruf bleibt stumm:** Ton am Beamer-Rechner prüfen und `/screen` einmal anklicken. Fehlt die Datei in `content/media/`, zeigt der Beamer das Skript als Text.
