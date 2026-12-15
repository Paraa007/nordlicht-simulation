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

// ---------- Inhalt lesen, Platzhalter ersetzen und grob prüfen (das volle Schema prüft der Server) ----------
const roh = JSON.parse(readFileSync(resolve(root, 'content/scenario.json'), 'utf8'));
// {{name}} aus meta.placeholders in jedem Text der Datei ersetzen, wie beim Laden im Server
const platzhalter = roh.meta?.placeholders ?? {};
const ersetze = (w, pfad) => {
  if (typeof w === 'string')
    return w.replace(/\{\{([A-Za-z0-9_]+)\}\}/g, (_, name) => {
      if (!(name in platzhalter)) throw new Error(`${pfad}: Platzhalter {{${name}}} hat keinen Wert in meta.placeholders`);
      return platzhalter[name];
    });
  if (Array.isArray(w)) return w.map((x, i) => ersetze(x, `${pfad}[${i}]`));
  if (w && typeof w === 'object') return Object.fromEntries(Object.entries(w).map(([k, x]) => [k, ersetze(x, pfad ? `${pfad}.${k}` : k)]));
  return w;
};
const scenario = ersetze(roh, '');
const kpis = scenario.kpis;
// type fehlt = Abstimmungsrunde
const rounds = scenario.rounds.map((r) => ({ ...r, type: r.type ?? 'vote' }));
const endings = scenario.final?.endings ?? [];
const kpiKeys = new Set(kpis.map((k) => k.key));
const istSpiel = (r) => r.type === 'game';
const pruefeEffekte = (effects, wo) => {
  for (const k of Object.keys(effects ?? {})) {
    if (!kpiKeys.has(k)) throw new Error(`${wo}: unbekannte Kennzahl ${k}`);
  }
};
for (const r of rounds) {
  if (istSpiel(r)) {
    if (!r.game) throw new Error(`Spielrunde ${r.id}: Feld game fehlt`);
    pruefeEffekte(r.game.effects?.success, `Spielrunde ${r.id}, Wirkung success`);
    pruefeEffekte(r.game.effects?.failure, `Spielrunde ${r.id}, Wirkung failure`);
  } else {
    if (!Array.isArray(r.options)) throw new Error(`Runde ${r.id}: Feld options fehlt`);
    for (const o of r.options) {
      pruefeEffekte(o.effects, `Runde ${r.id}, Option ${o.key}`);
      for (const d of o.delayed ?? []) pruefeEffekte(d.effects, `Runde ${r.id}, Option ${o.key}, Spätfolge`);
    }
    if (r.hints && r.hints.length !== 3) console.warn(`Runde ${r.id}: ${r.hints.length} statt 3 Rollenhinweise`);
  }
}
for (const k of Object.keys(scenario.final?.headlines?.titles ?? {})) {
  if (!kpiKeys.has(k)) throw new Error(`final.headlines.titles: unbekannte Kennzahl ${k}`);
}

// Abgeschaltet: enabled false, oder Proberunde bei practiceRound false. Abgeschaltete Runden zählen nicht.
const abschaltHinweis = (r) => {
  if (r.enabled === false) return 'zum Einschalten in scenario.json <code>"enabled": true</code> setzen';
  if (r.practice && scenario.practiceRound === false) return 'zum Einschalten in scenario.json <code>"practiceRound": true</code> setzen';
  return null;
};
const istAn = (r) => abschaltHinweis(r) === null;
// Nummern wie in der App: Abstimmungsrunden ohne Proberunde 1..n, Spiele 1..m, nur eingeschaltete
const nameVon = new Map();
{
  let runde = 0;
  let spiel = 0;
  for (const r of rounds) {
    if (r.practice) nameVon.set(r.id, 'Proberunde');
    else if (!istAn(r)) nameVon.set(r.id, istSpiel(r) ? 'Spiel' : 'Runde');
    else nameVon.set(r.id, istSpiel(r) ? `Spiel ${++spiel}` : `Runde ${++runde}`);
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
const rundenName = (id) => nameVon.get(id) ?? `Runde ${id}`;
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
const zahlDe = (n) => Number(n).toLocaleString('de-DE');
const sek = (ms) => zahlDe(ms / 1000);
const abstimmungen = rounds.filter((r) => !istSpiel(r));
const gezaehlt = abstimmungen.filter((r) => !r.practice && istAn(r));
const spiele = rounds.filter((r) => istSpiel(r) && istAn(r));
const abgeschaltet = rounds.filter((r) => !istAn(r));

// Spätfolgen, die in einer Runde ankommen
const eingehend = new Map();
for (const r of abstimmungen) {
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

// Spätfolgen stehen nicht im Katalog (Wunsch vom 10.12.2026). Mit true kommen Spalte und Zeilen zurück.
const MIT_SPAETFOLGEN = false;

const folgeKurz = (o) =>
  (o.delayed ?? []).map((d) => `${rundenName(d.round)}: ${effektText(d.effects)}`).join('<br>') ||
  '<span class="leer">keine</span>';

// Übersichtstabelle (zurzeit nicht im Katalog eingebunden), nur Abstimmungsrunden
const uebersichtZeilen = abstimmungen
  .map((r) => {
    const kopf = r.practice
      ? `<b>${esc(r.title)}</b><span class="zusatz">zählt nicht</span>`
      : `<b>${rundenName(r.id)}</b><span class="zusatz">${esc(r.title)}</span>`;
    const zeilen = r.options
      .map(
        (o, i) =>
          `<tr>${i === 0 ? `<th scope="rowgroup" rowspan="${r.options.length}">${kopf}</th>` : ''}` +
          `<td><div class="opt"><span class="buchstabe">${esc(o.key)}</span><span>${esc(o.label)}</span></div></td>` +
          kpis.map((k) => wertZelle(r, o, k)).join('') +
          `${MIT_SPAETFOLGEN ? `<td class="folge">${folgeKurz(o)}</td>` : ''}</tr>`,
      )
      .join('\n');
    return `<tbody class="${r.practice ? 'ist-probe' : ''}">\n${zeilen}\n</tbody>`;
  })
  .join('\n');

const farbPunkt = (k) => `<span class="farbe" style="background:${kpiFarbe.get(k.key)}" aria-hidden="true"></span>`;

// Kasten mit Überschrift und Feldliste; Felder ohne Inhalt fallen weg
const kasten = (titel, felder, klasseZusatz = '') => {
  const da = felder.filter(([, inhalt]) => inhalt);
  if (!da.length) return '';
  return `
  <div class="kasten ${klasseZusatz}">
    <p class="kasten-titel">${titel}</p>
    <dl class="felder">${da.map(([dt, dd]) => `<dt>${dt}</dt><dd>${dd}</dd>`).join('')}</dl>
  </div>`;
};
const liste = (eintraege, geordnet = false) =>
  eintraege?.length
    ? `<${geordnet ? 'ol' : 'ul'}>${eintraege.map((e) => `<li>${esc(e)}</li>`).join('')}</${geordnet ? 'ol' : 'ul'}>`
    : '';
const person = (name, rolle) => `${esc(name)}${rolle ? ` (${esc(rolle)})` : ''}`;
const produktion = (s) => `${esc(s)} <span class="leer">(Produktionshinweis, nicht auf dem Beamer)</span>`;

// Medium lesbar: Teams-Nachricht, Online-Zeitung, Anruf, Video, Lagebild (Felder wie in shared/src/protocol.ts)
const mediumArt = { teams: 'Teams-Nachricht', news: 'Online-Zeitung', call: 'Anruf (Audio)', video: 'Video', board: 'Lagebild mit Zahlen, Zitaten und Nachricht' };
const mediumKasten = (m, titel = 'Medium') => {
  if (!m) return kasten(titel, [['Art', '<span class="leer">kein Medium</span>']]);
  const datei = () => [
    ['Datei', m.src ? `<code>${esc(m.src)}</code> in content/media/` : '<span class="leer">noch ohne Datei</span>'],
    ['Länge', m.durationSec ? `etwa ${m.durationSec} s` : ''],
    ['Szene', m.scene ? produktion(m.scene) : ''],
  ];
  let felder;
  switch (m.kind) {
    case 'teams':
      felder = [['Chat', esc(m.chat)], ['Von', person(m.sender, m.role)], ['Nachricht', esc(m.text)]];
      break;
    case 'news':
      felder = [
        ['Zeitung', [m.paper, m.edition, m.section && `Rubrik ${m.section}`].filter(Boolean).map(esc).join(', ')],
        ['Schlagzeile', `<b>${esc(m.headline)}</b>`],
        ['Unterzeile', esc(m.subline)],
        ['Antwort des Bots', `„${esc(m.botReply)}“`],
        ['Letzter Satz', esc(m.closing)],
      ];
      break;
    case 'call':
      felder = [
        ['Vorher eingeblendet', esc(m.before)],
        ['Anrufer-Anzeige', esc(m.caller)],
        ['Gesprochener Text', esc(m.script)],
        ['Danach eingeblendet', m.after ? esc(m.after) : ''],
        ...datei(),
      ];
      break;
    case 'video':
      felder = [
        ['Titel', m.title ? esc(m.title) : ''],
        ['Person', person(m.person, m.role)],
        ['Eilmeldung', m.banner ? esc(m.banner) : ''],
        ['Gesprochener Text', esc(m.script)],
        ...datei(),
      ];
      break;
    case 'board':
      felder = [
        ['Kopfzeile', `<b>${esc(m.headline)}</b>`],
        ['Zahlen', (m.figures ?? []).map((f) => `<b>${esc(f.value)}</b> ${esc(f.label)}`).join(', ')],
        [m.quotesTitle ? esc(m.quotesTitle) : 'Zitate', liste(m.quotes)],
        [
          'Nachricht',
          m.message
            ? `${person(m.message.sender, m.message.role)}${m.message.chat ? ` im Chat „${esc(m.message.chat)}“` : ''}: ${esc(m.message.text)}`
            : '',
        ],
      ];
      break;
    default:
      felder = [['Art', `unbekannte Art ${esc(m.kind)}`]];
  }
  return kasten(`${titel}: ${mediumArt[m.kind] ?? esc(m.kind)}`, felder);
};

const hinweisKasten = (hints) =>
  kasten(
    'Rollenhinweise auf den Handys',
    (hints ?? []).map((h, i) => [`Gruppe ${i + 1}: ${esc(h.label)}`, esc(h.text)]),
  );

const staende = (s) => (s?.length ? s.map(esc).join(', ') : '');
const moderation = (s) => (s ? `${esc(s)} <span class="leer">(sieht nur die Moderation)</span>` : '');

const aufloesungKasten = (res) =>
  res
    ? kasten('Auflösung', [
        ['Text', res.text ? esc(res.text) : ''],
        [res.pointsTitle ? esc(res.pointsTitle) : 'Punkte', liste(res.points)],
        ['Passende Stände am Karrieremarkt', staende(res.stands)],
        ['Hinweis', moderation(res.note)],
      ])
    : '';

// Kopf jeder Runde: Name, Titel, Monat, Marken
const rundenKopf = (r) => {
  const name = rundenName(r.id);
  const titel = r.practice && /^Proberunde/.test(r.title) ? esc(r.title) : `${name}: ${esc(r.title)}`;
  const monat = r.month ? `<span class="monat">${esc(r.month)}</span>` : '';
  const marken = [
    r.practice ? '<span class="marke">zählt nicht</span>' : '',
    istAn(r) ? '' : '<span class="marke aus">abgeschaltet</span>',
  ].join('');
  const aus = istAn(r) ? '' : `<p class="abschalt">Abgeschaltet und nicht mitgezählt (${abschaltHinweis(r)}).</p>`;
  return `<h3 id="runde-${r.id}">${titel}${monat}${marken}</h3>${aus}`;
};

const wirkungsKopf = (erste) =>
  `<thead><tr><th scope="col">${erste}</th>${kpis.map((k) => `<th scope="col" class="num">${farbPunkt(k)}${kopfLabel(k.label)}</th>`).join('')}</tr></thead>`;

const abstimmungsBlock = (r) => {
  const zeilen = r.options
    .map((o) => {
      const folgen = (MIT_SPAETFOLGEN ? (o.delayed ?? []) : [])
        .map((d) => `<span class="spaetfolge">Spätfolge in ${rundenName(d.round)}: ${effektText(d.effects)}, ${esc(d.text)}</span>`)
        .join('');
      const beschreibung = o.description ? `<span class="opt-text">${esc(o.description)}</span>` : '';
      return (
        `<tr class="${folgen ? 'hat-folge' : ''}"><th scope="row"><div class="opt"><span class="buchstabe">${esc(o.key)}</span><span><b>${esc(o.label)}</b>${beschreibung}</span></div></th>` +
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
<section class="runde${istAn(r) ? '' : ' ist-aus'}" aria-labelledby="runde-${r.id}">
  ${rundenKopf(r)}
  ${mediumKasten(r.media)}
  ${r.situation ? `<p class="situation">${esc(r.situation)}</p>` : ''}
  <p class="frage">${esc(r.question)}</p>
  <table class="optionen">
    <caption class="sr-only">Antworten ${r.practice ? 'der Proberunde' : `in ${rundenName(r.id)}`} und ihre Punkte</caption>
    ${wirkungsKopf('Antwort')}
    <tbody>
${zeilen}
    </tbody>
  </table>
  ${MIT_SPAETFOLGEN && rein ? `<p class="eingehend">Hier wirken auch Spätfolgen früherer Runden, falls dort gewählt: ${rein}.</p>` : ''}
  ${hinweisKasten(r.hints)}
  ${aufloesungKasten(r.resolution)}
</section>`;
};

// Spieltexte: [Ziel] und [Anzahl] bleiben stehen und werden hervorgehoben
const spielText = (s) => (s ? esc(s).replace(/\[(Ziel|Anzahl)\]/g, '<span class="platz">[$1]</span>') : '');
const spielArt = { tap: 'Belege-Marathon (Tippspiel)', phishing: 'Phishing-Welle (Fenster wegtippen)' };

const spielRegeln = (g) => {
  if (g.kind === 'tap') {
    const ziel = (n) => zahlDe(Math.max(g.minTarget, n * g.tapsPerPlayer));
    return [
      ['Ablauf', `Countdown ${g.countdownSec} s, danach ${g.durationSec} s lang auf dem Handy tippen.`],
      ['Ziel', `Teilnehmende × ${g.tapsPerPlayer} Haken, mindestens ${zahlDe(g.minTarget)}. Beispiel: ${ziel(12)} bei 12, ${ziel(50)} bei 50 Teilnehmenden.`],
      ['Erfolg', 'Die Summe aller Haken erreicht das Ziel.'],
      ['Obergrenze', `Je Handy zählen höchstens ${g.maxTapsPerSec} Tipps pro Sekunde, der Rest wird verworfen.`],
    ];
  }
  if (g.kind === 'phishing') {
    const rot = g.red?.length ?? 0;
    const gruen = g.green?.length ?? 0;
    const noetig = (n) => Math.ceil(rot * n * g.shieldShare - 1e-9);
    const bsp = (n) => `${zahlDe(noetig(n))} von ${zahlDe(rot * n)} bei ${n}`;
    return [
      [
        'Ablauf',
        `Countdown ${g.countdownSec} s. Danach zeigt jedes Handy ${zahlwort(rot + gruen)} Fenster nacheinander, ${rot} rote und ${gruen} grüne in zufälliger Reihenfolge, mit Pausen von ${sek(g.pauseMinMs)} bis ${sek(g.pauseMaxMs)} s.`,
      ],
      ['Rote Fenster', `Ein Tipp schließt das Fenster. Nach ${sek(g.redTimeoutMs)} s ohne Tipp verschwindet es und gilt als durchgekommen.`],
      ['Grüne Fenster', `Verschwinden nach ${sek(g.greenVisibleMs)} s von selbst. Wer sie wegtippt, bekommt ${sek(g.greenPenaltyMs)} s Strafzeit.`],
      [
        'Schild',
        `Hält, wenn das Team mindestens ${zahlDe(Math.round(g.shieldShare * 100))} % aller roten Fenster schließt (Teilnehmende × ${rot}). Beispiel: ${bsp(12)}, ${bsp(50)} Teilnehmenden.`,
      ],
      ['Höchstdauer', `${g.maxDurationSec} s, danach wird ausgewertet.`],
      ['Rangliste', `Die drei schnellsten vollständigen Läufe. Läufe mit einer mittleren Reaktionszeit unter ${g.minAvgReactionMs} ms kommen nicht in die Rangliste.`],
      ['Rote Texte', liste(g.red, true)],
      ['Grüne Texte', liste(g.green, true)],
    ];
  }
  return [['Art', `unbekannte Art ${esc(g.kind)}`]];
};

const spielBlock = (r) => {
  const g = r.game;
  const t = r.texts ?? {};
  const wirkung = [
    { key: 'Erfolg', label: 'Erfolg', effects: g.effects?.success },
    { key: 'Misserfolg', label: 'Misserfolg', effects: g.effects?.failure },
  ];
  return `
<section class="runde ist-spiel${istAn(r) ? '' : ' ist-aus'}" aria-labelledby="runde-${r.id}">
  ${rundenKopf(r)}
  <p class="spielart">Art: ${spielArt[g.kind] ?? esc(g.kind)}</p>
  ${kasten('Texte', [
    ['Überschrift', spielText(t.headline)],
    ['Ankündigung', spielText(t.intro)],
    ['Regel', spielText(t.rule)],
    ['Bei Erfolg', spielText(t.success)],
    ['Bei Misserfolg', spielText(t.failure)],
    ['Pointe', spielText(t.pointe)],
  ])}
  <p class="erklaerung">[Ziel] und [Anzahl] setzt der Server während des Spiels mit den echten Zahlen ein.</p>
  ${kasten('Regeln', spielRegeln(g))}
  <table class="optionen">
    <caption class="sr-only">Wirkung von ${rundenName(r.id)} auf die Kennzahlen</caption>
    ${wirkungsKopf('Wirkung')}
    <tbody>
${wirkung.map((o) => `<tr><th scope="row"><b>${o.label}</b></th>${kpis.map((k) => wertZelle(r, o, k)).join('')}</tr>`).join('\n')}
    </tbody>
  </table>
  ${kasten('Zum Spiel', [
    ['Passende Stände am Karrieremarkt', staende(r.stands)],
    ['Hinweis', moderation(r.note)],
  ])}
</section>`;
};

const rundenBlock = (r) => (istSpiel(r) ? spielBlock(r) : abstimmungsBlock(r));

// Bilanz: Schlagzeilen je stärkster Kennzahl, Abschluss-Video, Enden
const headlines = scenario.final?.headlines;
const schlagzeilen = headlines
  ? `
  <h3 class="klein">Schlagzeile der Bilanz${headlines.source ? ` (${esc(headlines.source)})` : ''}</h3>
  <table class="optionen schlagzeilen">
    <caption class="sr-only">Schlagzeile je stärkster Kennzahl</caption>
    <thead><tr><th scope="col">Fall</th><th scope="col">Schlagzeile</th></tr></thead>
    <tbody>
${kpis
  .map(
    (k) =>
      `<tr><th scope="row">Schlagzeile, wenn ${esc(k.label)} am stärksten ist</th><td>${headlines.titles?.[k.key] ? esc(headlines.titles[k.key]) : '<span class="leer">fehlt</span>'}</td></tr>`,
  )
  .join('\n')}
    </tbody>
  </table>`
  : '';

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
  <h3 class="klein">Enden</h3>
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
  @bottom-left{content:"Powered by KPMG AI Center of Excellence";vertical-align:top;padding-top:5mm;font-family:"Open Sans",Arial,sans-serif;font-size:8pt;color:#666666}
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
.uebersicht .c-runde{width:22mm}.uebersicht .c-option{width:52mm}.uebersicht .c-wert{width:18mm}.uebersicht .c-wert:nth-last-of-type(${MIT_SPAETFOLGEN ? 2 : 1}){width:30mm}.uebersicht .c-folge{width:44mm}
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
.runde{break-inside:avoid;padding:1.6mm 0 1.8mm;border-top:1px solid var(--grau)}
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

/* Medium, Hinweise, Auflösung, Spielregeln: Kästen mit Feldliste */
.monat{margin-left:2mm;font-size:10pt;font-weight:400;color:var(--gedaempft)}
.marke.aus{background:var(--minus)}
.abschalt{margin:0 0 1.5mm;padding:0.5mm 2mm;border-left:3px solid var(--minus);color:var(--minus);font-weight:700}
.abschalt code{font-weight:700}
.ist-aus .kasten,.ist-aus .optionen,.ist-aus .situation,.ist-aus .frage{opacity:0.7}
.kasten{margin:1.5mm 0;break-inside:avoid}
.kasten-titel{margin:0 0 0.5mm;font-size:9.5pt;font-weight:700}
.felder{display:grid;grid-template-columns:38mm 1fr;gap:0.6mm 3mm;margin:0;padding:1.6mm 2.5mm;background:var(--zeile);font-size:9.5pt;line-height:1.4}
.felder dt{font-weight:700}
.felder dd{margin:0;overflow-wrap:anywhere}
.felder ul,.felder ol{margin:0;padding-left:4.5mm}
.platz{font-weight:700;color:var(--purple)}
.spielart{margin-bottom:1mm}
.erklaerung{margin:0 0 1.5mm;font-size:9pt;color:var(--gedaempft)}
.optionen .opt-text{font-size:9pt;color:var(--gedaempft)}
.uebersicht-ablauf{margin:1.5mm 0 0}
.schlagzeilen{break-inside:avoid}
.schlagzeilen tbody th{width:70mm}
.bilanz{break-inside:avoid}
.fuss{display:none}
@media screen{.fuss{display:block;margin:6mm 0 4mm;padding-top:2mm;border-top:1px solid var(--grau);font-size:8pt;color:var(--gedaempft)}}
</style>
</head>
<body>
<div class="seite">
<header>
  <img class="logo" src="${design}/KPMG-Logo-Blau.svg" alt="KPMG">
  <h1>${esc(scenario.meta.title)}: Fragenkatalog</h1>
  <p class="stand">Mandant: ${esc(scenario.meta.client)}. Stand: ${stand}.</p>
</header>

<main>
<section class="abschnitt" aria-label="Kennzahlen und Farben">
  <ul class="kennzahlen" aria-label="Kennzahlen und Farben">
    ${kpis.map((k) => `<li>${farbPunkt(k)}<span><b>${esc(k.label)}</b>, Start ${k.start}</span></li>`).join('\n    ')}
  </ul>
  <p class="uebersicht-ablauf">Ablauf: ${rounds.filter(istAn).map((r) => esc(rundenName(r.id))).join(', ')}.
    Gezählt werden ${gezaehlt.length} Abstimmungsrunden und ${spiele.length} Spiele${abstimmungen.some((r) => r.practice && istAn(r)) ? ', die Proberunde zählt nicht' : ''}.${
      abgeschaltet.length ? ` Abgeschaltet: ${abgeschaltet.map((r) => `„${esc(r.title)}“`).join(', ')}.` : ''
    }</p>
</section>


<section class="runden-start" aria-labelledby="t-runden">
  <h2 id="t-runden">Die Runden im Einzelnen</h2>
${rounds.map(rundenBlock).join('\n')}
</section>

<section class="runden-start" aria-labelledby="t-bilanz">
  <h2 id="t-bilanz">Bilanz</h2>
  <div class="bilanz">
  ${schlagzeilen}
  ${scenario.final?.media ? mediumKasten(scenario.final.media, 'Abschluss') : ''}
  </div>
  ${endenTabelle}
</section>

</main>
<footer class="fuss">Powered by KPMG AI Center of Excellence</footer>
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
