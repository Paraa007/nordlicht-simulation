#!/usr/bin/env node
// Spielt die Mission Nordlicht gegen einen laufenden Server einmal komplett durch und prüft nach jedem
// Schritt den PublicState: alle Phasen (media, intro, voting, revealed, resolution), beide Spiele mit
// simulierten Handys und die Bilanz. PIN und Passwort kommen aus den Umgebungsvariablen APP_PASSWORD und
// CONTROL_PIN, sonst aus nordlicht/.env.
//
//   node scripts/durchlauf.mjs [Adresse] [--halt=<Schritt>]
//
// Adresse: Standard http://localhost:3200
// --halt=<Schritt>: bleibt im genannten Zustand stehen und hält die Verbindungen offen (Ende mit Strg+C).
// Schritte: lobby, media, intro, voting, revealed, resolution, spiel1, spiel2, final
//   (media bis resolution: Runde 1; spiel1/spiel2: Ergebnis des Spiels)
//
// Die erwarteten Wirkungen rechnet das Skript selbst aus content/scenario.json nach (Stimmenanteil mal
// Punkte, kaufmännisch gerundet). Spiel 1 endet von selbst nach der Spielzeit (etwa 25 s), Spiel 2, sobald
// alle zwölf Handys ihren Lauf gemeldet haben (etwa 12 s). Der ganze Durchlauf dauert gut eine Minute.
//
// Spieler 12 tritt ohne Passwort nur mit dem Session-Code bei (Beitritt ohne QR-Code) und spielt die
// Spiele mit; die Moderation bleibt ihm verwehrt.
//
// Achtung: Das Skript setzt die laufende Session zurück und trägt Testnamen ins Namensarchiv ein
// (data/teilnehmende.json). Wegräumen in /control oder mit der Aktion clearParticipants.
// Jeder Reset legt außerdem die Namensliste des endenden Durchgangs als CSV in data/namenslisten/ ab.

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { io } from 'socket.io-client';

const HALTS = ['lobby', 'media', 'intro', 'voting', 'revealed', 'resolution', 'spiel1', 'spiel2', 'final'];
const STALE = 'Diese Session ist vorbei. Bitte scannen Sie den aktuellen QR-Code.';
const NO_MODERATION = 'Die Moderation geht nur mit dem App-Passwort';
const CODE_ONLY = 12; // Spieler 12 verbindet sich ohne Passwort, nur mit dem Session-Code
const NOT_JOINED = { joined: false, name: null, number: null, vote: null, group: null, hint: null, game: null };
const meBasics = (m) => [m.name, m.number, m.vote];
const NAMES = ['Anna', 'Ben', 'Clara', 'David', 'Emma', 'Felix', 'Greta', 'Hannes', 'Ida', 'Jonas', 'Klara', 'Leon'];

// ---------- Argumente und .env ----------

let base = 'http://localhost:3200';
let halt = null;
for (const arg of process.argv.slice(2)) {
  if (arg.startsWith('--halt=')) halt = arg.slice('--halt='.length);
  else if (arg === '--help' || arg === '-h') {
    console.log(`node scripts/durchlauf.mjs [Adresse] [--halt=<${HALTS.join('|')}>]`);
    process.exit(0);
  } else base = arg.replace(/\/+$/, '');
}
if (halt !== null && !HALTS.includes(halt)) {
  console.error(`Unbekannter Halt "${halt}". Möglich: ${HALTS.join(', ')}`);
  process.exit(2);
}

function readEnv() {
  // Wie beim Server: gesetzte Prozessvariablen haben Vorrang, die Datei wird nur bei Bedarf gelesen
  const out = {};
  for (const k of ['APP_PASSWORD', 'CONTROL_PIN']) if (process.env[k]) out[k] = process.env[k];
  if (out.APP_PASSWORD && out.CONTROL_PIN) return out;
  const path = resolve(import.meta.dirname, '..', '.env');
  if (existsSync(path)) {
    for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
      const m = /^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=\s*(.*?)\s*$/.exec(raw);
      if (!m || raw.trim().startsWith('#') || out[m[1]]) continue;
      let v = m[2];
      if (v.length >= 2 && (v[0] === '"' || v[0] === "'") && v.endsWith(v[0])) v = v.slice(1, -1);
      out[m[1]] = v;
    }
  }
  return out;
}
const env = readEnv();
const PASSWORD = env.APP_PASSWORD;
const PIN = env.CONTROL_PIN;
if (!PASSWORD || !PIN) {
  console.error('APP_PASSWORD oder CONTROL_PIN fehlt (Umgebungsvariable oder nordlicht/.env)');
  process.exit(2);
}

// ---------- Hilfen ----------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** JSON mit sortierten Schlüsseln, damit Vergleiche nicht an der Reihenfolge scheitern */
function canon(v) {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canon(v[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v);
}
function check(cond, msg) {
  if (!cond) throw new Error(msg);
}
function eq(actual, expected, what) {
  if (canon(actual) !== canon(expected)) throw new Error(`${what}: erwartet ${canon(expected)}, bekommen ${canon(actual)}`);
}

const clients = new Set();

class Client {
  constructor(label, auth) {
    this.label = label;
    this.auth = auth;
    this.state = null;
    this.me = null;
    this.control = null;
    this.games = []; // Kanal `game`, mit Empfangszeit
    this.socket = io(base, { auth, transports: ['websocket'], forceNew: true, reconnection: false, timeout: 5000 });
    this.socket.on('state', (s) => (this.state = s));
    this.socket.on('me', (m) => (this.me = m));
    this.socket.on('control', (c) => (this.control = c));
    this.socket.on('game', (g) => this.games.push({ at: Date.now(), g }));
    clients.add(this);
  }

  ready() {
    return new Promise((res, rej) => {
      if (this.socket.connected) return res(this);
      this.socket.once('connect', () => res(this));
      this.socket.once('connect_error', (e) => rej(new Error(`${this.label}: Verbindung abgelehnt (${e.message})`)));
    });
  }

  emit(event, payload) {
    return new Promise((res, rej) => {
      this.socket.timeout(3000).emit(event, payload, (err, r) => (err ? rej(new Error(`${this.label}: keine Antwort auf ${event}`)) : res(r)));
    });
  }

  async waitFor(what, pred, ms = 3000) {
    const end = Date.now() + ms;
    for (;;) {
      let ok = false;
      try {
        ok = !!pred(this);
      } catch {
        ok = false;
      }
      if (ok) return this;
      if (Date.now() > end) {
        const s = this.state;
        throw new Error(
          `${this.label}: Zeitüberschreitung beim Warten auf ${what} (Phase ${s?.phase}, Runde ${s?.round?.index ?? '-'}, Stimmen ${canon(s?.votes?.counts ?? null)})`,
        );
      }
      await sleep(20);
    }
  }

  close() {
    this.socket.disconnect();
    clients.delete(this);
  }
}

function closeAll() {
  for (const c of [...clients]) c.close();
}

// ---------- Ablauf ----------

const results = [];
let ctrl; // Moderation
let players = []; // 12 Spieler
let code = '';
let oldCode = '';
let before; // Gerät aus der Session vor dem Reset
let hasPractice = false; // aus dem PublicState nach dem Reset

async function act(action, expectOk = true) {
  const r = await ctrl.emit('control:action', action);
  if (expectOk) check(r?.ok === true, `Aktion ${action.type}${action.option ? ` ${action.option}` : ''} abgelehnt: ${r?.error}`);
  return r;
}

/** Aktion ausführen und warten, bis der Zustand die Erwartung erfüllt */
async function step(action, what, pred) {
  await act(action);
  await ctrl.waitFor(what, (c) => pred(c.state, c.control));
  return ctrl.state;
}

/** Stimmen abgeben: { A: [1, 2], B: [3] } mit Spielernummern ab 1 */
async function castVotes(plan) {
  for (const [option, nums] of Object.entries(plan)) {
    for (const n of nums) {
      const r = await players[n - 1].emit('vote', { option });
      check(r?.ok === true, `Stimme von Spieler ${n} für ${option} abgelehnt: ${r?.error}`);
    }
  }
}

async function waitCounts(counts) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  await ctrl.waitFor(`Stimmen ${canon(counts)}`, (c) => canon(c.state.votes?.counts) === canon(counts) && c.state.votes.total === total);
}

const expectKpis = (s, values) =>
  eq(
    Object.fromEntries(s.kpis.map((k) => [k.key, [k.value, k.delta]])),
    Object.fromEntries(Object.entries(values).map(([k, v]) => [k, [v, v - 50]])),
    'Kennzahlen [Wert, Veränderung]',
  );
const historyLabels = (s) => s.history.map((p) => p.label);

/** Verbindung, die abgelehnt werden soll: liefert die Fehlermeldung */
async function refusedWith(label, auth) {
  const c = new Client(label, auth);
  try {
    await c.ready();
  } catch (e) {
    return /\((\w+)\)$/.exec(e.message)?.[1] ?? e.message;
  } finally {
    c.close();
  }
  return 'angenommen';
}

/** Dateiname der beim Reset gespeicherten Namensliste prüfen */
async function expectExport(forCode, count) {
  const pattern = new RegExp(`^nordlicht-namen-${forCode}-\\d{4}-\\d{2}-\\d{2}_\\d{6}\\.csv$`);
  await ctrl.waitFor(`lastExport für ${forCode}`, (c) => pattern.test(c.control.lastExport?.file ?? ''));
  const e = ctrl.control.lastExport;
  check(count === undefined ? e.count >= 1 : e.count === count, `lastExport: ${count ?? 'mindestens 1'} Namen erwartet, bekommen ${e.count}`);
  console.log(`          Namensliste gespeichert: ${e.file} (${e.count} Namen)`);
}

async function haltHere(name) {
  if (halt !== name) return;
  printResults();
  console.log(`\nAngehalten bei "${name}". Session ${code}, Phase ${ctrl.state.phase}. Verbindungen bleiben offen, Ende mit Strg+C.`);
  await new Promise(() => {}); // läuft, bis der Prozess beendet wird
}

const steps = [
  [
    'Verbindung, Passwort und PIN',
    async () => {
      const wrong = new Client('Falsches Passwort', { k: 'falsch-falsch', s: '', device: '' });
      let rejected = false;
      try {
        await wrong.ready();
      } catch (e) {
        rejected = /auth/.test(e.message);
      }
      wrong.close();
      check(rejected, 'Verbindung mit falschem Passwort wurde nicht mit "auth" abgelehnt');

      ctrl = await new Client('Moderation', { k: PASSWORD, s: '', device: '' }).ready();
      await ctrl.waitFor('ersten Zustand', (c) => c.state);
      const bad = await ctrl.emit('control:action', { type: 'next' });
      eq(bad, { ok: false, error: 'Nicht angemeldet, bitte PIN eingeben' }, 'Aktion ohne PIN');
      const badPin = await ctrl.emit('control:auth', { pin: '0' });
      eq(badPin, { ok: false, error: 'PIN falsch' }, 'falsche PIN');
      const r = await ctrl.emit('control:auth', { pin: PIN });
      eq(r, { ok: true }, 'control:auth');
      await ctrl.waitFor('ControlState', (c) => c.control);
    },
  ],
  [
    'Reset und neue Session',
    async () => {
      oldCode = ctrl.state.sessionCode;
      before = await new Client('Gerät vor dem Reset', { k: PASSWORD, s: oldCode, device: 'durchlauf-vorher' }).ready();
      await before.waitFor('me', (c) => c.me);
      eq(await before.emit('join', { name: 'Vorher' }), { ok: true }, 'Beitritt vor dem Reset');
      await before.waitFor('me.joined', (c) => c.me.joined);

      const s = await step({ type: 'reset', newCode: true }, 'neuen Session-Code', (st) => st.sessionCode !== oldCode && st.phase === 'lobby');
      code = s.sessionCode;
      check(/^[A-Z2-9]{4}$/.test(code), `Session-Code ${code} hat nicht die Form XXXX`);
      check(typeof s.hasPractice === 'boolean', 'PublicState.hasPractice fehlt');
      hasPractice = s.hasPractice;
      console.log(`          Proberunde: ${hasPractice ? 'an (practiceRound: true)' : 'aus (practiceRound: false)'}`);
      eq([s.playerCount, s.round, s.votes, s.reveal, s.reaction, s.final], [0, null, null, null, null, null], 'Lobby nach Reset');
      eq(historyLabels(s), ['Start'], 'Verlauf nach Reset');
      expectKpis(s, { U: 50, P: 50, Z: 50 });
      const c = ctrl.control;
      eq([c.canNext, c.canBack, c.canSkip, c.stepIndex, c.players.length], [true, false, false, -1, 0], 'ControlState in lobby');
      check(c.participants.some((p) => p.code === oldCode && p.name === 'Vorher'), 'Namensarchiv enthält das Gerät aus dem vorigen Durchgang nicht');
      await expectExport(oldCode);
    },
  ],
  [
    'Gerät mit veraltetem Session-Code',
    async () => {
      await before.waitFor('me.joined=false nach Reset', (c) => c.me && c.me.joined === false);
      eq(await before.emit('join', { name: 'Vorher' }), { ok: false, error: STALE }, 'Beitritt mit altem Code');
      eq(await before.emit('vote', { option: 'A' }), { ok: false, error: STALE }, 'Stimme mit altem Code');
      before.close();

      const stale = await new Client('Gerät mit altem QR-Code', { k: PASSWORD, s: oldCode, device: 'durchlauf-alt' }).ready();
      await stale.waitFor('me', (c) => c.me);
      eq(stale.me, NOT_JOINED, 'me mit altem Code');
      eq(await stale.emit('join', { name: 'Alt' }), { ok: false, error: STALE }, 'Beitritt mit altem Code (neue Verbindung)');
      stale.close();
      await sleep(300);
      eq(ctrl.state.playerCount, 0, 'playerCount nach abgelehntem Beitritt');
    },
  ],
  [
    'Beitritt nur mit Session-Code: Fehler code und auth',
    async () => {
      eq(await refusedWith('Alter Code ohne Passwort', { k: '', s: oldCode, device: 'durchlauf-code-alt' }), 'code', 'Verbindung mit altem Code ohne Passwort');
      eq(await refusedWith('Erfundener Code ohne Passwort', { s: 'XXXXX', device: 'durchlauf-code-x' }), 'code', 'Verbindung mit unbekanntem Code ohne Passwort');
      eq(await refusedWith('Ohne Code und Passwort', { k: '', s: '', device: 'durchlauf-code-leer' }), 'auth', 'Verbindung ohne Code und Passwort');
    },
  ],
  [
    'Lobby: 12 Spieler treten bei',
    async () => {
      const res = await fetch(`${base}/api/info`, { headers: { 'x-app-key': PASSWORD } });
      eq(res.status, 200, '/api/info mit Passwort');
      const info = await res.json();
      eq(info.sessionCode, code, '/api/info sessionCode');
      check(info.joinUrl.endsWith(`/vote?s=${code}#k=${encodeURIComponent(PASSWORD)}`), '/api/info joinUrl hat nicht die Form <Basis>/vote?s=<Code>#k=<Passwort>');
      eq((await fetch(`${base}/api/info`)).status, 401, '/api/info ohne Passwort');

      players = [];
      for (let i = 1; i <= 12; i++) {
        // Spieler 12 tippt den Code von Hand ein: ohne Passwort, klein geschrieben, mit Leerzeichen
        const auth = i === CODE_ONLY ? { k: '', s: ` ${code.slice(0, 2).toLowerCase()} ${code.slice(2)} `, device: `durchlauf-${i}` } : { k: PASSWORD, s: code, device: `durchlauf-${i}` };
        const p = await new Client(`Spieler ${i}`, auth).ready();
        await p.waitFor('me', (c) => c.me);
        eq(p.me.joined, false, `Spieler ${i} vor dem Beitritt`);
        eq(await p.emit('join', { name: NAMES[i - 1] }), { ok: true }, `Beitritt Spieler ${i}`);
        await p.waitFor('me.joined', (c) => c.me.joined);
        eq(meBasics(p.me), [NAMES[i - 1], i, null], `me Spieler ${i}`);
        check([0, 1, 2].includes(p.me.group) && p.me.hint === null && p.me.game === null, `me.group/hint/game Spieler ${i}`);
        players.push(p);
      }
      const codeOnly = players[CODE_ONLY - 1];
      eq(await codeOnly.emit('control:auth', { pin: PIN }), { ok: false, error: NO_MODERATION }, 'control:auth nur mit Code');
      eq(await codeOnly.emit('control:action', { type: 'next' }), { ok: false, error: NO_MODERATION }, 'control:action nur mit Code');
      check(codeOnly.control === null, 'Verbindung nur mit Code hat ControlState bekommen');
      const r = await players[0].emit('join', { name: '' });
      check(r.ok === false && /Vornamen/.test(r.error), 'Leerer Vorname wurde nicht abgelehnt');
      await ctrl.waitFor('playerCount 12', (c) => c.state.playerCount === 12 && c.control.players.length === 12);
      eq(ctrl.control.players.map((p) => p.name), NAMES, 'Namensliste der Moderation');
      eq(
        ctrl.control.participants.filter((p) => p.code === code).map((p) => p.name),
        [...NAMES].reverse(),
        'Namensarchiv des laufenden Durchgangs (neueste zuerst)',
      );
      check(ctrl.control.participants.some((p) => p.code === oldCode), 'Namensarchiv hat den vorigen Durchgang verloren');
      check(!('participants' in players[0].state) && players[0].control === null, 'Namensarchiv ist bei einem Handy angekommen');
      await haltHere('lobby');
    },
  ],
];

// ---------- Inhalt und Erwartungen ----------

const scenarioRaw = JSON.parse(readFileSync(resolve(import.meta.dirname, '..', 'content/scenario.json'), 'utf8'));
const KPIS = scenarioRaw.kpis.map((k) => k.key);
const START = Object.fromEntries(scenarioRaw.kpis.map((k) => [k.key, k.start]));
/** Runden im Ablauf: abgeschaltete fallen weg, die Proberunde nur mit practiceRound (Standard an). */
const FLOW = scenarioRaw.rounds.filter((r) => r.enabled !== false).map((r) => ({ ...r, type: r.type ?? 'vote' }));
const roundAt = (index) => FLOW[index];
/** Phasen einer Abstimmungsrunde wie roundPhases in shared/src/engine.ts (ohne Reaktionen). */
const votePhases = (r) => [...(r.media ? ['media'] : []), ...(r.situation ? ['intro'] : []), 'voting', 'revealed', ...(r.resolution ? ['resolution'] : [])];

/** Kaufmännisch runden, 0,5 weg von null. */
function roundHalfAway(x) {
  const abs = Math.round(Math.abs(x) * 1e9) / 1e9;
  const r = Math.floor(abs + 0.5);
  return r === 0 ? 0 : Math.sign(x) * r;
}
const clamp = (v) => Math.min(100, Math.max(0, v));
/** Wirkung einer Abstimmungsrunde: Stimmenanteil mal Punkte, je Kennzahl gerundet. */
function voteEffects(round, counts) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const out = {};
  for (const k of KPIS) {
    let x = 0;
    if (total > 0) for (const o of round.options) x += ((counts[o.key] ?? 0) * (o.effects?.[k] ?? 0)) / total;
    out[k] = roundHalfAway(x);
  }
  return out;
}
const applyFx = (values, fx) => Object.fromEntries(KPIS.map((k) => [k, clamp(values[k] + (fx[k] ?? 0))]));
const gameFx = (round, success) => Object.fromEntries(KPIS.map((k) => [k, (success ? round.game.effects.success : round.game.effects.failure)[k] ?? 0]));

let running = { ...START }; // erwarteter Wertungsstand
const expectedHistory = ['Start'];
const finalShares = []; // [Nummer, Anteile] je gewerteter Runde

// ---------- Hilfen für Runden ----------

const percents = (shares) => shares.map((x) => [x.key, x.percent]);
const countsOf = (plan, round) => Object.fromEntries(round.options.map((o) => [o.key, plan[o.key]?.length ?? 0]));

/** Weiter und warten, bis die Phase in der Runde erreicht ist. */
async function nextTo(phase, index, what) {
  return step({ type: 'next' }, what ?? `${phase} Runde ${index}`, (st) => st.phase === phase && (st.round?.index ?? st.game?.index) === index);
}

/** Stimmenanteile in ganzen Prozent (größter Rest), wie percentShares in shared. */
function percentShares(counts) {
  const total = counts.reduce((a, b) => a + b, 0);
  if (total <= 0) return counts.map(() => 0);
  const out = counts.map((c) => Math.floor((c * 100) / total));
  let missing = 100 - out.reduce((a, b) => a + b, 0);
  const order = counts.map((c, i) => ({ i, rest: (c * 100) % total, n: c })).sort((a, b) => b.rest - a.rest || b.n - a.n || a.i - b.i);
  for (const o of order) {
    if (missing <= 0) break;
    if (o.rest <= 0) continue;
    out[o.i]++;
    missing--;
  }
  return out;
}

/** Rollenhinweise: jedes Handy sieht den Hinweis seiner Gruppe, der Beamer keinen Text. */
async function expectHints(round, phase) {
  if (!round.hints) {
    for (const p of players) await p.waitFor(`me.hint ohne Hinweise in ${phase}`, (c) => c.state?.phase === phase && c.me?.hint === null);
    return;
  }
  for (const [i, p] of players.entries()) {
    await p.waitFor(`me.hint in ${phase}`, (c) => c.state?.phase === phase && c.me?.hint);
    eq(p.me.hint, { label: round.hints[p.me.group].label, text: p.me.hint.text }, `Hinweis Spieler ${i + 1}`);
  }
  check(!JSON.stringify(ctrl.state).includes(round.hints[0].text.slice(0, 30)), 'Hinweistext steht im PublicState');
}

/**
 * Eine Abstimmungsrunde durch alle Phasen spielen. plan: { A: [Spielernummern], … }.
 * Prüft Medium, Szenario, Hinweise, Stimmen, Verlauf mit nachgerechneter Wirkung und Auflösung.
 */
async function playVoteRound(index, plan, { halts = false } = {}) {
  const round = roundAt(index);
  const phases = votePhases(round);
  const practice = round.practice === true;
  let s = ctrl.state;
  eq([s.phase, s.round?.index], [phases[0], index], `Beginn Runde ${index}`);
  eq([s.round.practice, s.round.hasMedia, s.round.hasHints, s.round.hasResolution, s.round.month], [practice, !!round.media, !!round.hints, !!round.resolution, round.month ?? null], `RoundView Runde ${index}`);
  for (const phase of phases) {
    if (phase !== phases[0]) s = await nextTo(phase, index);
    const c = ctrl.control;
    if (phase === 'media') {
      eq([s.media?.kind, s.votes, c.media?.kind, c.media?.canPlay, s.mediaPlay.playing], [round.media.kind, null, round.media.kind, true, false], `media Runde ${index}`);
      const token = s.mediaPlay.token;
      s = await step({ type: 'media', cmd: 'play' }, 'mediaPlay läuft', (st) => st.mediaPlay.playing && st.mediaPlay.token === token + 1);
      await players[0].waitFor('Handy sieht media', (p) => p.state?.phase === 'media');
      await expectHints(round, 'media');
      if (halts) await haltHere('media');
    } else if (phase === 'intro') {
      eq([s.media, s.votes, s.mediaPlay.playing, c.nextLabel, c.nextHint], [null, null, false, 'Frage zeigen', 'öffnet zugleich die Abstimmung'], `intro Runde ${index}`);
      check(typeof s.round.situation === 'string' && s.round.situation.length > 0, `Situation in Runde ${index}`);
      await expectHints(round, 'intro');
      if (halts) await haltHere('intro');
    } else if (phase === 'voting') {
      eq(s.votes, { total: 0, counts: Object.fromEntries(round.options.map((o) => [o.key, 0])) }, `votes beim Öffnen Runde ${index}`);
      eq(c.nextLabel, 'Abstimmung schließen', 'nextLabel in voting');
      await expectHints(round, 'voting');
      await castVotes(plan);
      const counts = countsOf(plan, round);
      await waitCounts(counts);
      eq(await players[0].emit('vote', { option: 'D' }), { ok: false, error: 'Diese Option steht nicht zur Wahl' }, 'Stimme für D');
      if (halts) await haltHere('voting');
    } else if (phase === 'revealed') {
      const counts = countsOf(plan, round);
      const fx = voteEffects(round, counts);
      const before = practice ? { ...START } : running;
      const after = applyFx(before, fx);
      const shares = percentShares(round.options.map((o) => counts[o.key]));
      eq(percents(s.reveal.shares), round.options.map((o, i) => [o.key, shares[i]]), `Anteile Runde ${index}`);
      eq([s.reveal.effects, s.reveal.after, s.reveal.delayed], [fx, after, []], `Wirkung Runde ${index}`);
      eq(Object.fromEntries(s.kpis.map((k) => [k.key, k.value])), after, `Kennzahlen Runde ${index}`);
      if (practice) expectedHistory.push('Probe');
      else {
        running = after;
        expectedHistory.push(`Runde ${s.round.number}`);
        finalShares.push([s.round.number, percents(s.reveal.shares)]);
      }
      eq(s.history.map((h) => h.label), expectedHistory, `Verlauf Runde ${index}`);
      eq(s.reaction, null, 'keine Reaktion');
      for (const p of players) await p.waitFor('kein Hinweis im Verlauf', (c) => c.state?.phase === 'revealed' && c.me?.hint === null);
      if (halts) await haltHere('revealed');
    } else if (phase === 'resolution') {
      const r = round.resolution;
      eq([s.resolution.points.length, s.resolution.stands.length, s.resolution.text === null, s.reveal !== null], [(r.points ?? []).length, r.stands.length, !r.text, true], `Auflösung Runde ${index}`);
      eq(c.note !== null, !!r.note, `note Runde ${index}`);
      if (halts) await haltHere('resolution');
    }
  }
  // Runde verlassen
  const label = ctrl.control.nextLabel;
  const next = FLOW[index + 1];
  const want = !next ? 'Bilanz zeigen' : next.type === 'game' ? `Spiel ${FLOW.slice(0, index + 2).filter((r) => r.type === 'game').length} ankündigen` : next.media ? `${{ teams: 'Nachricht', news: 'Zeitung', call: 'Anruf', video: 'Video', board: 'Einblendung' }[next.media.kind]} zeigen` : 'Szenario zeigen';
  eq(label, want, `nextLabel am Ende von Runde ${index}`);
  await act({ type: 'next' });
  await ctrl.waitFor('nächste Runde', (c) => (c.state.round?.index ?? c.state.game?.index ?? -1) !== index || c.state.phase === 'final');
}

/** Wartet, bis die Serverzeit at erreicht ist (Uhrversatz aus serverNow). */
async function untilServer(at, g) {
  const offset = g.serverNow - Date.now();
  const wait = at - (Date.now() + offset);
  if (wait > 0) await sleep(wait + 50);
}

/** Kanal `game` des Beamers prüfen: höchstens alle 200 ms (kleine Toleranz für Netz-Laufzeit). */
function checkLiveThrottle(client, index, startsAt) {
  const msgs = client.games.filter((x) => x.g.index === index && x.g.startsAt === startsAt);
  check(msgs.length >= 2, `Kanal game: zu wenige Nachrichten (${msgs.length})`);
  for (let i = 1; i < msgs.length; i++) {
    const gap = msgs[i].g.serverNow - msgs[i - 1].g.serverNow;
    // Die letzte Nachricht (over: true direkt vor dem Ergebnis) darf früher kommen
    if (i < msgs.length - 1) check(gap >= 190, `Kanal game: zwei Nachrichten im Abstand von ${gap} ms`);
  }
  return msgs;
}

// ---------- Schritte ab dem Spielstart ----------

const playersPlan = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
let screen; // Beamer
let late; // Gerät, das während Spiel 1 beitritt
const gameIndices = FLOW.flatMap((r, i) => (r.type === 'game' ? [i] : []));
const voteIndices = FLOW.flatMap((r, i) => (r.type === 'vote' ? [i] : []));
const PLANS = [
  { A: playersPlan(1, 7), B: [8, 9, 10], C: [11, 12] },
  { A: playersPlan(1, 6), B: [7, 8, 9, 10], C: [11, 12] },
  { B: playersPlan(1, 9), C: [10, 11, 12] },
  { A: [1, 2, 3, 4], B: playersPlan(5, 12) },
  {}, // ohne Stimme: Wirkung 0, die Runde bekommt trotzdem ihren Punkt
  { B: playersPlan(1, 6), C: playersPlan(7, 12) },
];
const planFor = (index) => PLANS[voteIndices.indexOf(index) % PLANS.length];

const newSteps = [
  [
    'Spielstart: Ablauf, Schritte und erste Runde',
    async () => {
      screen = await new Client('Beamer', { k: PASSWORD, s: '', device: '' }).ready();
      const c = ctrl.control;
      const practiceOn = scenarioRaw.practiceRound !== false;
      if (!practiceOn) FLOW.splice(0, FLOW.length, ...FLOW.filter((r) => !r.practice));
      eq(hasPractice, practiceOn && FLOW.some((r) => r.practice), 'hasPractice');
      eq(c.steps.map((st) => st.index), FLOW.map((_, i) => i).filter((i) => !(roundAt(i).practice && !hasPractice)), 'ControlState.steps');
      eq(c.groups.reduce((a, b) => a + b, 0), 12, 'Gruppen zusammen 12');
      check(Math.max(...c.groups) - Math.min(...c.groups) <= 1, `Gruppen ungleich verteilt: ${canon(c.groups)}`);
      const first = FLOW.findIndex((r) => !(r.practice && !hasPractice));
      await nextTo(votePhases(roundAt(first))[0], first, 'erste Phase der ersten Runde');
      eq(ctrl.control.stepIndex, 0, 'stepIndex in der ersten Runde');
      eq(await players[0].emit('vote', { option: 'A' }), { ok: false, error: 'Die Abstimmung ist gerade nicht offen' }, 'Stimme vor voting');
    },
  ],
  [
    'Abstimmungsrunden bis zum ersten Spiel',
    async () => {
      for (const index of voteIndices.filter((i) => i < gameIndices[0])) {
        const first = !roundAt(index).practice && index === voteIndices.find((i) => !roundAt(i).practice);
        await playVoteRound(index, planFor(index), { halts: first });
      }
    },
  ],
  [
    'Spiel 1: Belege-Marathon mit 12 Handys, Neuverbindung, Beitritt im Spiel, Ende nach Zeit',
    async () => {
      const index = gameIndices[0];
      const round = roundAt(index);
      let s = ctrl.state;
      eq([s.phase, s.game?.kind, s.game?.number, s.game?.participants, s.game?.target, s.game?.startsAt, s.round], ['game_intro', 'tap', 1, 12, 360, null, null], 'game_intro Spiel 1');
      check(!JSON.stringify(s.game.texts).includes('[Ziel]'), '[Ziel] nicht eingesetzt');
      eq([ctrl.control.nextLabel, ctrl.control.game?.target], ['Spiel starten', 360], 'ControlState in game_intro');
      // Start und sofort zurück: Spiel verworfen
      await nextTo('game_live', index);
      s = await step({ type: 'back' }, 'zurück nach game_intro', (st) => st.phase === 'game_intro' && st.game.startsAt === null);
      s = await nextTo('game_live', index);
      const g = s.game;
      eq([g.participants, g.target, g.endsAt - g.startsAt], [12, 360, round.game.durationSec * 1000], 'GameView beim Start');
      for (const p of players) await p.waitFor('me.game beim Start', (c) => c.me?.game?.kind === 'tap' && c.me.game.playing);
      eq(ctrl.control.nextLabel, 'Spiel beenden', 'nextLabel in game_live');
      await untilServer(g.startsAt, g);
      // Spieler i meldet über 2,4 s ansteigend bis 30 + i (Spieler 12: 20), alle 400 ms
      const goal = (n) => (n === 12 ? 20 : 30 + n);
      for (let k = 1; k <= 6; k++) {
        for (const [i, p] of players.entries()) p.socket.emit('game:taps', { taps: Math.round((goal(i + 1) * k) / 6) });
        if (k === 3) {
          // Spieler 5 verliert die Verbindung und kommt mit derselben Kennung zurück
          players[4].close();
          const again = await new Client('Spieler 5 (neu verbunden)', { k: PASSWORD, s: code, device: 'durchlauf-5' }).ready();
          await again.waitFor('me nach Neuverbindung', (c) => c.me?.game);
          check(again.me.game.playing && again.me.game.taps > 0 && again.me.game.taps <= Math.round((goal(5) * 3) / 6), `me.game nach Neuverbindung: ${canon(again.me.game)}`);
          players[4] = again;
          // Neues Gerät tritt im Spiel bei: Gruppe ja, Mitspielen nein
          late = await new Client('Spät dabei', { k: PASSWORD, s: code, device: 'durchlauf-spaet' }).ready();
          eq(await late.emit('join', { name: 'Mara' }), { ok: true }, 'Beitritt im Spiel');
          await late.waitFor('me spät', (c) => c.me?.joined && c.me.game);
          eq([late.me.game.playing, late.me.game.taps, [0, 1, 2].includes(late.me.group)], [false, 0, true], 'me.game für Spät-Beigetretene');
          late.socket.emit('game:taps', { taps: 10 });
        }
        await sleep(400);
      }
      const total = players.reduce((a, _p, i) => a + goal(i + 1), 0);
      await screen.waitFor('Kanal game zeigt die Summe', (c) => c.games.at(-1)?.g.value === total, 3000);
      eq(screen.games.at(-1).g.participants, 12, 'Teilnehmende bleiben 12');
      // Ende von selbst bei endsAt + graceMs
      const result = await ctrl.waitFor('game_result nach Spielzeit', (c) => c.state.phase === 'game_result', g.endsAt - g.serverNow + round.game.graceMs + 5000);
      s = result.state;
      const msgs = checkLiveThrottle(screen, index, g.startsAt);
      check(msgs.at(-1).g.over === true, 'Letzte Nachricht vor dem Ergebnis ohne over: true');
      const r = s.game.result;
      eq([r.success, r.value, r.target, r.participants, r.top.map((t) => [t.number, t.value])], [true, total, 360, 12, [[11, 41], [10, 40], [9, 39]]], 'Ergebnis Spiel 1');
      check(!r.message.includes('[Anzahl]'), '[Anzahl] nicht eingesetzt');
      running = applyFx(running, gameFx(round, true));
      expectedHistory.push('Spiel 1');
      eq([s.history.map((h) => h.label), Object.fromEntries(s.kpis.map((k) => [k.key, k.value]))], [expectedHistory, running], 'Verlauf und Kennzahlen nach Spiel 1');
      await players[10].waitFor('Platz 1', (c) => c.me?.game?.rank === 1);
      eq([players[10].me.game.taps, late.me?.game?.playing], [41, false], 'eigenes Ergebnis');
      await haltHere('spiel1');
      await act({ type: 'next' });
      await ctrl.waitFor('Runde nach Spiel 1', (c) => c.state.round?.index === index + 1);
    },
  ],
  [
    'Abstimmungsrunden bis zum zweiten Spiel',
    async () => {
      for (const index of voteIndices.filter((i) => i > gameIndices[0] && i < gameIndices[1])) await playVoteRound(index, planFor(index));
    },
  ],
  [
    'Spiel 2: Phishing-Welle, 8 voll und 4 schwach, Schild bricht, Ende wenn alle fertig',
    async () => {
      const index = gameIndices[1];
      const round = roundAt(index);
      let s = ctrl.state;
      const n = 13; // 12 Spieler und die Spät-Beigetretene
      const red = round.game.redCount;
      const flugMin = round.game.redFlightMinMs;
      const needed = Math.ceil(red * n * round.game.shieldShare - 1e-9);
      eq([s.phase, s.game?.kind, s.game?.participants, s.game?.redTotal, s.game?.target], ['game_intro', 'phishing', n, red * n, needed], 'game_intro Spiel 2');
      s = await nextTo('game_live', index);
      const g = s.game;
      eq(g.endsAt - g.startsAt, round.game.maxDurationSec * 1000, 'Höchstdauer');
      await untilServer(g.startsAt, g);
      // Zwischenstände, dann die Läufe, sobald alle Meldungen gestartet sein können (plausibel: vor jeder liegt
      // mindestens der kürzeste Abstand). Spieler 9 bis 12 melden einen unvollständigen Lauf: zählt fürs Schild, ohne Platz.
      players.forEach((p) => p.socket.emit('game:phish', { closed: 1, leaked: 0 }));
      const minLauf = (red + round.game.greenCount) * round.game.gapMinMs * Math.min(1, round.game.gapEndFactor);
      await sleep(Math.max(9500, minLauf + 500));
      const runOf = (num) => (num <= 8 ? { totalMs: red * 450 + num * 100, closed: red, leaked: 0, greenTapped: 0 } : { totalMs: 2 * 500 + (red - 6) * flugMin, closed: 2, leaked: red - 6, greenTapped: 0 });
      for (const [i, p] of players.entries()) {
        eq(await p.emit('game:phishDone', runOf(i + 1)), { ok: true }, `phishDone Spieler ${i + 1}`);
        if (i === 0) eq(await p.emit('game:phishDone', runOf(1)), { ok: true }, 'phishDone zweimal');
      }
      eq(ctrl.state.phase, 'game_live', 'eine Person fehlt noch');
      eq(await late.emit('game:phishDone', { totalMs: 10, closed: red + 1, leaked: 0, greenTapped: 0 }), { ok: false, error: 'Ungültiges Ergebnis' }, 'unmögliches Ergebnis');
      eq(await late.emit('game:phishDone', { totalMs: red * flugMin, closed: 0, leaked: red, greenTapped: 0 }), { ok: true }, 'letzter Lauf');
      const result = await ctrl.waitFor('game_result, alle fertig', (c) => c.state.phase === 'game_result', 3000);
      s = result.state;
      const value = 8 * red + 4 * 2;
      const r = s.game.result;
      eq([r.success, r.value, r.redTotal, r.missed, r.target, r.top.map((t) => t.number)], [value >= needed, value, red * n, red * n - value, needed, [1, 2, 3]], 'Ergebnis Spiel 2');
      eq(await players[0].emit('game:phishDone', runOf(1)), { ok: false, error: 'Das Spiel ist schon ausgewertet' }, 'phishDone nach Spielende');
      check(screen.games.filter((x) => x.g.index === index).at(-1).g.over === true, 'over: true vor dem Ergebnis');
      await players[8].waitFor('ohne Platzierung', (c) => c.me?.game?.kind === 'phishing' && c.me.game.done);
      eq([players[8].me.game.ranked, players[0].me.game.rank], [false, 1], 'me.game in game_result');
      running = applyFx(running, gameFx(round, value >= needed));
      expectedHistory.push('Spiel 2');
      eq(Object.fromEntries(s.kpis.map((k) => [k.key, k.value])), running, 'Kennzahlen nach Spiel 2');
      await haltHere('spiel2');
      await act({ type: 'next' });
      await ctrl.waitFor('Runde nach Spiel 2', (c) => c.state.round?.index === index + 1);
    },
  ],
  [
    'Abstimmungsrunden bis zur Bilanz (eine ohne Stimme)',
    async () => {
      for (const index of voteIndices.filter((i) => i > gameIndices[1])) await playVoteRound(index, planFor(index));
    },
  ],
  [
    'Bilanz: Schlagzeile, Siegerehrung, Abschluss-Video',
    async () => {
      const s = await ctrl.waitFor('final', (c) => c.state.phase === 'final');
      const st = s.state;
      eq([st.round, st.game, st.votes, st.reveal], [null, null, null, null], 'Bilanz ohne Rundendaten');
      eq(st.final.values, running, 'Endwerte');
      eq(st.history.map((h) => h.label), expectedHistory, 'Verlauf in der Bilanz');
      const best = KPIS.reduce((a, k) => (running[k] > running[a] ? k : a), KPIS[0]);
      eq([st.final.ending, st.final.headline?.kpi, st.final.headline?.title], [null, best, scenarioRaw.final.headlines.titles[best]], 'Schlagzeile');
      eq(st.final.rounds.map((r) => [r.number, r.skipped, percents(r.shares)]), finalShares.map(([nr, sh]) => [nr, false, sh]), 'FinalView.rounds');
      eq(st.final.games.map((x) => [x.number, x.skipped, x.winner?.number]), [[1, false, 11], [2, false, 1]], 'FinalView.games');
      eq([st.media?.kind, ctrl.control.media?.canPlay, ctrl.control.canNext, ctrl.control.stepIndex], ['video', true, false, ctrl.control.steps.length], 'Abschluss-Video und ControlState');
      await step({ type: 'media', cmd: 'play' }, 'Abschluss-Video läuft', (x) => x.mediaPlay.playing);
      await step({ type: 'media', cmd: 'stop' }, 'Abschluss-Video gestoppt', (x) => !x.mediaPlay.playing);
      eq(await players[0].emit('vote', { option: 'A' }), { ok: false, error: 'Die Abstimmung ist gerade nicht offen' }, 'Stimme in final');
      await haltHere('final');
    },
  ],
  [
    'Reset ohne neuen Code: Geräte und Gruppen bleiben',
    async () => {
      const groups = players.map((p) => p.me.group);
      const s = await step({ type: 'reset', newCode: false }, 'Lobby mit gleichem Code', (st) => st.phase === 'lobby');
      eq([s.sessionCode, s.playerCount, s.round, s.game, s.final], [code, 13, null, null, null], 'Lobby nach Reset ohne neuen Code');
      eq(s.history.map((h) => h.label), ['Start'], 'Verlauf nach Reset');
      await expectExport(code, 13);
      for (const [i, p] of players.entries()) {
        await p.waitFor('me nach Reset', (c) => c.state?.phase === 'lobby' && c.me?.game === null);
        eq([...meBasics(p.me), p.me.group], [NAMES[i], i + 1, null, groups[i]], `me Spieler ${i + 1} nach Reset`);
      }
    },
  ],
];

steps.push(...newSteps);

function printResults() {
  console.log('\nErgebnis');
  for (const [name, ok, msg] of results) console.log(`  ${name}: ${ok ? 'ok' : `Fehler (${msg})`}`);
  const skipped = steps.length - results.length;
  if (skipped > 0 && !halt) console.log(`  ${skipped} weitere Schritte nicht ausgeführt`);
}

process.on('SIGINT', () => {
  closeAll();
  process.exit(0);
});

console.log(`Durchlauf gegen ${base}${halt ? `, Halt bei "${halt}"` : ''}`);
const t0 = Date.now();
let failed = false;
for (const [name, fn] of steps) {
  try {
    await fn();
    results.push([name, true, '']);
    console.log(`  ok      ${name}`);
  } catch (e) {
    results.push([name, false, e.message]);
    console.log(`  Fehler  ${name}: ${e.message}`);
    failed = true;
    break; // spätere Schritte bauen auf diesem Zustand auf
  }
}
printResults();
console.log(`Dauer: ${Math.round((Date.now() - t0) / 1000)} s`);
closeAll();
process.exit(failed ? 1 : 0);
