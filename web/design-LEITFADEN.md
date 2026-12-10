# Leitfaden: ein Spiel auf das KPMG-Designsystem umstellen

Stand 03.12.2026, Entwurf. Grundlage ist der KPMG Styleguide (CCM Report-Vorlage, Stand 29.10.2026), übertragen auf eine dunkle Spieloberfläche. Wie alles aussehen soll, zeigt `muster.html` (Einzelbildschirm per Hash, etwa `muster.html#frage`; mit `?animiert` laufen Konfetti und Zähler).

## 1. Dateien in `design/`

| Datei | Inhalt |
|---|---|
| `kpmg-spiele.css` | Schrift, Variablen (alte und neue Namen), alle gemeinsamen Bausteine |
| `fonts/` | Open Sans variabel (wght 300 bis 800, wdth 75 bis 100), latin und latin-ext, Lizenz `OFL-Open-Sans.txt` |
| `icons.js` | eigene Linien-Icons, 24er-Raster, Strich 2; `KPMG_ICONS` und `kpmgIco(name)` |
| `effekte.js` | `KPMGEffekte.konfetti()`, `.zaehler(el, wert)`, `.punkteFlug(el, '+120')` |
| `KPMG-Logo-Weiss.svg` | Logo für die dunkle Bühne, unverändert aus dem Master Artwork |

## 2. Umstellung Schritt für Schritt

1. Spiel nach `spiele/<spiel>/` kopieren. `original/` bleibt unberührt.
2. Im `<head>` vor die eigene `css/styles.css` setzen: `<link rel="stylesheet" href="../../design/kpmg-spiele.css">`. Für Netlify-Builds muss `design/` mitkopiert werden; der Pfad wird im Build-Skript angepasst.
3. In der alten `styles.css` die Zeilen 1 bis 44 löschen. Das ist in allen vier Spielen derselbe Block: Kopfkommentar, `:root`, Reset (`*`, `html,body`, `button`, `svg.i`) und Typografie (`.h1` bis `.stack-l`). Er unterscheidet sich nur in Zeile 2 (Spielname im Kommentar) und Zeile 27 (Liste der `user-select`-Selektoren); beides deckt `kpmg-spiele.css` ab.
4. Danach jede Regel löschen, deren Selektor `kpmg-spiele.css` schon gestaltet. Wortgleich in allen vier Dateien sind diese Gruppen (Fundstellen: Team-Trumpf und BlueCelerate Z. 45 bis 131, 271 bis 362; Quiz Z. 45 bis 140, 261 bis 332, 380 bis 391; Kunden-Memory Z. 45 bis 132, 216 bis 286, 333 bis 344):
   - Bühne: `#app`, `#main`, `#foot`, `.pulse`, `.shake`, `@keyframes enter/pop/shake/pulseRing/glow/optIn/fade/up/zoomIn/comboIn`
   - HUD: `#hud`, `.hrow`, `.av`, `#hAv`, `.hscore`, `.hbtns`, `.ib`, `#hProg`, `.hrow2`, `#hTask`, `.kb #hud`
   - Bausteine: `.btn` mit `.ghost/.ok/.glow`, `.card`, `.chip(s)`, `.tile`, `.alert`, `.slot:not(:empty)`, `.meta`, `.idle`, `.opts`, `.opt`, `.ltr`, `.sel`
   - Rückmeldung: `.fb`, `.verdict`, `.stbadge`, `.vpts`, `.bigpts`, `.fly`, `#cv`, `#fly`, `.rrow`, `.recap`, `.expl`, `.chosen`, `.quote`
   - Overlay: `#intro`/`#tut`, `.tin`, `.tdots`, `.tclose`, `.tbody`, `.thead`, `.tfoot`, `.wtitle`, `.wt-pre`, `.hero`, `.pname`, `.profile`, `.rgrid`, `.rcard`, `.rh`
   - Formulare und Sheet: `input`, `::placeholder`, `.field`, `.lockwrap`, `.lk-*`, `.pwbox`, `#sheet`, `.sh`, `.grab`, `.shead`, `.tabs`, `.lrow`, `.hubcard`, `@media (max-height:780px/680px)` für diese Klassen
   Gleicher Selektor mit anderem Inhalt (etwa `.bigpts` im Quiz): löschen, wenn nur Farbe, Schatten, Radius oder Schrift drinstehen. Steht Layout drin (Position, Größe, Raster), die Regel behalten und nur diese Werte entfernen.
5. Den verbleibenden spielspezifischen Teil nach Abschnitt 4 bereinigen.
6. Icons: die eigene `const ICONS = {...}` ersetzen durch `const ICONS = window.KPMG_ICONS;` und `<script src="../../design/icons.js">` vor das Spielskript setzen. Die Funktion `ico()` des Spiels bleibt. Alle alten Schlüssel (help, vol, mute, undo, x, users, check, refresh, info, alert, target, star, flag, eyeoff, trophy, award, bulb, chat, door, down, pin, user, zap, building, home, lock, shield, checkc, ghost, grid, layers, search) sind enthalten. Neu: weiter, zurueck, xc, uhr, unlock, feier, rangliste, mythos, karten, start, plus, minus.
7. Kopfzeile einsetzen (Abschnitt 5), Prüfliste durchgehen (Abschnitt 8). Pflichtzeilen entfallen (Abschnitt 7).

## 3. Farben und Variablen

Die alten Namen bleiben gültig und zeigen auf Markenfarben. Neuer Code nutzt die sprechenden Namen.

| Alt | Alter Wert | Neu | Neuer Wert |
|---|---|---|---|
| `--blue` | #00338D | `--kpmg-blau` | #00338D |
| `--mid` | #005EB8 | `--cobalt` | #1E49E2 |
| `--light` | #0091DA | `--pacific` | #00B8F5 |
| `--deep` | #001a52 | `--navy` | #0C233C |
| `--cyan` | #27e0ff | `--pacific` | #00B8F5 |
| `--ok` | #3dff8a | `--richtig` | #61D181 |
| `--err` | #ff7a59 | `--falsch` | #F2A4A1 |
| `--gold` | #ffd36b | `--hellblau` | #ACEAFF (kein Gold mehr) |
| `--text2`, `--text3` | Weiß 82 %, 62 % | gleich | Weiß 86 %, 70 % |
| `--surface`, `--surface2` | dunkles Blau 55 %, Weiß 7 % | `--flaeche`, `--flaeche-2` | Weiß 5 %, Weiß 8 % |
| `--line`, `--line2` | Cyan 32 %, Weiß 20 % | `--linie-mittel`, `--linie-fein` | Weiß 22 %, Weiß 14 % |
| `--ok-bg/-line`, `--err-bg/-line` | Neon-Töne | gleich | Richtig/Falsch 12 % und 56 % |
| `--gold-bg/-line`, `--info-bg` | Gold, Cyan | gleich | Hellblau 8 %/40 %, Pacific 10 % |
| `--r-s`, `--r-m`, `--r-l` | 12, 16, 22 px | gleich | 4, 4, 8 px |
| `--t-xs` | 12 px | gleich | 13 px (übrige Größen unverändert) |
| `--font` | Systemschrift | `--schrift` | Open Sans, Arial |
| `--stage` | Radialverlauf | gleich | linear KPMG-Blau oben, Navy unten |
| `--s1` bis `--s6`, `--sat`, `--sab`, `--appw` | | gleich | neu dazu `--s7` 40 px, `--s8` 48 px, `--ziel` 48 px |

Rollen: Cobalt ist die Hauptaktion (Fläche, weiße Schrift). Pacific zeigt Fortschritt, Auswahl und Fokus. Hellblau beschriftet klein auf Dunkel. Purple gibt es nur für Sieg, Finale und Bestwert (`.abzeichen`, `.btn.besonders`). Richtig und Falsch sind die Ampelfarben des Styleguides (Farbton von #4E9A63 und #C8504B), so weit aufgehellt, dass sie auch auf der hellsten Fläche 4,6:1 erreichen. Ein Status steht nie nur als Farbe da, sondern immer mit Wort und Zeichen.

Kontraste, nachgerechnet nach WCAG 2.1. "Fläche 8 %" ist der ungünstigste Fall: 8 % Weiß über KPMG-Blau.

| Text | Hintergrund | Kontrast |
|---|---|---|
| Weiß | KPMG-Blau / Navy / Fläche 8 % | 11,3 / 15,9 / 9,2 |
| `--text2` (Weiß 86 %) | KPMG-Blau / Fläche 8 % | 8,7 / 7,3 |
| `--text3` (Weiß 70 %) | KPMG-Blau / Fläche 8 % / Navy | 6,3 / 5,4 / 8,4 |
| Hellblau | KPMG-Blau / Fläche 8 % / Navy / Info-Fläche | 8,6 / 7,0 / 12,1 / 7,3 |
| Richtig #61D181 | KPMG-Blau / Navy / Fläche 8 % / Richtig-Fläche | 5,9 / 8,3 / 4,8 / 4,8 |
| Falsch #F2A4A1 | KPMG-Blau / Navy / Fläche 8 % / Falsch-Fläche | 5,7 / 8,0 / 4,6 / 4,8 |
| Pacific | KPMG-Blau / Navy / Fläche 8 % | 4,9 / 6,9 / 4,0 |
| Weiß | Cobalt (Knopf) / Purple (Abzeichen) | 6,8 / 7,0 |
| Weiß | Auswahl-, Richtig-, Falsch-Fläche | 9,3 / 9,3 / 9,6 |
| Navy | Pacific / Richtig / Falsch / Hellblau (Marken, Buchstaben) | 6,9 / 8,3 / 8,0 / 12,1 |
| Weiß / Platzhalter (Weiß 60 %) | Eingabefeld | 13,9 / 5,9 |

Pacific als Text nur direkt auf der Bühne oder ab 24 px (dort reicht 3:1), auf Flächen nie klein. Für Flächen und Rahmen (3:1): Fokus Pacific 4,9 bis 6,9; Rahmen von Eingabefeld und Zweitknopf (Weiß 48 %) 4,3 und 3,7 bis 4,7; Fortschritt Pacific 4,9. Der Cobalt-Knopf hebt sich mit 1,7 bis 2,4 nur schwach von der Bühne ab; erkennbar ist er über die weiße Beschriftung (6,8:1).

## 4. Regeln für den spielspezifischen Teil

- Keine Hex-Werte und kein `rgba()` mit eigenen Farben. Fest verdrahtete Töne auf Variablen umstellen: `#0a4cb5` und `#0091DA` werden `--cobalt` oder `--pacific`, `#001a52` und `#0f233d` werden `--navy`, `#fff` wird `--weiss`. Auch Farben im JS (Konfetti, Partikel, Kartenfarben) nur noch über Variablen.
- Radien: 4 px (`--r-s`) für Knöpfe, Karten, Felder, 8 px (`--r-l`) nur für Sheets und große Flächen. `999px`-Pillen werden 4 px. Kreise nur für Avatare und Statusmarken.
- `box-shadow`, `text-shadow`, `filter: drop-shadow` und `blur` als Schmuck entfernen. Trennung über 1-px-Linien (`--linie-fein`) und leichte Tönung (`--flaeche`). Eine zweite Kontur per `box-shadow: inset 0 0 0 1px` ist erlaubt, sie ist eine Linie.
- Strahlenkranz (`repeating-conic-gradient`, `.wrays`, `#intro.tw::before`), Lichtkegel (`.hero::before`), Glühen (`glow`, `pipP`, `slGlow`, `slShine`), Glitzer (`.gl`, `twinkle`) und Verlaufstext (`background-clip:text`) ersatzlos löschen. Verläufe gibt es nur in `--stage`.
- Gold fällt weg: Bonus und Superlike werden Purple (`--besonders`) mit weißer Schrift, "teilweise richtig" wird Hellblau.
- Versalien-Labels (`text-transform:uppercase`, `letter-spacing` über 0) in normale Schreibweise: "SCORE" wird "Punkte", "DEIN SPIELERPROFIL" wird "Dein Spielerprofil".
- Emojis in Texten, Daten und Feedback durch Icons aus `icons.js` ersetzen oder streichen.
- Bewegung: 180 bis 280 ms über `--dauer-kurz`, `--dauer`, `--dauer-lang` und `--ease`. Keine Endlosschleifen außer Ladeanzeigen, kein Überschwingen (`cubic-bezier` mit Werten über 1), kein Drehen beim Einblenden. Wackeln höchstens 4 px.
- Touch-Ziele mindestens 48 px (`--ziel`), Fokusrahmen nicht entfernen, Safe-Area-Abstände (`--sat`, `--sab`) behalten.

## 5. Kopfzeile mit Logo

Die Kopfzeile ist die erste Zeile im HUD und im Overlay. Logo links, 32 px hoch (unter 360 px Breite 28 px), unverändert aus `KPMG-Logo-Weiss.svg`, als `<img>` oder als Inline-SVG mit `class="brand-logo"`. Abstand zum Rand 16 px wie im Styleguide; Schutzraum in Zahlen ist dort noch offen. Rechts wahlweise Spieltitel (`.kopf-titel`), Punktestand oder die `.hbtns`.

```html
<header id="hud">
  <div class="kopf"><img class="brand-logo" src="../../design/KPMG-Logo-Weiss.svg" alt="KPMG"><span class="kopf-titel">FS Solution Quiz</span></div>
  <div class="hrow">...wie bisher...</div>
  <div id="hProg">...</div>
</header>
```

Im Overlay steht `<div class="kopf">` als erstes Kind von `.tin`, vor `.tdots`. Das Logo steht einmal pro Bildschirm, nie im Inhalt und nie unter Konfetti (`effekte.js` spart das HUD aus).

## 6. Erfolgsmomente, Avatare, Jubel-Animationen

- Pro richtiger Antwort: Haken-Marke (`.verdict`), Wort "Richtig", `KPMGEffekte.punkteFlug(el, '+120')` und `KPMGEffekte.zaehler(hudZahl, neu, {von: alt})`. Kein Konfetti.
- Konfetti nur auf dem Ergebnisbildschirm und bei Sieg oder Finale: `KPMGEffekte.konfetti()`. Rechteckige Streifen in Cobalt, Pacific, Hellblau, Purple und Weiß, 90 Stück, 1.800 ms, die letzten 30 % blenden aus. Steuerbar über `--konfetti-farben`, `--konfetti-menge`, `--konfetti-dauer`. Die eigene `confetti()`/`emit()`-Funktion eines Spiels entweder ersetzen oder auf diese Variablen umstellen.
- Punkte-Zähler: 900 ms (`--zaehler-dauer`), ease-out, gleich breite Ziffern, deutsches Zahlenformat (1.240).
- Bei `prefers-reduced-motion` setzt die CSS alle Dauern auf 1 ms, `effekte.js` lässt das Konfetti weg und zeigt Endwerte sofort.
- Avatare (PNG) bleiben. Im HUD als runder Ausschnitt mit 1-px-Rand (`.av`, `#hAv`), auf dem Start ganzfigurig auf der Avatar-Bühne (`.hero`, feine Linie statt Lichtkegel). Kein Glühen, keine Drehung beim Einblenden.
- Jubel-Animationen (`assets/anim/*_win.webp`, `*_loss.webp` im Quiz) bleiben vorerst, ohne `drop-shadow` und ohne Hüpfen, einmal abgespielt, nicht in Schleife. Ob sie zum Ton passen, entscheidet die Durchsicht der umgestellten Fassung (mit dem Auftraggeber klären).

## 7. Keine Pflichttexte

Nach Entscheidung des Auftraggebers vom 03.12.2026 tragen Spiele und Übersicht keinen Vertraulichkeitsvermerk, keinen Copyright-Absatz und keinen KI-Hinweis. Das Logo in der Kopfzeile bleibt (Abschnitt 5).

## 8. Prüfliste vor Abgabe

- [ ] `kpmg-spiele.css` ist eingebunden, Zeilen 1 bis 44 und die doppelten Bausteine sind aus `styles.css` entfernt.
- [ ] `grep -nE "#[0-9a-fA-F]{3,6}|rgba?\(" css/styles.css js/*.js` findet nur noch Werte, die bewusst bleiben (begründet im Kommentar).
- [ ] `grep -nE "box-shadow|text-shadow|drop-shadow|conic-gradient|background-clip:text|uppercase|letter-spacing:\.[1-9]" css/styles.css` ist leer (Ausnahme: `inset 0 0 0 1px`).
- [ ] Keine Radien über 8 px außer Kreisen, keine Emojis, keine Goldtöne.
- [ ] Logo links in der Kopfzeile, weiß, unverändert, einmal pro Bildschirm, frei von Konfetti.
- [ ] Richtig und Falsch immer mit Wort und Zeichen, nie nur Farbe.
- [ ] Touch-Ziele mindestens 48 px; mit Tab sichtbarer Fokus in Pacific.
- [ ] Mit `prefers-reduced-motion` (Chrome DevTools, Rendering) keine Bewegung, Werte sofort sichtbar.
- [ ] Bildschirmfotos mit `node tools/shot.mjs` bei 390 x 844 und 360 x 780: nichts waagerecht abgeschnitten, keine Konsolenfehler.
- [ ] Ohne Netz geprüft: Schrift kommt aus `design/fonts/`, kein CDN.
- [ ] Kein Vertraulichkeitsvermerk, kein Copyright-Absatz, kein KI-Hinweis (Abschnitt 7).
