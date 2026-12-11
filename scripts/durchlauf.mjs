#!/usr/bin/env node
// Spielt die Nordlicht-Simulation gegen einen laufenden Server einmal komplett durch und prüft
// nach jedem Schritt den PublicState. PIN und Passwort kommen aus nordlicht/.env.
//
//   node scripts/durchlauf.mjs [Adresse] [--halt=<Schritt>]
//
// Adresse: Standard http://localhost:3200
// --halt=<Schritt>: bleibt im genannten Zustand stehen und hält die Verbindungen offen (Ende mit Strg+C).
// Schritte: lobby, intro, voting, probe, revealed, folge, final
//   (intro und voting: erste Runde im Ablauf; probe: Verlauf der Proberunde, nur mit practiceRound: true;
//    revealed: Verlauf von Runde 2 mit 6 zu 6; folge: Verlauf von Runde 4 ohne Stimme, mit Spätfolgen aus 2A und 3A)
//
// Ablauf je Runde: intro → voting → Schließen → revealed (Verlauf), immer ohne Zwischenschritt.
// Es gibt keinen Gewinner: Jede Stimme zählt anteilig, das Skript prüft die gerundeten Wirkungen.
// Ob die Proberunde läuft, liest das Skript aus PublicState.hasPractice (practiceRound in der Inhaltsdatei).
// Reaktionen sind ausgeschaltet (showReactions: false), das Skript prüft, dass keine Reaktion erscheint.
//
// Spieler 12 tritt ohne Passwort nur mit dem Session-Code bei (Beitritt ohne QR-Code).
//
// Achtung: Das Skript setzt die laufende Session zurück und trägt Testnamen ins Namensarchiv ein
// (data/teilnehmende.json). Wegräumen in /control oder mit der Aktion clearParticipants.
// Jeder Reset legt außerdem die Namensliste des endenden Durchgangs als CSV in data/namenslisten/ ab.

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { io } from 'socket.io-client';

const HALTS = ['lobby', 'intro', 'voting', 'probe', 'revealed', 'folge', 'final'];
const STALE = 'Diese Session ist vorbei. Bitte scannt den aktuellen QR-Code.';
const NO_MODERATION = 'Die Moderation geht nur mit dem App-Passwort';
const CODE_ONLY = 12; // Spieler 12 verbindet sich ohne Passwort, nur mit dem Session-Code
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
  const path = resolve(import.meta.dirname, '..', '.env');
  const out = {};
  if (existsSync(path)) {
    for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
      const m = /^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=\s*(.*?)\s*$/.exec(raw);
      if (!m || raw.trim().startsWith('#')) continue;
      let v = m[2];
      if (v.length >= 2 && (v[0] === '"' || v[0] === "'") && v.endsWith(v[0])) v = v.slice(1, -1);
      out[m[1]] = v;
    }
  }
  // Wie beim Server: gesetzte Prozessvariablen haben Vorrang
  for (const k of ['APP_PASSWORD', 'CONTROL_PIN']) if (process.env[k]) out[k] = process.env[k];
  return out;
}
const env = readEnv();
const PASSWORD = env.APP_PASSWORD;
const PIN = env.CONTROL_PIN;
if (!PASSWORD || !PIN) {
  console.error('APP_PASSWORD oder CONTROL_PIN fehlt in nordlicht/.env');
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
    this.socket = io(base, { auth, transports: ['websocket'], forceNew: true, reconnection: false, timeout: 5000 });
    this.socket.on('state', (s) => (this.state = s));
    this.socket.on('me', (m) => (this.me = m));
    this.socket.on('control', (c) => (this.control = c));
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
let haltedVoting = false;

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

/** Runde von intro bis voting öffnen und prüfen */
async function openVoting(index, allowed) {
  const s = await step({ type: 'next' }, `voting Runde ${index}`, (st) => st.phase === 'voting' && st.round?.index === index);
  eq(s.votes, { total: 0, counts: Object.fromEntries(allowed.map((k) => [k, 0])) }, 'votes beim Öffnen');
  eq(ctrl.control.nextLabel, 'Abstimmung schließen', 'nextLabel in voting');
}

const percents = (shares) => shares.map((x) => [x.key, x.percent]);

/** Verlauf einer Runde prüfen (Phase revealed, ohne Reaktion) */
function expectRevealed(s, index, { shares, effects, after, delayed }) {
  eq([s.phase, s.round?.index, s.reaction], ['revealed', index, null], `Verlauf Runde ${index}`);
  eq(percents(s.reveal.shares), shares, `Anteile in Runde ${index}`);
  eq(s.reveal.shares.reduce((a, x) => a + x.percent, 0), shares.some(([, p]) => p > 0) ? 100 : 0, `Summe der Anteile in Runde ${index}`);
  eq(s.reveal.effects, effects, `Wirkung in Runde ${index}`);
  eq(s.reveal.after, after, `Werte nach Runde ${index}`);
  eq(s.reveal.delayed, delayed, `Spätfolgen in Runde ${index}`);
  check(!('option' in s.reveal) && !('winner' in s.votes) && !('tie' in s.votes), `Felder der alten Mehrheitsregel in Runde ${index}`);
  expectKpis(s, after);
}

/** Aus dem Verlauf mit "Nächste Runde" ins intro der nächsten Runde, ohne Reaktion dazwischen */
async function leaveRound(nextIndex) {
  eq([ctrl.control.canNext, ctrl.control.nextLabel], [true, 'Nächste Runde'], 'ControlState im Verlauf');
  const s = await step({ type: 'next' }, `intro Runde ${nextIndex}`, (st) => st.phase === 'intro' && st.round?.index === nextIndex);
  eq(s.votes, null, 'votes in intro');
  check(s.reveal === null && s.reaction === null, 'reveal/reaction in intro nicht leer');
  return s;
}

/** Abstimmung schließen: immer direkt der Verlauf, auch ohne Stimme */
async function closeToReveal(index, expected) {
  const s = await step({ type: 'next' }, `Verlauf Runde ${index}`, (st) => st.phase !== 'voting');
  expectRevealed(s, index, expected);
  return s;
}

/**
 * Erste Abstimmung im Ablauf (Proberunde oder Runde 1): 7 / 3 / 2 mit geänderter Stimme.
 * Hält bei "voting", wenn das der erste Halt dieser Art ist.
 */
async function voteSevenThreeTwo() {
  await castVotes({ A: [1, 2, 3, 4, 5, 6, 7], B: [8, 9] });
  await waitCounts({ A: 7, B: 2, C: 0 });
  if (!haltedVoting) {
    haltedVoting = true;
    await haltHere('voting');
  }
  await castVotes({ B: [10, 12], C: [11] });
  await players[11].waitFor('me.vote B', (c) => c.me.vote === 'B');
  await waitCounts({ A: 7, B: 4, C: 1 });
  await castVotes({ C: [12] }); // Spieler 12 ändert seine Stimme
  await players[11].waitFor('me.vote C', (c) => c.me.vote === 'C');
  await waitCounts({ A: 7, B: 3, C: 2 });
  eq(await players[0].emit('vote', { option: 'D' }), { ok: false, error: 'Diese Option steht nicht zur Wahl' }, 'Stimme für D');
}

const firstIndex = () => (hasPractice ? 0 : 1);
const withProbe = (labels) => (hasPractice ? ['Start', 'Probe', ...labels.slice(1)] : labels);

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
      eq([c.canNext, c.canBack, c.canSkip, c.nextLabel, c.players.length], [true, false, false, 'Spiel starten', 0], 'ControlState in lobby');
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
      eq(stale.me, { joined: false, name: null, number: null, vote: null }, 'me mit altem Code');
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
        eq(p.me, { joined: true, name: NAMES[i - 1], number: i, vote: null }, `me Spieler ${i}`);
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
  [
    'Spielstart: erste Runde je nach practiceRound',
    async () => {
      const s = await step({ type: 'next' }, 'intro der ersten Runde', (st) => st.phase === 'intro');
      eq(s.round.index, firstIndex(), 'erste Runde nach der Lobby');
      eq([s.round.practice, s.round.number, s.round.total, s.round.options.length, s.votes], hasPractice ? [true, null, 5, 3, null] : [false, 1, 5, 3, null], 'RoundView der ersten Runde');
      eq(ctrl.control.nextLabel, 'Frage zeigen', 'nextLabel in intro');
      eq(await players[0].emit('vote', { option: 'A' }), { ok: false, error: 'Die Abstimmung ist gerade nicht offen' }, 'Stimme in intro');
      eq(historyLabels(s), ['Start'], 'Verlauf beim Start');
      await haltHere('intro');
    },
  ],
  [
    'Proberunde: anteilig, zählt nicht (nur mit practiceRound: true)',
    async () => {
      if (!hasPractice) return;
      await openVoting(0, ['A', 'B', 'C']);
      await voteSevenThreeTwo();
      // Probe: A Z+5, B U+5, C P+5 → Z 35/12 = 2,92; U 15/12 = 1,25; P 10/12 = 0,83
      let s = await closeToReveal(0, { shares: [['A', 58], ['B', 25], ['C', 17]], effects: { U: 1, P: 1, Z: 3 }, after: { U: 51, P: 51, Z: 53 }, delayed: [] });
      eq(s.votes.total, 12, 'Stimmen Proberunde');
      eq(historyLabels(s), ['Start', 'Probe'], 'Verlauf nach der Proberunde');
      eq(s.history[1].practice, true, 'Probe-Punkt practice');
      await players[0].waitFor('Verlauf auf dem Handy', (c) => c.state?.phase === 'revealed' && c.state.round?.index === 0);
      await haltHere('probe');
      s = await leaveRound(1);
      expectKpis(s, { U: 50, P: 50, Z: 50 }); // Proberunde zählt nicht
      eq([s.round.number, s.round.practice], [1, false], 'RoundView Runde 1');
    },
  ],
  [
    'Runde 1: 7/3/2 anteilig, kein override, Zurück nimmt die Wirkung zurück',
    async () => {
      await openVoting(1, ['A', 'B', 'C']);
      await voteSevenThreeTwo();
      // A U10 P5 Z5, B U5 Z10, C U15 Z−10: U 115/12 = 9,58; P 35/12 = 2,92; Z 45/12 = 3,75
      const r1 = { shares: [['A', 58], ['B', 25], ['C', 17]], effects: { U: 10, P: 3, Z: 4 }, after: { U: 60, P: 53, Z: 54 }, delayed: [] };
      let s = await closeToReveal(1, r1);
      eq(historyLabels(s), withProbe(['Start', 'Runde 1']), 'Verlauf nach Runde 1');
      const c = ctrl.control;
      eq([c.canNext, c.canSkip, c.nextLabel, 'canOverride' in c], [true, true, 'Nächste Runde', false], 'ControlState im Verlauf');
      eq(await act({ type: 'override', option: 'A' }, false), { ok: false, error: 'Unbekannte Aktion' }, 'Aktion override');
      eq(await players[0].emit('vote', { option: 'B' }), { ok: false, error: 'Die Abstimmung ist gerade nicht offen' }, 'Stimme nach dem Schließen');

      s = await step({ type: 'back' }, 'Zurück in die Abstimmung', (st) => st.phase === 'voting');
      eq(s.votes, { total: 12, counts: { A: 7, B: 3, C: 2 } }, 'voting nach Zurück');
      eq([s.reveal, historyLabels(s)], [null, withProbe(['Start'])], 'Verlauf nach Zurück');
      expectKpis(s, { U: 50, P: 50, Z: 50 });
      await players[0].waitFor('me.vote nach Zurück', (cl) => cl.state?.phase === 'voting' && cl.me.vote === 'A');
      await closeToReveal(1, r1);
      await leaveRound(2);
    },
  ],
  [
    'Runde 2: 6 zu 6, Rundung 0,5 weg von null',
    async () => {
      await openVoting(2, ['A', 'B', 'C']);
      await castVotes({ A: [1, 2, 3, 4, 5, 6], C: [7, 8, 9, 10, 11, 12] });
      await waitCounts({ A: 6, B: 0, C: 6 });
      // A U5 Z5, C U10 Z10: U 90/12 = 7,5 → 8; Z 7,5 → 8
      const s = await closeToReveal(2, { shares: [['A', 50], ['B', 0], ['C', 50]], effects: { U: 8, P: 0, Z: 8 }, after: { U: 68, P: 53, Z: 62 }, delayed: [] });
      eq(historyLabels(s), withProbe(['Start', 'Runde 1', 'Runde 2']), 'Verlauf nach Runde 2');
      await haltHere('revealed');
      await leaveRound(3);
    },
  ],
  [
    'Runde 3: Spätfolge aus 1A mit 58 %, Spieler verbindet neu',
    async () => {
      await openVoting(3, ['A', 'B', 'C']);
      await castVotes({ B: [1, 2, 3, 4, 5, 6, 7, 8], A: [9, 10], C: [11, 12] });
      await waitCounts({ A: 2, B: 8, C: 2 });

      // Spieler 5 verliert die Verbindung und kommt mit derselben Geräte-Kennung zurück
      players[4].close();
      await sleep(200);
      const again = await new Client('Spieler 5 (neu verbunden)', { k: PASSWORD, s: code, device: 'durchlauf-5' }).ready();
      await again.waitFor('me', (c) => c.me);
      eq(again.me, { joined: true, name: 'Emma', number: 5, vote: 'B' }, 'me nach Neuverbindung');
      players[4] = again;
      await sleep(300);
      eq([ctrl.state.playerCount, ctrl.state.votes.total, ctrl.state.votes.counts.B], [12, 12, 8], 'Zählung nach Neuverbindung');

      // eigene Wirkung: U −10/12 = −0,83; Z (80−20)/12 = 5; Spätfolge 1A: Z −10 · 7/12 = −5,83
      // erst die Summe wird gerundet: U −0,83 → −1; Z −0,83 → −1
      await closeToReveal(3, {
        shares: [['A', 17], ['B', 67], ['C', 16]],
        effects: { U: -1, P: 0, Z: -1 },
        after: { U: 67, P: 53, Z: 61 },
        delayed: [{ fromRoundTitle: 'Angebot', fromOption: 'A', fromLabel: 'Lösung in 2 Wochen versprechen', text: 'Zeitdruck: Der KI-Fehler trifft härter', effects: { Z: -6 }, percent: 58 }],
      });
      await leaveRound(4);
    },
  ],
  [
    'Runde 4: ohne Stimme, Spätfolgen aus 2A (50 %) und 3A (17 %)',
    async () => {
      await openVoting(4, ['A', 'B', 'C']);
      // 2A: P −20 · 6/12 = −10, Z −15 · 6/12 = −7,5; 3A: P −10 · 2/12 = −1,67 → P −11,67 → −12, Z −7,5 → −8
      const s = await closeToReveal(4, {
        shares: [['A', 0], ['B', 0], ['C', 0]],
        effects: { U: 0, P: -12, Z: -8 },
        after: { U: 67, P: 41, Z: 53 },
        delayed: [
          { fromRoundTitle: 'Daten', fromOption: 'A', fromLabel: 'Trotzdem nutzen, geht schneller', text: 'Datenschutz-Panne wird publik', effects: { P: -10, Z: -8 }, percent: 50 },
          { fromRoundTitle: 'KI-Fehler', fromOption: 'A', fromLabel: 'Leise beheben', text: 'Vertuschter Fehler landet in der Zeitung', effects: { P: -2 }, percent: 17 },
        ],
      });
      eq(s.votes, { total: 0, counts: { A: 0, B: 0, C: 0 } }, 'Stimmen in Runde 4');
      await haltHere('folge');
      await leaveRound(5);
    },
  ],
  [
    'Runde 5 übersprungen',
    async () => {
      eq(ctrl.control.canSkip, true, 'canSkip in intro');
      await step({ type: 'skipRound' }, 'final nach Überspringen', (st) => st.phase === 'final');
    },
  ],
  [
    'Bilanz',
    async () => {
      const s = ctrl.state;
      eq([s.round, s.votes, s.reveal, s.reaction], [null, null, null, null], 'Bilanz ohne Rundendaten');
      eq(historyLabels(s), withProbe(['Start', 'Runde 1', 'Runde 2', 'Runde 3', 'Runde 4']), 'Verlauf in der Bilanz');
      expectKpis(s, { U: 67, P: 41, Z: 53 });
      eq([s.final.values, s.final.average, s.final.ending], [
        { U: 67, P: 41, Z: 53 },
        53.7,
        { title: 'Nordlicht testet KI im Kundenservice', text: 'Solide, aber da wäre mehr drin gewesen.' },
      ], 'FinalView: Werte, Durchschnitt, Ende');
      eq(s.final.rounds.map((r) => [r.number, r.skipped, percents(r.shares)]), [
        [1, false, [['A', 58], ['B', 25], ['C', 17]]],
        [2, false, [['A', 50], ['B', 0], ['C', 50]]],
        [3, false, [['A', 17], ['B', 67], ['C', 16]]],
        [4, false, [['A', 0], ['B', 0], ['C', 0]]],
        [5, true, []],
      ], 'FinalView.rounds');
      eq(s.final.rounds[0].shares[0].label, 'Lösung in 2 Wochen versprechen', 'Titel in FinalView.rounds');
      check(!('path' in s.final) && !('decisions' in s.final), 'FinalView enthält noch path oder decisions');
      const c = ctrl.control;
      eq([c.canNext, c.canBack, c.canSkip, c.nextLabel], [false, true, false, 'Spiel beendet'], 'ControlState in final');
      eq(await players[0].emit('vote', { option: 'A' }), { ok: false, error: 'Die Abstimmung ist gerade nicht offen' }, 'Stimme in final');
      await haltHere('final');
    },
  ],
  [
    'Reset ohne neuen Code: Geräte bleiben angemeldet',
    async () => {
      const s = await step({ type: 'reset', newCode: false }, 'Lobby mit gleichem Code', (st) => st.phase === 'lobby');
      eq([s.sessionCode, s.playerCount, s.round, s.votes, s.final], [code, 12, null, null, null], 'Lobby nach Reset ohne neuen Code');
      eq(historyLabels(s), ['Start'], 'Verlauf nach Reset ohne neuen Code');
      eq(ctrl.control.players.map((p) => p.name), NAMES, 'Namensliste nach Reset ohne neuen Code');
      await expectExport(code, 12);
      for (const [i, p] of players.entries()) {
        await p.waitFor('me nach Reset', (c) => c.state?.phase === 'lobby' && c.me?.vote === null);
        eq(p.me, { joined: true, name: NAMES[i], number: i + 1, vote: null }, `me Spieler ${i + 1} nach Reset`);
      }
      await openVotingAfterReset();
    },
  ],
];

/** Nach dem Reset ohne neuen Code: erste Runde öffnen, ein Spieler stimmt ohne neuen Beitritt ab */
async function openVotingAfterReset() {
  await step({ type: 'next' }, 'intro der ersten Runde', (st) => st.phase === 'intro' && st.round?.index === firstIndex());
  await openVoting(firstIndex(), ['A', 'B', 'C']);
  await castVotes({ B: [3] });
  await waitCounts({ A: 0, B: 1, C: 0 });
}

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
closeAll();
process.exit(failed ? 1 : 0);
