import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import type { ClientToServer, ControlAction, MeState, PublicState, ServerToClient } from '@nordlicht/shared';
import { CONNECT_MAX_FAILS, createApp } from '../src/app.js';
import type { Config } from '../src/config.js';

type Client = Socket<ServerToClient, ClientToServer>;

const scenarioPath = fileURLToPath(new URL('../../content/scenario.json', import.meta.url));
const PASSWORD = 'testtest';
const config: Config = { port: 0, publicBaseUrl: 'http://quiz.test', controlPin: '1234', appPassword: PASSWORD, devTools: false, dataDir: null, webDist: null };

let dir: string;
let server: Awaited<ReturnType<typeof createApp>>;
let url: string;
const clients: Client[] = [];

function client(auth: { k: string; s?: string; device?: string }): Client {
  const c: Client = connect(url, { auth: { s: '', device: '', ...auth }, transports: ['websocket'], forceNew: true, reconnection: false });
  clients.push(c);
  return c;
}

const connected = (c: Client) =>
  new Promise<void>((res, rej) => {
    if (c.connected) return res();
    c.once('connect', () => res());
    c.once('connect_error', rej);
  });

/** Wartet auf das erste Ereignis, das die Bedingung erfüllt. */
function waitFor<E extends 'state' | 'me' | 'control'>(c: Client, event: E, pred: (v: Parameters<ServerToClient[E]>[0]) => boolean, ms = 5000) {
  return new Promise<Parameters<ServerToClient[E]>[0]>((res, rej) => {
    const t = setTimeout(() => rej(new Error(`Zeitüberschreitung beim Warten auf ${event}`)), ms);
    const on = (v: never) => {
      if (!pred(v)) return;
      clearTimeout(t);
      c.off(event, on as never);
      res(v);
    };
    c.on(event, on as never);
  });
}

async function controller(): Promise<Client> {
  const c = client({ k: PASSWORD });
  await connected(c);
  expect(await c.emitWithAck('control:auth', { pin: '1234' })).toEqual({ ok: true });
  return c;
}
const action = (c: Client, a: ControlAction) => c.emitWithAck('control:action', a);

beforeAll(async () => {
  // Testdaten bleiben im Projektordner (.vorschau/ ist nicht im Git), nicht im System-Temp
  const base = fileURLToPath(new URL('../../.vorschau/test-tmp/', import.meta.url));
  mkdirSync(base, { recursive: true });
  dir = mkdtempSync(join(base, 'nordlicht-test-'));
  server = await createApp(config, { dataDir: join(dir, 'data'), scenarioPath, webDist: join(dir, 'kein-dist') });
  await server.app.listen({ port: 0, host: '127.0.0.1' });
  url = `http://127.0.0.1:${(server.app.server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  for (const c of clients) c.disconnect();
  await server?.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('Server', () => {
  it('lehnt ein falsches Passwort ab', async () => {
    const c = client({ k: 'falsch' });
    const err = await new Promise<Error>((res) => c.once('connect_error', res));
    expect(err.message).toBe('auth');
    expect(c.connected).toBe(false);
  });

  it('HTTP: health, info mit und ohne Passwort, Hinweis ohne web/dist, /dev gesperrt', async () => {
    expect(await (await fetch(`${url}/api/health`)).json()).toEqual({ ok: true });
    expect((await fetch(`${url}/api/info`)).status).toBe(401);
    expect((await fetch(`${url}/api/info`, { headers: { 'x-app-key': 'falsch' } })).status).toBe(401);
    const res = await fetch(`${url}/api/info`, { headers: { 'x-app-key': PASSWORD } });
    expect(res.status).toBe(200);
    const code = server.session.code;
    expect(await res.json()).toEqual({ joinUrl: `http://quiz.test/vote?s=${code}#k=${PASSWORD}`, sessionCode: code, devTools: false });
    const vote = await fetch(`${url}/vote`);
    expect(vote.status).toBe(503);
    expect(await vote.text()).toContain('npm run build');
    expect((await fetch(`${url}/dev`)).status).toBe(404);
  });

  it('/media: Medien ohne Passwort mit Range, andere Dateien im Ordner nicht', async () => {
    const media = join(dir, 'medien');
    mkdirSync(media, { recursive: true });
    writeFileSync(join(media, 'anruf.mp3'), Buffer.alloc(2000, 7));
    writeFileSync(join(media, 'LIESMICH.md'), '# intern');
    writeFileSync(join(media, 'notiz.txt'), 'intern');
    const srv = await createApp(config, { dataDir: join(dir, 'data-medien'), scenarioPath, webDist: join(dir, 'kein-dist'), mediaDir: media });
    await srv.app.listen({ port: 0, host: '127.0.0.1' });
    const base = `http://127.0.0.1:${(srv.app.server.address() as AddressInfo).port}`;
    try {
      const ganz = await fetch(`${base}/media/anruf.mp3`);
      expect(ganz.status).toBe(200);
      expect((await ganz.arrayBuffer()).byteLength).toBe(2000);
      const teil = await fetch(`${base}/media/anruf.mp3`, { headers: { range: 'bytes=0-99' } });
      expect(teil.status).toBe(206);
      expect((await teil.arrayBuffer()).byteLength).toBe(100);
      expect((await fetch(`${base}/media/LIESMICH.md`)).status).toBe(404);
      expect((await fetch(`${base}/media/notiz.txt`)).status).toBe(404);
      expect((await fetch(`${base}/media/fehlt.mp4`)).status).toBe(404);
      expect((await fetch(`${base}/media/..%2Fdata-medien%2Fsession.json`)).status).toBe(404);
    } finally {
      await srv.close();
    }
  });

  it('Beitritt und Stimme über echte Verbindungen, Control nur mit PIN', async () => {
    const screen = client({ k: PASSWORD });
    const firstState = waitFor(screen, 'state', () => true);
    await connected(screen);
    expect((await firstState).phase).toBe('lobby');

    // Control ohne PIN, mit falscher PIN
    expect(await action(screen, { type: 'next' })).toMatchObject({ ok: false });
    expect(await screen.emitWithAck('control:auth', { pin: '0000' })).toMatchObject({ ok: false });
    expect(server.session.phase).toBe('lobby');

    const phone = client({ k: PASSWORD, s: server.session.code, device: 'geraet-1' });
    const firstMe = waitFor(phone, 'me', () => true);
    await connected(phone);
    expect(await firstMe).toMatchObject({ joined: false });
    const joinedMe = waitFor(phone, 'me', (m: MeState) => m.joined);
    expect(await phone.emitWithAck('join', { name: ' Anna ' })).toEqual({ ok: true });
    expect(await joinedMe).toEqual({ joined: true, name: 'Anna', number: 1, vote: null, group: expect.any(Number), hint: null, game: null });
    await waitFor(screen, 'state', (s: PublicState) => s.playerCount === 1);

    // veralteter Session-Code: nicht beigetreten, Beitritt abgelehnt
    const stale = client({ k: PASSWORD, s: 'ZZZZ', device: 'geraet-alt' });
    const staleMe = waitFor(stale, 'me', () => true);
    await connected(stale);
    expect(await staleMe).toMatchObject({ joined: false });
    expect(await stale.emitWithAck('join', { name: 'Max' })).toMatchObject({ ok: false });

    const ctl = await controller();
    expect(await phone.emitWithAck('vote', { option: 'A' })).toMatchObject({ ok: false }); // lobby
    const controlSeen = waitFor(ctl, 'control', (c) => c.nextLabel === 'Abstimmung schließen');
    expect(await action(ctl, { type: 'next' })).toEqual({ ok: true });
    expect(await action(ctl, { type: 'next' })).toEqual({ ok: true });
    await controlSeen;
    const votedMe = waitFor(phone, 'me', (m: MeState) => m.vote === 'B');
    expect(await phone.emitWithAck('vote', { option: 'B' })).toEqual({ ok: true });
    await votedMe;
    const st = await waitFor(screen, 'state', (s: PublicState) => s.votes?.total === 1);
    expect(st.votes?.counts).toEqual({ A: 0, B: 1, C: 0 });
    expect(await phone.emitWithAck('vote', { option: 'Z' as never })).toMatchObject({ ok: false });
  });

  it('Lasttest: 50 Geräte treten bei und stimmen ab, alle Stimmen gezählt', async () => {
    const ctl = await controller();
    expect(await action(ctl, { type: 'reset', newCode: true })).toEqual({ ok: true });
    const code = server.session.code;
    const screen = client({ k: PASSWORD });
    await connected(screen);

    const t0 = performance.now();
    const phones = Array.from({ length: 50 }, (_, i) => client({ k: PASSWORD, s: code, device: `last-${i}` }));
    await Promise.all(phones.map(connected));
    const joins = await Promise.all(phones.map((p, i) => p.emitWithAck('join', { name: `Person ${i + 1}` })));
    expect(joins.every((r) => r.ok)).toBe(true);
    await waitFor(screen, 'state', (s: PublicState) => s.playerCount === 50);

    expect(await action(ctl, { type: 'next' })).toEqual({ ok: true });
    expect(await action(ctl, { type: 'next' })).toEqual({ ok: true });
    const keys = ['A', 'B', 'C'] as const;
    const acks = await Promise.all(phones.map((p, i) => p.emitWithAck('vote', { option: keys[i % 3]! })));
    expect(acks.every((r) => r.ok)).toBe(true);
    const st = await waitFor(screen, 'state', (s: PublicState) => s.votes?.total === 50);
    const ms = Math.round(performance.now() - t0);
    console.log(`Lasttest: 50 Verbindungen, Beitritt und Stimme in ${ms} ms`);
    expect(st.votes?.counts).toEqual({ A: 17, B: 17, C: 16 });
    expect(server.session.controlState().players).toHaveLength(50);
    expect(ms).toBeLessThan(10_000);

    // Gebündeltes Speichern: spätestens nach 500 ms auf der Platte
    await new Promise((r) => setTimeout(r, 700));
    const saved = JSON.parse(readFileSync(join(dir, 'data', 'session.json'), 'utf8'));
    expect(Object.keys(saved.rounds[0].votes)).toHaveLength(50); // Proberunde (Index 0): media, dann voting
    const archive = JSON.parse(readFileSync(join(dir, 'data', 'teilnehmende.json'), 'utf8'));
    const mine = archive.entries.filter((e: { code: string }) => e.code === code);
    expect(mine).toHaveLength(50);
    expect(mine[0]).toMatchObject({ number: 1, name: 'Person 1' });
    expect(typeof mine[0].joinedAt).toBe('string');
    expect(readdirSync(join(dir, 'data')).some((f) => /^teilnehmende-.+\.json$/.test(f))).toBe(false);
  });

  it('Reset ohne neuen Code: Geräte bleiben angemeldet, mit neuem Code fliegen alle raus', async () => {
    const ctl = await controller();
    expect(await action(ctl, { type: 'reset', newCode: true })).toEqual({ ok: true });
    const code = server.session.code;
    const phone = client({ k: PASSWORD, s: code, device: 'bleibt-1' });
    const firstMe = waitFor(phone, 'me', () => true);
    await connected(phone);
    await firstMe;
    expect(await phone.emitWithAck('join', { name: 'Berta' })).toEqual({ ok: true });
    expect(await action(ctl, { type: 'next' })).toEqual({ ok: true });
    expect(await action(ctl, { type: 'next' })).toEqual({ ok: true });
    expect(await phone.emitWithAck('vote', { option: 'A' })).toEqual({ ok: true });

    const lobbyMe = waitFor(phone, 'me', (m: MeState) => m.joined && m.vote === null);
    expect(await action(ctl, { type: 'reset', newCode: false })).toEqual({ ok: true });
    expect(await lobbyMe).toEqual({ joined: true, name: 'Berta', number: 1, vote: null, group: expect.any(Number), hint: null, game: null });
    expect(server.session.code).toBe(code);
    expect(server.session.publicState()).toMatchObject({ phase: 'lobby', playerCount: 1, votes: null });
    expect(await phone.emitWithAck('join', { name: 'Berta' })).toEqual({ ok: true }); // bleibt Nummer 1

    expect(await action(ctl, { type: 'reset' } as never)).toMatchObject({ ok: false });
    const outMe = waitFor(phone, 'me', (m: MeState) => !m.joined);
    expect(await action(ctl, { type: 'reset', newCode: true })).toEqual({ ok: true });
    expect(await outMe).toEqual({ joined: false, name: null, number: null, vote: null, group: null, hint: null, game: null });
    expect(server.session.code).not.toBe(code);
    expect(await phone.emitWithAck('join', { name: 'Berta' })).toMatchObject({ ok: false });
  });

  it('Namensarchiv geht nur an die Moderation, nie an Beamer oder Handys', async () => {
    const ctl = await controller();
    expect(await action(ctl, { type: 'reset', newCode: true })).toEqual({ ok: true });
    const screen = client({ k: PASSWORD });
    const phone = client({ k: PASSWORD, s: server.session.code, device: 'späher' });
    const seen: { client: string; event: string; payload: unknown }[] = [];
    screen.onAny((event, payload) => seen.push({ client: 'screen', event, payload }));
    phone.onAny((event, payload) => seen.push({ client: 'phone', event, payload }));
    await Promise.all([connected(screen), connected(phone)]);
    // Ein anderes Gerät tritt mit einem auffälligen Namen bei, der Späher selbst auch
    const other = client({ k: PASSWORD, s: server.session.code, device: 'geheim-1' });
    await connected(other);
    expect(await other.emitWithAck('join', { name: 'Geheimname' })).toEqual({ ok: true });
    expect(await phone.emitWithAck('join', { name: 'Späher' })).toEqual({ ok: true });
    // Der Späher versucht es mit Control-Aktionen ohne PIN
    expect(await action(phone, { type: 'clearParticipants' })).toMatchObject({ ok: false });
    expect(await action(screen, { type: 'clearParticipants' })).toMatchObject({ ok: false });
    const ctlSeen = await waitFor(ctl, 'control', (c) => c.participants.some((p) => p.name === 'Geheimname') && c.players.length === 2);
    expect(ctlSeen.participants.length).toBeGreaterThanOrEqual(2);
    expect(await action(ctl, { type: 'next' })).toEqual({ ok: true });
    await waitFor(screen, 'state', (s: PublicState) => s.phase === 'media');
    await waitFor(phone, 'state', (s: PublicState) => s.phase === 'media');

    expect(seen.length).toBeGreaterThan(0);
    expect(seen.filter((e) => e.event === 'control')).toEqual([]);
    const text = JSON.stringify(seen);
    expect(text).not.toContain('participants');
    expect(text).not.toContain('Geheimname');
    expect(text).not.toContain('Person 1'); // Name aus einem früheren Durchgang
    expect(text).not.toContain('joinedAt');
  });

  it('clearParticipants über Control: nur der laufende Durchgang bleibt', async () => {
    const ctl = await controller();
    const code = server.session.code;
    expect(server.session.archive.codes().size).toBeGreaterThan(1);
    const cleared = waitFor(ctl, 'control', (c) => c.participants.every((p) => p.code === code));
    expect(await action(ctl, { type: 'clearParticipants' })).toEqual({ ok: true });
    const c = await cleared;
    expect(c.participants.map((p) => p.name).sort()).toEqual(['Geheimname', 'Späher']);
    const saved = JSON.parse(readFileSync(join(dir, 'data', 'teilnehmende.json'), 'utf8'));
    expect(saved.entries.map((e: { code: string }) => e.code)).toEqual([code, code]);
  });

  it('lädt den gespeicherten Stand und legt kaputte Dateien beiseite', async () => {
    const data = join(dir, 'data');
    const again = await createApp(config, { dataDir: data, scenarioPath, webDist: join(dir, 'kein-dist') });
    expect(again.session.code).toBe(server.session.code);
    expect(again.session.publicState()).toEqual(server.session.publicState());
    expect(again.session.controlState()).toEqual(server.session.controlState());
    await again.close();

    const other = join(dir, 'data2');
    const first = await createApp(config, { dataDir: other, scenarioPath });
    await first.close();
    writeFileSync(join(other, 'session.json'), '{ kaputt');
    const fresh = await createApp(config, { dataDir: other, scenarioPath });
    expect(fresh.session.phase).toBe('lobby');
    expect(readdirSync(other).some((f) => /^session\.kaputt-.+\.json$/.test(f))).toBe(true);
    expect(existsSync(join(other, 'session.json'))).toBe(true);
    await fresh.close();

    writeFileSync(join(other, 'teilnehmende.json'), '{ kaputt');
    const fresh2 = await createApp(config, { dataDir: other, scenarioPath });
    expect(fresh2.session.controlState().participants).toEqual([]);
    expect(readdirSync(other).some((f) => /^teilnehmende\.kaputt-.+\.json$/.test(f))).toBe(true);
    await fresh2.close();
  });

  it('Namensarchiv mit zwei Codes übersteht Reset und Neustart', async () => {
    const data = join(dir, 'data3');
    const first = await createApp(config, { dataDir: data, scenarioPath });
    await first.app.listen({ port: 0, host: '127.0.0.1' });
    const base = `http://127.0.0.1:${(first.app.server.address() as AddressInfo).port}`;
    const open = (auth: { s?: string; device?: string }) => {
      const c: Client = connect(base, { auth: { k: PASSWORD, s: '', device: '', ...auth }, transports: ['websocket'], forceNew: true, reconnection: false });
      clients.push(c);
      return c;
    };
    const ctl = open({});
    await connected(ctl);
    expect(await ctl.emitWithAck('control:auth', { pin: '1234' })).toEqual({ ok: true });
    const codeA = first.session.code;
    const a1 = open({ s: codeA, device: 'w1-a' });
    await connected(a1);
    expect(await a1.emitWithAck('join', { name: 'Ada' })).toEqual({ ok: true });
    expect(await action(ctl, { type: 'reset', newCode: true })).toEqual({ ok: true });
    const codeB = first.session.code;
    expect(codeB).not.toBe(codeA);
    const b1 = open({ s: codeB, device: 'w2-b' });
    await connected(b1);
    expect(await b1.emitWithAck('join', { name: 'Bea' })).toEqual({ ok: true });
    const seen = await waitFor(ctl, 'control', (c) => c.participants.length === 2);
    expect(seen.participants.map((p) => [p.code, p.number, p.name])).toEqual([[codeB, 1, 'Bea'], [codeA, 1, 'Ada']]);
    await first.close(); // schreibt ausstehende Beitritte

    const second = await createApp(config, { dataDir: data, scenarioPath });
    expect(second.session.code).toBe(codeB);
    expect(second.session.controlState().participants.map((p) => [p.code, p.number, p.name])).toEqual([[codeB, 1, 'Bea'], [codeA, 1, 'Ada']]);
    expect(second.session.controlState().players).toEqual([{ number: 1, name: 'Bea', group: expect.any(Number) }]);
    await second.close();
  });
});

// ---- Beitritt nur mit Session-Code und Namensliste beim Reset ----

type Server = Awaited<ReturnType<typeof createApp>>;

async function startApp(name: string): Promise<{ srv: Server; base: string }> {
  const srv = await createApp(config, { dataDir: join(dir, name), scenarioPath, webDist: join(dir, 'kein-dist') });
  await srv.app.listen({ port: 0, host: '127.0.0.1' });
  return { srv, base: `http://127.0.0.1:${(srv.app.server.address() as AddressInfo).port}` };
}

/** Verbindung mit beliebigem Handshake, auch ganz ohne Passwort */
function open(base: string, auth: Record<string, string>): Client {
  const c: Client = connect(base, { auth, transports: ['websocket'], forceNew: true, reconnection: false });
  clients.push(c);
  return c;
}

/** Fehlermeldung der abgelehnten Verbindung */
const refused = (c: Client) =>
  new Promise<string>((res, rej) => {
    c.once('connect', () => rej(new Error('Verbindung wurde angenommen')));
    c.once('connect_error', (e) => res(e.message));
  });

async function moderation(base: string): Promise<Client> {
  const c = open(base, { k: PASSWORD, s: '', device: '' });
  await connected(c);
  expect(await c.emitWithAck('control:auth', { pin: '1234' })).toEqual({ ok: true });
  return c;
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const localStamp = (d: Date) =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}_${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;

describe('Beitritt nur mit Session-Code', () => {
  let a: { srv: Server; base: string };
  beforeAll(async () => {
    a = await startApp('code');
  });
  afterAll(async () => {
    await a.srv.close();
  });

  it('nur mit gültigem Code: state, me, join und vote gehen, Moderation bleibt gesperrt', async () => {
    const ctl = await moderation(a.base);
    const code = a.srv.session.code;
    // Kleinschreibung und Leerzeichen sind egal, k fehlt ganz
    const phone = open(a.base, { s: ` ${code.slice(0, 2).toLowerCase()} ${code.slice(2)} `, device: 'nur-code-1' });
    const firstState = waitFor(phone, 'state', () => true);
    const firstMe = waitFor(phone, 'me', () => true);
    await connected(phone);
    expect((await firstState).sessionCode).toBe(code);
    expect(await firstMe).toEqual({ joined: false, name: null, number: null, vote: null, group: null, hint: null, game: null });
    const joinedMe = waitFor(phone, 'me', (m: MeState) => m.joined);
    expect(await phone.emitWithAck('join', { name: 'Nora' })).toEqual({ ok: true });
    expect(await joinedMe).toEqual({ joined: true, name: 'Nora', number: 1, vote: null, group: expect.any(Number), hint: null, game: null });

    // k leer zählt wie ohne Passwort
    const second = open(a.base, { k: '', s: code, device: 'nur-code-2' });
    await connected(second);
    expect(await second.emitWithAck('join', { name: 'Olaf' })).toEqual({ ok: true });

    // Moderation: auch mit richtiger PIN abgelehnt
    const denied = { ok: false, error: 'Die Moderation geht nur mit dem App-Passwort' };
    expect(await phone.emitWithAck('control:auth', { pin: '1234' })).toEqual(denied);
    expect(await phone.emitWithAck('control:action', { type: 'next' })).toEqual(denied);
    expect(await phone.emitWithAck('control:action', { type: 'reset', newCode: true })).toEqual(denied);
    expect(a.srv.session.phase).toBe('lobby');

    expect(await action(ctl, { type: 'next' })).toEqual({ ok: true });
    expect(await action(ctl, { type: 'next' })).toEqual({ ok: true });
    const votedMe = waitFor(phone, 'me', (m: MeState) => m.vote === 'C');
    expect(await phone.emitWithAck('vote', { option: 'C' })).toEqual({ ok: true });
    await votedMe;
    expect(a.srv.session.controlState().counts).toEqual({ A: 0, B: 0, C: 1 });
    // Beitrittsadresse mit Passwort bleibt geschützt
    expect((await fetch(`${a.base}/api/info`)).status).toBe(401);
  });

  it('falscher oder veralteter Code: code; kein Code und kein Passwort: auth', async () => {
    const ctl = await moderation(a.base);
    expect(await refused(open(a.base, { s: 'ZZZZZ', device: 'x-1' }))).toBe('code');
    expect(await refused(open(a.base, { k: 'falsch', s: 'ZZZZZ', device: 'x-2' }))).toBe('code');
    expect(await refused(open(a.base, { s: '', device: 'x-3' }))).toBe('auth');
    expect(await refused(open(a.base, {}))).toBe('auth');
    expect(await refused(open(a.base, { k: 'falsch', s: '', device: '' }))).toBe('auth');
    // gültiger Code ohne Geräte-Kennung ist keine Teilnehmer-Verbindung
    expect(await refused(open(a.base, { s: a.srv.session.code, device: '' }))).toBe('auth');

    const oldCode = a.srv.session.code;
    const phone = open(a.base, { s: oldCode, device: 'alt-1' });
    await connected(phone);
    expect(await phone.emitWithAck('join', { name: 'Paul' })).toEqual({ ok: true });
    const outMe = waitFor(phone, 'me', (m: MeState) => !m.joined);
    expect(await action(ctl, { type: 'reset', newCode: true })).toEqual({ ok: true });
    await outMe; // fliegt raus wie bisher
    expect(await phone.emitWithAck('join', { name: 'Paul' })).toMatchObject({ ok: false });
    phone.disconnect();
    expect(await refused(open(a.base, { s: oldCode, device: 'alt-1' }))).toBe('code');
    // mit Passwort bleibt ein veralteter Code eine Verbindung mit me.joined=false
    const withKey = open(a.base, { k: PASSWORD, s: oldCode, device: 'alt-2' });
    const staleMe = waitFor(withKey, 'me', () => true);
    await connected(withKey);
    expect(await staleMe).toMatchObject({ joined: false });
  });

  it(`nach ${CONNECT_MAX_FAILS} Fehlversuchen je Minute: rate, mit Passwort geht es weiter`, async () => {
    const b = await startApp('rate');
    try {
      for (let i = 0; i < CONNECT_MAX_FAILS; i++) {
        expect(await refused(open(b.base, i % 2 ? { s: 'QQQQQ', device: `r-${i}` } : {}))).toBe(i % 2 ? 'code' : 'auth');
      }
      expect(await refused(open(b.base, {}))).toBe('rate');
      // auch ein richtiger Code wird in dieser Minute abgelehnt, sonst ließe er sich weiter erraten
      expect(await refused(open(b.base, { s: b.srv.session.code, device: 'r-gut' }))).toBe('rate');
      const ok = open(b.base, { k: PASSWORD, s: b.srv.session.code, device: 'r-gut' });
      await connected(ok);
      expect(ok.connected).toBe(true);
    } finally {
      await b.srv.close();
    }
  });
});

describe('Namensliste beim Reset', () => {
  let a: { srv: Server; base: string };
  const names = ['Jörg', '=SUMME(A1)', 'Zoë "Zo"', '-minus', '@at', '+plus', 'Ana; Lena'];
  beforeAll(async () => {
    a = await startApp('namen');
  });
  afterAll(async () => {
    await a.srv.close();
  });

  const files = () => {
    const d = join(dir, 'namen', 'namenslisten');
    return existsSync(d) ? readdirSync(d).sort() : [];
  };

  it('Reset mit Namen schreibt eine CSV mit BOM, CRLF, Kopfzeile, Umlauten und Formel-Schutz', async () => {
    const ctl = await moderation(a.base);
    const code = a.srv.session.code;
    for (const [i, name] of names.entries()) {
      const p = open(a.base, { s: code, device: `n-${i}` });
      await connected(p);
      expect(await p.emitWithAck('join', { name })).toEqual({ ok: true });
    }
    expect(await action(ctl, { type: 'next' })).toEqual({ ok: true });
    expect(files()).toEqual([]);

    const t0 = new Date();
    const seen = waitFor(ctl, 'control', (c) => c.lastExport !== null);
    expect(await action(ctl, { type: 'reset', newCode: true })).toEqual({ ok: true });
    const t1 = new Date();
    const list = files();
    expect(list).toHaveLength(1);
    const file = list[0]!;
    expect(file).toMatch(new RegExp(`^nordlicht-namen-${code}-\\d{4}-\\d{2}-\\d{2}_\\d{6}\\.csv$`));
    expect([localStamp(t0), localStamp(t1)]).toContain(file.slice(`nordlicht-namen-${code}-`.length, -4));
    expect((await seen).lastExport).toEqual({ file, count: names.length });
    expect(a.srv.session.controlState().lastExport).toEqual({ file, count: names.length });

    const bytes = readFileSync(join(dir, 'namen', 'namenslisten', file));
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = bytes.toString('utf8').slice(1);
    expect(text.endsWith('\r\n')).toBe(true);
    expect(text.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    const lines = text.split('\r\n').slice(0, -1);
    expect(lines[0]).toBe('"Code";"Nummer";"Vorname";"Beitritt"');
    expect(lines).toHaveLength(names.length + 1);
    expect(lines.slice(1).map((l) => l.replace(/;"[^"]*"$/, ''))).toEqual([
      `"${code}";"1";"Jörg"`,
      `"${code}";"2";"'=SUMME(A1)"`,
      `"${code}";"3";"Zoë ""Zo"""`,
      `"${code}";"4";"'-minus"`,
      `"${code}";"5";"'@at"`,
      `"${code}";"6";"'+plus"`,
      `"${code}";"7";"Ana; Lena"`,
    ]);
    expect(lines[1]).toMatch(/;"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z"$/);
    // Archiv bleibt unverändert bestehen
    const archive = JSON.parse(readFileSync(join(dir, 'namen', 'teilnehmende.json'), 'utf8'));
    expect(archive.entries.filter((e: { code: string }) => e.code === code)).toHaveLength(names.length);
    expect(readdirSync(join(dir, 'namen', 'namenslisten')).some((f) => f.includes('.tmp'))).toBe(false);
  });

  it('Reset ohne Namen schreibt keine Datei, lastExport bleibt', async () => {
    const ctl = await moderation(a.base);
    const before = files();
    const last = a.srv.session.controlState().lastExport;
    expect(last).not.toBeNull();
    expect(a.srv.session.controlState().players).toEqual([]);
    expect(await action(ctl, { type: 'reset', newCode: false })).toEqual({ ok: true });
    expect(await action(ctl, { type: 'reset', newCode: true })).toEqual({ ok: true });
    expect(files()).toEqual(before);
    expect(a.srv.session.controlState().lastExport).toEqual(last);
  });

  it('Reset ohne neuen Code speichert ebenfalls, der Code steht im Dateinamen', async () => {
    const ctl = await moderation(a.base);
    const code = a.srv.session.code;
    const p = open(a.base, { k: PASSWORD, s: code, device: 'gleich-1' });
    await connected(p);
    expect(await p.emitWithAck('join', { name: 'Rita' })).toEqual({ ok: true });
    expect(await action(ctl, { type: 'reset', newCode: false })).toEqual({ ok: true });
    const last = a.srv.session.controlState().lastExport!;
    expect(last.count).toBe(1);
    expect(last.file.startsWith(`nordlicht-namen-${code}-`)).toBe(true);
    expect(files()).toContain(last.file);
  });

  it('Schreibfehler bricht den Reset nicht ab', async () => {
    const b = await startApp('kaputt');
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      writeFileSync(join(dir, 'kaputt', 'namenslisten'), 'Ich bin eine Datei, kein Ordner');
      const ctl = await moderation(b.base);
      const code = b.srv.session.code;
      const p = open(b.base, { s: code, device: 'k-1' });
      await connected(p);
      expect(await p.emitWithAck('join', { name: 'Sven' })).toEqual({ ok: true });
      expect(await action(ctl, { type: 'next' })).toEqual({ ok: true });
      expect(await action(ctl, { type: 'reset', newCode: true })).toEqual({ ok: true });
      expect(b.srv.session.phase).toBe('lobby');
      expect(b.srv.session.code).not.toBe(code);
      expect(b.srv.session.controlState().lastExport).toBeNull();
      expect(err.mock.calls.some((c) => String(c[0]).includes('Namensliste'))).toBe(true);
      expect(readFileSync(join(dir, 'kaputt', 'namenslisten'), 'utf8')).toBe('Ich bin eine Datei, kein Ordner');
    } finally {
      err.mockRestore();
      await b.srv.close();
    }
  });
});
