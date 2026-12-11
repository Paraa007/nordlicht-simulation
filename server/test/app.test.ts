import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import type { ClientToServer, ControlAction, MeState, PublicState, ServerToClient } from '@nordlicht/shared';
import { createApp } from '../src/app.js';
import type { Config } from '../src/config.js';

type Client = Socket<ServerToClient, ClientToServer>;

const scenarioPath = fileURLToPath(new URL('../../content/scenario.json', import.meta.url));
const PASSWORD = 'testtest';
const config: Config = { port: 0, publicBaseUrl: 'http://quiz.test', controlPin: '1234', appPassword: PASSWORD, devTools: false };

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
  dir = mkdtempSync(join(tmpdir(), 'nordlicht-test-'));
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
    expect(await joinedMe).toEqual({ joined: true, name: 'Anna', number: 1, vote: null });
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
    expect(Object.keys(saved.rounds[1].votes)).toHaveLength(50); // Proberunde abgeschaltet, erste Runde ist Index 1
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
    expect(await lobbyMe).toEqual({ joined: true, name: 'Berta', number: 1, vote: null });
    expect(server.session.code).toBe(code);
    expect(server.session.publicState()).toMatchObject({ phase: 'lobby', playerCount: 1, votes: null });
    expect(await phone.emitWithAck('join', { name: 'Berta' })).toEqual({ ok: true }); // bleibt Nummer 1

    expect(await action(ctl, { type: 'reset' } as never)).toMatchObject({ ok: false });
    const outMe = waitFor(phone, 'me', (m: MeState) => !m.joined);
    expect(await action(ctl, { type: 'reset', newCode: true })).toEqual({ ok: true });
    expect(await outMe).toEqual({ joined: false, name: null, number: null, vote: null });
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
    await waitFor(screen, 'state', (s: PublicState) => s.phase === 'intro');
    await waitFor(phone, 'state', (s: PublicState) => s.phase === 'intro');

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
    expect(second.session.controlState().players).toEqual([{ number: 1, name: 'Bea' }]);
    await second.close();
  });
});
