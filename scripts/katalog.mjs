#!/usr/bin/env node
// Erzeugt den Fragenkatalog aus content/scenario.json: erst docs/katalog/Fragenkatalog.html (A4 hoch),
// dann mit Headless-Chrome docs/katalog/Fragenkatalog Nordlicht.pdf.
//
//   npm run katalog            (oder: node scripts/katalog.mjs)
//
// Ohne neue Abhängigkeiten. Schriften und Logo kommen relativ aus web/public/design/, nichts aus dem Netz.
// Chrome-Pfad lässt sich mit CHROME=<pfad> überschreiben. Das Chrome-Profil liegt unter .vorschau/.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const outDir = resolve(root, 'docs/katalog');
const htmlPath = resolve(outDir, 'Fragenkatalog.html');
const pdfPath = resolve(outDir, 'Fragenkatalog Nordlicht.pdf');
const design = '../../web/public/design'; // relativ zu docs/katalog/
const chromePath = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const profil = resolve(root, '.vorschau/katalog-chrome-profil');

// ---------- Inhalt lesen und grob prüfen (das volle Schema prüft der Server) ----------
const scenario = JSON.parse(readFileSync(resolve(root, 'content/scenario.json'), 'utf8'));
const kpis = scenario.kpis;
const rounds = scenario.rounds;
const endings = scenario.final?.endings ?? [];
const kpiKeys = new Set(kpis.map((k) => k.key));
for (const r of rounds) {
  for (const o of r.options) {
    for (const k of Object.keys(o.effects ?? {})) {
      if (!kpiKeys.has(k)) throw new Error(`Runde ${r.id}, Option ${o.key}: unbekannte Kennzahl ${k}`);
    }
  }
}

// Farben für den Druck. In der App stehen Pacific, aufgehelltes Purple und Weiß auf dunkler Bühne;
// auf Weiß sind die zu schwach. Deshalb hier Cobalt, Purple und Navy (alle über 4,5:1 auf Weiß).
const kpiFarben = ['#1E49E2', '#7213EA', '#0C233C', '#00338D'];
const kpiFarbe = new Map(kpis.map((k, i) => [k.key, kpiFarben[i % kpiFarben.length]]));
const kpiLabel = new Map(kpis.map((k) => [k.key, k.label]));

// ---------- Hilfen ----------
const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const MINUS = '−';
const zahl = (v) => (v > 0 ? `+${v}` : v < 0 ? `${MINUS}${Math.abs(v)}` : '±0');
const klasse = (v) => (v > 0 ? 'plus' : v < 0 ? 'minus' : 'null');
const wert = (effects, key) => effects?.[key] ?? 0;
const rundenName = (id) => {
  const r = rounds.find((x) => x.id === id);
  return r?.practice ? 'Proberunde' : `Runde ${id}`;
};
// "Kundenzufriedenheit −10, Publicity −20": nur Kennzahlen, die die Folge wirklich ändert, in der Reihenfolge der kpis
const effektText = (effects) =>
  kpis
    .filter((k) => effects?.[k.key] !== undefined && effects[k.key] !== 0)
    .map((k) => `${esc(k.label)} <span class="${klasse(effects[k.key])}">${zahl(effects[k.key])}</span>`)
    .join(', ') || 'keine Änderung';
// Lange Kennzahlnamen dürfen im Tabellenkopf umbrechen
const kopfLabel = (label) => esc(label).replace('zufriedenheit', '&shy;zufriedenheit');
const zahlwort = (n) => ['null', 'eine', 'zwei', 'drei', 'vier', 'fünf', 'sechs'][n] ?? String(n);
const stand = new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const startwerte = [...new Set(kpis.map((k) => k.start))];
const scored = rounds.filter((r) => !r.practice);
const probe = rounds.find((r) => r.practice);

// Spätfolgen, die in einer Runde ankommen
const eingehend = new Map();
for (const r of rounds) {
  for (const o of r.options) {
    for (const d of o.delayed ?? []) {
      if (!eingehend.has(d.round)) eingehend.set(d.round, []);
      eingehend.get(d.round).push({ von: r, option: o, folge: d });
    }
  }
}

// ---------- Logo für den Seitenkopf ab Seite 2 (Datei unverändert, nur in einen Rahmen fester Größe gesetzt) ----------
const logoSvg = readFileSync(resolve(root, 'web/public/design/KPMG-Logo-Blau.svg'), 'utf8');
const viewBox = logoSvg.match(/viewBox="([^"]+)"/)[1];
const [, , vbW, vbH] = viewBox.split(/\s+/).map(Number);
const logoInhalt = logoSvg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
const logoHoeheMm = 10.58; // 40 px
const logoBreiteMm = +((logoHoeheMm * vbW) / vbH).toFixed(2);
const logoKopf =
  `<svg xmlns="http://www.w3.org/2000/svg" width="${logoBreiteMm}mm" height="${logoHoeheMm}mm" viewBox="${viewBox}" fill="#00338D">` +
  `${logoInhalt}</svg>`;
const logoKopfUrl = `data:image/svg+xml,${encodeURIComponent(logoKopf).replace(/'/g, '%27')}`;

// ---------- Bausteine ----------
const wertZelle = (r, o, k) => {
  const v = wert(o.effects, k.key);
  return `<td class="num ${klasse(v)}" data-r="${r.id}" data-o="${o.key}" data-k="${k.key}" data-v="${v}">${zahl(v)}</td>`;
};

const folgeKurz = (o) =>
  (o.delayed ?? []).map((d) => `${rundenName(d.round)}: ${effektText(d.effects)}`).join('<br>') ||
  '<span class="leer">keine</span>';

const uebersichtZeilen = rounds
  .map((r) => {
    const kopf = r.practice
      ? `<b>${esc(r.title)}</b><span class="zusatz">zählt nicht</span>`
      : `<b>Runde ${r.id}</b><span class="zusatz">${esc(r.title)}</span>`;
    const zeilen = r.options
      .map(
        (o, i) =>
          `<tr>${i === 0 ? `<th scope="rowgroup" rowspan="${r.options.length}">${kopf}</th>` : ''}` +
          `<td><div class="opt"><span class="buchstabe">${esc(o.key)}</span><span>${esc(o.label)}</span></div></td>` +
          kpis.map((k) => wertZelle(r, o, k)).join('') +
          `<td class="folge">${folgeKurz(o)}</td></tr>`,
      )
      .join('\n');
    return `<tbody class="${r.practice ? 'ist-probe' : ''}">\n${zeilen}\n</tbody>`;
  })
  .join('\n');

const farbPunkt = (k) => `<span class="farbe" style="background:${kpiFarbe.get(k.key)}" aria-hidden="true"></span>`;

const rundenBlock = (r) => {
  const titel = r.practice
    ? `${esc(r.title)} <span class="marke">zählt nicht</span>`
    : `Runde ${r.id}: ${esc(r.title)}`;
  const zeilen = r.options
    .map((o) => {
      const folgen = (o.delayed ?? [])
        .map((d) => `<span class="spaetfolge">Spätfolge in ${rundenName(d.round)}: ${effektText(d.effects)}, ${esc(d.text)}</span>`)
        .join('');
      return (
        `<tr class="${folgen ? 'hat-folge' : ''}"><th scope="row"><div class="opt"><span class="buchstabe">${esc(o.key)}</span><b>${esc(o.label)}</b></div></th>` +
        kpis.map((k) => wertZelle(r, o, k)).join('') +
        '</tr>' +
        (folgen ? `\n<tr class="folgezeile"><td colspan="${kpis.length + 1}">${folgen}</td></tr>` : '')
      );
    })
    .join('\n');
  const rein = (eingehend.get(r.id) ?? [])
    .map(({ von, option, folge }) => `${rundenName(von.id)}, Option ${esc(option.key)} (${effektText(folge.effects)})`)
    .join('; ');
  return `
<section class="runde" aria-labelledby="runde-${r.id}">
  <h3 id="runde-${r.id}">${titel}</h3>
  <p class="situation">${esc(r.situation)}</p>
  <p class="frage">${esc(r.question)}</p>
  <table class="optionen">
    <caption class="sr-only">Optionen ${r.practice ? 'der Proberunde' : `in Runde ${r.id}`} und ihre Punkte</caption>
    <thead><tr><th scope="col">Option</th>${kpis.map((k) => `<th scope="col" class="num">${farbPunkt(k)}${kopfLabel(k.label)}</th>`).join('')}</tr></thead>
    <tbody>
${zeilen}
    </tbody>
  </table>
  ${rein ? `<p class="eingehend">Hier wirken auch Spätfolgen früherer Runden, falls dort gewählt: ${rein}.</p>` : ''}
</section>`;
};

const bedingung = (when) => {
  if (!when) return 'in allen anderen Fällen';
  const teile = [];
  if (when.avgMin !== undefined) teile.push(`Durchschnitt der Endwerte mindestens ${when.avgMin}`);
  if (when.avgMax !== undefined) teile.push(`Durchschnitt der Endwerte unter ${when.avgMax}`);
  for (const c of when.chose ?? []) teile.push(`in ${rundenName(c.round)} Option ${esc(c.option)} gewählt`);
  for (const c of when.notChose ?? []) teile.push(`in ${rundenName(c.round)} nicht Option ${esc(c.option)} gewählt`);
  return teile.join(' und ');
};

const endenTabelle = endings.length
  ? `
  <h3 class="klein">Enden und Fazit</h3>
  <p>Am Ende zählt der Durchschnitt der ${zahlwort(kpis.length)} Endwerte. Es gilt das erste Ende, dessen Bedingung passt.</p>
  <table class="optionen enden">
    <caption class="sr-only">Enden mit Bedingungen</caption>
    <thead><tr><th scope="col">Bedingung</th><th scope="col">Schlagzeile</th><th scope="col">Fazit</th></tr></thead>
    <tbody>
${endings.map((e) => `<tr><th scope="row">${bedingung(e.when)}</th><td>${esc(e.title)}</td><td>${esc(e.text)}</td></tr>`).join('\n')}
    </tbody>
  </table>`
  : '';

const startSatz =
  startwerte.length === 1
    ? `Alle starten bei ${startwerte[0]}.`
    : `Startwerte: ${kpis.map((k) => `${esc(k.label)} ${k.start}`).join(', ')}.`;

// ---------- Seite ----------
const html = `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<title>${esc(scenario.meta.title)}: Fragenkatalog</title>
<style>
@font-face{font-family:"Open Sans";font-style:normal;font-weight:300 800;font-stretch:75% 100%;
  src:url("${design}/fonts/open-sans-latin-wdth-normal.woff2") format("woff2");
  unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}
@font-face{font-family:"Open Sans";font-style:normal;font-weight:300 800;font-stretch:75% 100%;
  src:url("${design}/fonts/open-sans-latin-ext-wdth-normal.woff2") format("woff2");
  unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1E00-1E9F,U+20A0-20AB,U+20AD-20C0,U+2C60-2C7F,U+A720-A7FF}
@font-face{font-family:"KPMG Titel";src:local("KPMG Bold"),local("KPMG-Bold");font-weight:700;font-stretch:75%}

:root{
  --kpmg-blau:#00338D;--cobalt:#1E49E2;--purple:#7213EA;--navy:#0C233C;--hellblau:#ACEAFF;--grau:#E5E5E5;--weiss:#FFFFFF;
  --gedaempft:#666666;--zeile:#EEF1F8;
  --plus:#2E6E40;   /* Wortfarbe Grün aus dem Styleguide, 6,1:1 auf Weiß, 5,4:1 auf Zeile */
  --minus:#A8322D;  /* Wortfarbe Rot, 6,7:1 auf Weiß, 5,9:1 auf Zeile */
  --schrift:"Open Sans",Arial,sans-serif;
  --schrift-titel:"KPMG Titel","Open Sans",Arial,sans-serif;
}
@page{
  size:A4;margin:24mm 15mm 18mm;
  @top-left{content:url("${logoKopfUrl}");vertical-align:bottom;padding-bottom:5mm}
  @bottom-left{content:"Powered by AI Center of Excellence";vertical-align:top;padding-top:5mm;font-family:"Open Sans",Arial,sans-serif;font-size:8pt;color:#666666}
  @bottom-right{content:"Seite " counter(page) " von " counter(pages);vertical-align:top;padding-top:5mm;font-family:"Open Sans",Arial,sans-serif;font-size:8pt;color:#666666}
}
@page :first{margin-top:15mm;@top-left{content:none}}
*,*::before,*::after{box-sizing:border-box}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;background:var(--weiss);color:var(--kpmg-blau);font-family:var(--schrift);font-size:10pt;line-height:1.45}
.seite{max-width:180mm;margin:0 auto}
h1,h2,h3{margin:0;color:var(--kpmg-blau);line-height:1.15}
h1,h2{font-family:var(--schrift-titel);font-weight:700;font-stretch:75%}
h1{font-size:28pt;line-height:1.05;margin-top:5mm}
h2{font-size:18pt;margin:0 0 2mm;break-after:avoid}
h3{font-size:12pt;font-weight:700;break-after:avoid}
h3.klein{font-size:11pt;margin:3mm 0 1mm}
p{margin:0 0 2mm}
b,strong{font-weight:700}
.sr-only{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.logo{display:block;height:40px;width:auto}
.stand{margin:2mm 0 0;color:var(--gedaempft)}
.abschnitt{padding:3.5mm 0 0;margin-top:3.5mm;border-top:1px solid var(--grau)}
.einleitung{margin-bottom:1.5mm}
code{font-family:var(--schrift);font-weight:600}

/* Kennzahlen mit Druckfarbe und Startwert */
.kennzahlen{list-style:none;display:flex;gap:8mm;margin:0;padding:0}
.kennzahlen li{display:flex;align-items:center;gap:2mm;margin:0}
.farbe{display:inline-block;flex:none;width:9px;height:9px;margin-right:5px;vertical-align:0}

/* Übersicht: Cobalt-Kopf, Zeilen in Zeilenfarbe, weiße Trennlinien, Navy-Linie zwischen den Runden */
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
.uebersicht{table-layout:fixed;font-size:9.5pt;line-height:1.3}
.uebersicht th,.uebersicht td{padding:0.9mm 2mm;text-align:left;vertical-align:top}
.uebersicht .c-runde{width:22mm}.uebersicht .c-option{width:52mm}.uebersicht .c-wert{width:18mm}.uebersicht .c-wert:nth-last-of-type(2){width:26mm}.uebersicht .c-folge{width:44mm}
.uebersicht thead th.num{white-space:normal}
.uebersicht thead tr{background:var(--cobalt)}
.uebersicht thead th{color:var(--weiss);font-weight:700;vertical-align:bottom;border-bottom:2px solid var(--weiss)}
.uebersicht tbody tr{background:var(--zeile)}
.uebersicht tbody th,.uebersicht tbody td{border-bottom:1px solid var(--weiss)}
.uebersicht tbody + tbody tr:first-child > *{border-top:1px solid var(--navy)}
.uebersicht tbody th{font-weight:400}
.uebersicht tbody th b{display:block}
.uebersicht .zusatz{display:block}
.uebersicht tr{break-inside:avoid}
.leer{color:var(--gedaempft);font-weight:400}
.num{text-align:right !important;white-space:nowrap}

/* Werte: Vorzeichen immer im Text, Farbe nur zusätzlich */
td.plus,span.plus{color:var(--plus);font-weight:700}
td.minus,span.minus{color:var(--minus);font-weight:700}
td.null{color:var(--gedaempft);font-weight:400}

.buchstabe{display:inline-block;min-width:5.2mm;padding:0 1mm;margin-right:1.5mm;text-align:center;font-weight:700;color:var(--weiss);background:var(--cobalt);border-radius:2px}

/* Runden */
.runden-start{padding-top:3.5mm;margin-top:3.5mm;border-top:1px solid var(--grau)}
.runden-start > h2{margin-bottom:1mm}
.runde{break-inside:avoid;padding:2.5mm 0 2.8mm;border-top:1px solid var(--grau)}
.runden-start > h2 + .runde{border-top:0;padding-top:1mm}
.runde h3{margin-bottom:1mm}
.marke{display:inline-block;margin-left:2mm;padding:0 2mm;font-size:9pt;font-weight:700;line-height:1.6;color:var(--weiss);background:var(--navy);border-radius:2px;vertical-align:2px}
.situation{margin-bottom:0.5mm}
.frage{font-weight:700;margin-bottom:1mm}
.optionen{font-size:9.5pt;line-height:1.35}
.optionen th,.optionen td{padding:0.9mm 2mm;text-align:left;vertical-align:top;border-bottom:1px solid var(--grau)}
.optionen thead th{font-weight:700;border-bottom:1px solid var(--navy);vertical-align:bottom}
.optionen tbody th{font-weight:400}
.opt{display:flex;align-items:flex-start}
.opt .buchstabe{flex:none}
.optionen td.num{width:24mm}
.opt-text{display:block}
.optionen tr.hat-folge > *{border-bottom:0}
.optionen tr.folgezeile td{padding:0 2mm 1mm 9.6mm}
.spaetfolge{display:block;padding-left:2mm;border-left:2px solid var(--cobalt);color:var(--kpmg-blau)}
.eingehend{margin:1.5mm 0 0;padding-left:2mm;border-left:2px solid var(--cobalt);font-size:9.5pt}

/* Werte ändern */
.aendern{break-inside:avoid}
.enden{break-inside:avoid}
.enden tbody th{width:62mm}
.enden td:nth-child(2){width:72mm}
</style>
</head>
<body>
<div class="seite">
<header>
  <img class="logo" src="${design}/KPMG-Logo-Blau.svg" alt="KPMG">
  <h1>${esc(scenario.meta.title)}: Fragenkatalog</h1>
</header>

<main>
<section class="abschnitt" aria-labelledby="t-rechnen">
  <h2 id="t-rechnen">So wird gerechnet</h2>
  <p class="einleitung">Es gibt ${zahlwort(kpis.length)} Kennzahlen: ${kpis.map((k) => esc(k.label)).join(', ').replace(/, ([^,]*)$/, ' und $1')}. ${startSatz} In jeder Runde zählt die Option mit den meisten Stimmen. Ihre Punkte werden zu den Kennzahlen addiert, die Werte bleiben dabei zwischen 0 und 100. Bei Gleichstand legt die Moderation die Option fest. Manche Optionen haben eine Spätfolge: Ihre Punkte kommen erst in einer späteren Runde dazu, wenn die Option gewählt wurde.${probe ? ` Die Proberunde wird gezeigt, zählt aber nicht. Runde ${scored[0]?.id ?? 1} beginnt wieder bei den Startwerten.` : ''}</p>
  <ul class="kennzahlen" aria-label="Kennzahlen und Farben">
    ${kpis.map((k) => `<li>${farbPunkt(k)}<span><b>${esc(k.label)}</b>, Start ${k.start}</span></li>`).join('\n    ')}
  </ul>
</section>

<section class="abschnitt" aria-labelledby="t-uebersicht">
  <h2 id="t-uebersicht">Alle Runden auf einen Blick</h2>
  <table class="uebersicht">
    <caption class="sr-only">Punkte je Runde und Option</caption>
    <colgroup><col class="c-runde"><col class="c-option">${kpis.map(() => '<col class="c-wert">').join('')}<col class="c-folge"></colgroup>
    <thead><tr><th scope="col">Runde</th><th scope="col">Option</th>${kpis.map((k) => `<th scope="col" class="num">${kopfLabel(k.label)}</th>`).join('')}<th scope="col">Spätfolge</th></tr></thead>
${uebersichtZeilen}
  </table>
</section>

<section class="runden-start" aria-labelledby="t-runden">
  <h2 id="t-runden">Die Runden im Einzelnen</h2>
${rounds.map(rundenBlock).join('\n')}
</section>

<section class="abschnitt aendern" aria-labelledby="t-aendern">
  <h2 id="t-aendern">Werte ändern</h2>
  <p>Die Punkte stehen in <code>nordlicht/content/scenario.json</code> im Feld <code>effects</code> jeder Option, die Spätfolgen im Feld <code>delayed</code>. Nach dem Ändern in der Moderation „Neuer Durchgang (Reset)“ drücken, dann liest der Server die Datei neu ein. Danach mit <code>npm run katalog</code> im Ordner <code>nordlicht/</code> diesen Katalog neu erzeugen.</p>
  ${endenTabelle}
</section>
</main>
</div>
</body>
</html>
`;

mkdirSync(outDir, { recursive: true });
writeFileSync(htmlPath, html);
console.log(`HTML: ${htmlPath}`);

// ---------- PDF mit Headless-Chrome ----------
if (!existsSync(chromePath)) {
  console.error(`Chrome nicht gefunden: ${chromePath}. Pfad mit CHROME=<pfad> angeben.`);
  process.exit(1);
}
mkdirSync(profil, { recursive: true });
execFileSync(
  chromePath,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${profil}`,
    '--no-pdf-header-footer',
    '--virtual-time-budget=3000',
    `--print-to-pdf=${pdfPath}`,
    pathToFileURL(htmlPath).href,
  ],
  { stdio: 'ignore', timeout: 60_000 },
);
if (!existsSync(pdfPath)) {
  console.error('Chrome hat kein PDF geschrieben.');
  process.exit(1);
}
const seiten = (readFileSync(pdfPath, 'latin1').match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
console.log(`PDF:  ${pdfPath} (${seiten} Seiten)`);
if (seiten > 3) console.warn('Achtung: mehr als drei Seiten.');
