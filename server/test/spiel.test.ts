import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { request } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import type { ClientToServer, ControlAction, GameLive, MeState, PublicState, ServerToClient } from '@nordlicht/shared';
import { createApp } from '../src/app.js';
import type { Config } from '../src/config.js';

// Spiele, Medien und Kompression über echte Verbindungen bzw. HTTP. Das Zeitverhalten (Drosselung,
// Spielende per Zeit) prüft hub.test.ts mit Fake-Timern; hier läuft der Countdown auf 0 Sekunden.

type Client = Socket<ServerToClient, ClientToServer>;
const PASSWORD = 'testtest';
const config: Config = { port: 0, publicBaseUrl: 'http://quiz.test', controlPin: '1234', appPassword: PASSWORD, devTools: false, dataDir: null, webDist: null };
const realScenario = fileURLToPath(new URL('../../content/scenario.json', import.meta.url));

let dir: string;
let srv: Awaited<ReturnType<typeof createApp>>;
let url: string;
const clients: Client[] = [];

function client(auth: { k?: string; s?: string; device?: string }): Client {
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
function waitFor<E extends 'state' | 'me' | 'control' | 'game'>(c: Client, event: E, pred: (v: Parameters<ServerToClient[E]>[0]) => boolean, ms = 5000) {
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
/** GET mit genau diesem Pfad, ohne dass ein Client ".." vorher auflöst. */
const rawGet = (path: string) =>
  new Promise<{ statusCode: number; body: string }>((res, rej) => {
    const u = new URL(url);
    const req = request({ host: u.hostname, port: u.port, path, method: 'GET' }, (r) => {
      let body = '';
      r.on('data', (c) => (body += c));
      r.on('end', () => res({ statusCode: r.statusCode ?? 0, body }));
    });
    req.on('error', rej);
    req.end();
  });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const action = (c: Client, a: ControlAction) => c.emitWithAck('control:action', a);

beforeAll(async () => {
  const base = fileURLToPath(new URL('../../.vorschau/test-tmp/', import.meta.url));
  mkdirSync(base, { recursive: true });
  dir = mkdtempSync(join(base, 'nordlicht-spiel-'));
  // Szenario ohne Countdown, damit Tipps sofort zählen
  const sc = JSON.parse(readFileSync(realScenario, 'utf8'));
  for (const r of sc.rounds) if (r.type === 'game') r.game.countdownSec = 0;
  mkdirSync(join(dir, 'content', 'media'), { recursive: true });
  writeFileSync(join(dir, 'content', 'scenario.json'), JSON.stringify(sc));
  writeFileSync(join(dir, 'content', 'media', 'clip.mp4'), Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256)));
  writeFileSync(join(dir, 'content', 'media', '.versteckt'), 'geheim');
  writeFileSync(join(dir, 'geheim.txt'), 'nicht ausliefern');
  // Kleine gebaute Oberfläche mit vorkomprimierten Dateien wie nach server/build.mjs
  const dist = join(dir, 'dist');
  mkdirSync(join(dist, 'assets'), { recursive: true });
  const html = `<!doctype html><html><body>${'Nordlicht '.repeat(300)}</body></html>`;
  const js = `console.log(${JSON.stringify('x'.repeat(5000))});`;
  writeFileSync(join(dist, 'index.html'), html);
  writeFileSync(join(dist, 'index.html.gz'), gzipSync(html));
  writeFileSync(join(dist, 'assets', 'app-1234.js'), js);
  writeFileSync(join(dist, 'assets', 'app-1234.js.gz'), gzipSync(js));

  srv = await createApp(config, { dataDir: join(dir, 'data'), scenarioPath: join(dir, 'content', 'scenario.json'), webDist: dist });
  await srv.app.listen({ port: 0, host: '127.0.0.1' });
  url = `http://127.0.0.1:${(srv.app.server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  for (const c of clients) c.disconnect();
  await srv?.close();
  rmSync(dir, { recursive: true, force: true });
});

async function controller(): Promise<Client> {
  const c = client({ k: PASSWORD });
  await connected(c);
  expect(await c.emitWithAck('control:auth', { pin: '1234' })).toEqual({ ok: true });
  return c;
}

/** Moderation bis game_intro eines Spiels. */
async function toGame(ctl: Client, game: 1 | 2) {
  expect(await action(ctl, { type: 'reset', newCode: false })).toEqual({ ok: true });
  expect(await action(ctl, { type: 'next' })).toEqual({ ok: true });
  for (let i = 0; i < (game === 1 ? 3 : 5); i++) expect(await action(ctl, { type: 'skipRound' })).toEqual({ ok: true });
  expect(srv.session.phase).toBe('game_intro');
}

describe('Spiele über echte Verbindungen', () => {
  it('Belege-Marathon mit 50 Geräten nur mit Code: Tipps alle paar ms, Kanal game gedrosselt, Ergebnis mit Top 3', async () => {
    const ctl = await controller();
    expect(await action(ctl, { type: 'reset', newCode: true })).toEqual({ ok: true });
    const code = srv.session.code;
    const screen = client({ k: PASSWORD });
    await connected(screen);
    const phones = Array.from({ length: 50 }, (_, i) => client({ s: code, device: `tap-${i}` })); // ohne Passwort
    await Promise.all(phones.map(connected));
    expect((await Promise.all(phones.map((p, i) => p.emitWithAck('join', { name: `Person ${i + 1}` })))).every((r) => r.ok)).toBe(true);
    // Geräte nur mit Code dürfen keine Moderation
    expect(await phones[0]!.emitWithAck('control:action', { type: 'next' })).toMatchObject({ ok: false });
    await toGame(ctl, 1);

    const games: GameLive[] = [];
    screen.on('game', (g) => games.push(g));
    let states = 0;
    screen.on('state', () => states++);
    const meStart = waitFor(phones[0]!, 'me', (m: MeState) => m.game?.kind === 'tap' && m.game.playing);
    expect(await action(ctl, { type: 'next' })).toEqual({ ok: true });
    await meStart;
    await sleep(400); // Plausibilitätsgrenze: höchstens 25 Tipps je Sekunde Spielzeit
    // 6 Runden: jedes Gerät meldet seinen Gesamtstand (Gerät i: i+1 Tipps je Runde), dazwischen 150 ms
    for (let k = 1; k <= 6; k++) {
      phones.forEach((p, i) => p.emit('game:taps', { taps: k * (1 + (i % 3)) }));
      await sleep(150);
    }
    // Unsinn bringt den Server nicht aus dem Tritt
    phones[1]!.emit('game:taps', { taps: -5 });
    phones[1]!.emit('game:taps', 'kaputt' as never);
    phones[1]!.emit('game:phish', { closed: 1, leaked: 0 }); // falsches Spiel
    await sleep(300);
    const expected = phones.reduce((sum, _p, i) => sum + 6 * (1 + (i % 3)), 0);
    expect(srv.session.gameLive()!.value).toBe(expected);
    expect(states).toBeLessThanOrEqual(2); // kein state pro Tipp
    for (let i = 1; i < games.length; i++) expect(games[i]!.serverNow - games[i - 1]!.serverNow).toBeGreaterThanOrEqual(150);

    // Beitritt während des Spiels: spielt nicht mit
    const late = client({ s: code, device: 'spaet' });
    await connected(late);
    const liveForLate = waitFor(late, 'game', () => true);
    await late.emitWithAck('join', { name: 'Spät' });
    expect((await liveForLate).participants).toBe(50);

    const resultSeen = waitFor(screen, 'state', (s: PublicState) => s.phase === 'game_result');
    expect(await action(ctl, { type: 'next' })).toEqual({ ok: true });
    const st = await resultSeen;
    expect(st.game!.result).toMatchObject({ success: false, value: expected, target: 1500, participants: 50 });
    expect(st.game!.result!.top.map((t) => t.value)).toEqual([18, 18, 18]);
    expect(games.at(-1)!.over).toBe(true);
    const myMe = await waitFor(phones[2]!, 'me', (m: MeState) => m.game?.kind === 'tap' && m.game.rank !== null);
    expect(myMe.game).toMatchObject({ taps: 18, rank: 1 });
  });

  it('Phishing-Welle: phishDone mit Bestätigung, Fehler für Fremde und nach Spielende', async () => {
    const ctl = await controller();
    const code = srv.session.code;
    const a = client({ s: code, device: 'tap-0' });
    const b = client({ k: PASSWORD, s: code, device: 'tap-1' });
    await Promise.all([connected(a), connected(b)]);
    await toGame(ctl, 2);
    expect(await action(ctl, { type: 'next' })).toEqual({ ok: true });
    const R = srv.session.publicState().game!.config.kind === 'phishing' ? (srv.session.publicState().game!.config as { redCount: number }).redCount : 0;
    expect(R).toBeGreaterThan(0);
    const voll = { totalMs: R * 400, closed: R, leaked: 0, greenTapped: 0 };
    const fremd = client({ k: PASSWORD, s: code, device: 'gar-nicht-dabei' });
    await connected(fremd);
    expect(await fremd.emitWithAck('game:phishDone', voll)).toMatchObject({ ok: false });
    expect(await a.emitWithAck('game:phishDone', { ...voll, closed: R + 1 })).toEqual({ ok: false, error: 'Ungültiges Ergebnis' });
    a.emit('game:phish', { closed: 0, leaked: 0 });
    // Zu früh für einen vollständigen Lauf: gültig, aber nicht in der Rangliste
    expect(await a.emitWithAck('game:phishDone', voll)).toEqual({ ok: true });
    expect(srv.session.meState('tap-0').game).toMatchObject({ done: true, ranked: false });
    // Ende per Moderation; die übrigen 48 Teilnehmenden haben nichts gemeldet
    expect(await action(ctl, { type: 'next' })).toEqual({ ok: true });
    expect(srv.session.publicState().game!.result).toMatchObject({ success: false, value: R, redTotal: 51 * R, top: [] }); // 51 Beigetretene beim Start (eine Person kam im Spiel 1 dazu)
    expect(await b.emitWithAck('game:phishDone', voll)).toEqual({ ok: false, error: 'Das Spiel ist schon ausgewertet' });
    // back aus game_result: Spiel kann neu laufen
    expect(await action(ctl, { type: 'back' })).toEqual({ ok: true });
    expect(srv.session.publicState().game).toMatchObject({ result: null, startsAt: null });
  });

  it('Medien-Aktion über Control: nur in media, state mit neuem token', async () => {
    const ctl = await controller();
    const screen = client({ k: PASSWORD });
    await connected(screen);
    expect(await action(ctl, { type: 'reset', newCode: false })).toEqual({ ok: true });
    expect(await action(ctl, { type: 'media', cmd: 'play' })).toEqual({ ok: false, error: 'Gerade gibt es kein Medium zum Abspielen' });
    expect(await action(ctl, { type: 'next' })).toEqual({ ok: true });
    const playing = waitFor(screen, 'state', (s: PublicState) => s.mediaPlay.playing);
    expect(await action(ctl, { type: 'media', cmd: 'play' })).toEqual({ ok: true });
    expect((await playing).mediaPlay.token).toBeGreaterThan(0);
    const stopped = waitFor(screen, 'state', (s: PublicState) => s.phase === 'voting' && !s.mediaPlay.playing);
    expect(await action(ctl, { type: 'next' })).toEqual({ ok: true });
    await stopped;
  });
});

describe('HTTP: Medien und Kompression', () => {
  it('/media/<datei>: ohne Passwort, Range, 404, keine Pfade mit .., keine Punktdateien, kein Listing', async () => {
    const full = await srv.app.inject({ method: 'GET', url: '/media/clip.mp4' });
    expect(full.statusCode).toBe(200);
    expect(full.rawPayload.length).toBe(1000);
    expect(full.headers['content-type']).toContain('video/mp4');
    expect(full.headers['accept-ranges']).toBe('bytes');
    expect(full.headers['cache-control']).toBe('no-cache');
    const part = await srv.app.inject({ method: 'GET', url: '/media/clip.mp4', headers: { range: 'bytes=100-199' } });
    expect(part.statusCode).toBe(206);
    expect(part.headers['content-range']).toBe('bytes 100-199/1000');
    expect(part.rawPayload[0]).toBe(100);
    for (const bad of ['/media/fehlt.mp4', '/media/', '/media/../geheim.txt', '/media/%2e%2e/geheim.txt', '/media/..%2fgeheim.txt', '/media/.versteckt', '/media/a/../clip.mp4', '/media/clip..mp4']) {
      const r = await rawGet(bad); // Pfad unverändert senden, wie curl --path-as-is
      expect(r.statusCode, bad).toBe(404);
      expect(r.body).not.toContain('nicht ausliefern');
      expect(r.body).not.toContain('geheim');
    }
  });

  it('liefert .gz-Dateien mit content-encoding gzip, ohne Accept-Encoding unkomprimiert', async () => {
    for (const path of ['/assets/app-1234.js', '/vote', '/']) {
      const gz = await srv.app.inject({ method: 'GET', url: path, headers: { 'accept-encoding': 'gzip' } });
      expect(gz.statusCode, path).toBe(200);
      expect(gz.headers['content-encoding'], path).toBe('gzip');
      const plain = await srv.app.inject({ method: 'GET', url: path });
      expect(plain.headers['content-encoding'], path).toBeUndefined();
      expect(plain.rawPayload.length).toBeGreaterThan(gz.rawPayload.length);
    }
  });
});
