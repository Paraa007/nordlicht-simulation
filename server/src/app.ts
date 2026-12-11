import { createHash, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { networkInterfaces } from 'node:os';
import { join, resolve } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { Server, type Socket } from 'socket.io';
import { parseScenario, type Ack, type ClientToServer, type ControlAction, type MeState, type OptionKey, type Scenario, type ServerToClient } from '@nordlicht/shared';
import type { Config } from './config.js';
import { Session } from './session.js';
import { Store } from './store.js';

// HTTP-Server (Fastify) und Echtzeit-Kanal (Socket.IO) nach Spezifikation, Abschnitte 7 bis 9.

interface SocketData {
  device: string | null;
  code: string; // Session-Code aus dem Handshake
  /** true: mit App-Passwort verbunden. false: nur mit Session-Code (Teilnehmer-Verbindung, keine Moderation) */
  full: boolean;
  control: boolean;
  pinFails: number[]; // Zeitpunkte der Fehlversuche (letzte Minute)
}
type Io = Server<ClientToServer, ServerToClient, Record<string, never>, SocketData>;
type Sock = Socket<ClientToServer, ServerToClient, Record<string, never>, SocketData>;

export interface AppOptions {
  dataDir: string;
  scenarioPath: string;
  webDist?: string; // Standard: nordlicht/web/dist
}

const STATE_INTERVAL_MS = 250;
const PIN_MAX_FAILS = 5;
const PIN_WINDOW_MS = 60_000;
/** Abgelehnte Verbindungsversuche je IP-Adresse und Minute, danach Ablehnung mit 'rate' */
export const CONNECT_MAX_FAILS = 20;
const CONNECT_WINDOW_MS = 60_000;
const SPA_ROUTES = ['/vote', '/screen', '/control'];
const MODERATION_NEEDS_PASSWORD = 'Die Moderation geht nur mit dem App-Passwort';
const NOT_JOINED: MeState = { joined: false, name: null, number: null, vote: null };

/** Liest und prüft content/scenario.json. Wirft eine Error mit deutscher Meldung. */
export function loadScenario(path: string): Scenario {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    throw new Error(`Inhaltsdatei ${path} nicht gefunden oder nicht lesbar`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new Error(`Inhaltsdatei scenario.json ist kein gültiges JSON: ${(e as Error).message}`);
  }
  return parseScenario(raw);
}

// Zeitkonstanter Vergleich über Hashes gleicher Länge
const sha = (s: string) => createHash('sha256').update(s).digest();
const sameSecret = (given: unknown, expected: string) =>
  typeof given === 'string' && given.length <= 256 && timingSafeEqual(sha(given), sha(expected));

/** Session-Code aus dem Handshake: Leerzeichen raus, Großbuchstaben */
export const normalizeCode = (s: unknown): string => (typeof s === 'string' ? s.replace(/\s+/g, '').toUpperCase().slice(0, 32) : '');

/**
 * Zählt abgelehnte Verbindungsversuche je IP-Adresse in festen Minutenfenstern ab dem ersten Fehlversuch.
 * Nur im Arbeitsspeicher, je Server-Instanz.
 */
class ConnectLimiter {
  private windows = new Map<string, { start: number; fails: number }>();

  private current(ip: string, now: number) {
    const w = this.windows.get(ip);
    if (w && now - w.start < CONNECT_WINDOW_MS) return w;
    if (w) this.windows.delete(ip);
    return null;
  }

  blocked(ip: string, now = Date.now()): boolean {
    return (this.current(ip, now)?.fails ?? 0) >= CONNECT_MAX_FAILS;
  }

  fail(ip: string, now = Date.now()): void {
    const w = this.current(ip, now);
    if (w) w.fails++;
    else this.windows.set(ip, { start: now, fails: 1 });
    // abgelaufene Fenster gelegentlich wegräumen
    if (this.windows.size > 1000) for (const [k, v] of this.windows) if (now - v.start >= CONNECT_WINDOW_MS) this.windows.delete(k);
  }
}

export function lanAddress(): string {
  for (const list of Object.values(networkInterfaces())) {
    for (const i of list ?? []) if (i.family === 'IPv4' && !i.internal) return i.address;
  }
  return 'localhost';
}

export async function createApp(config: Config, opts: AppOptions) {
  const scenario = loadScenario(opts.scenarioPath);
  const store = new Store(opts.dataDir);
  const archive = store.loadArchive();
  const session = store.load(scenario, archive) ?? new Session(scenario, undefined, archive);
  store.saveNow(session);

  const app: FastifyInstance = Fastify({ logger: false });
  const io: Io = new Server(app.server, { maxHttpBufferSize: 10_000, serveClient: false });

  const baseUrl = () => {
    if (config.publicBaseUrl) return config.publicBaseUrl;
    const addr = app.server.address() as AddressInfo | null;
    return `http://${lanAddress()}:${addr?.port ?? config.port}`;
  };

  // ---- HTTP ----
  app.get('/api/health', async () => ({ ok: true }));
  app.get('/api/info', async (req, reply) => {
    if (!sameSecret(req.headers['x-app-key'], config.appPassword)) return reply.code(401).send({ error: 'auth' });
    return {
      joinUrl: `${baseUrl()}/vote?s=${session.code}#k=${encodeURIComponent(config.appPassword)}`,
      sessionCode: session.code,
      devTools: config.devTools,
    };
  });

  const webDist = opts.webDist ?? resolve(import.meta.dirname, '../../web/dist');
  const spaRoutes = config.devTools ? [...SPA_ROUTES, '/dev'] : SPA_ROUTES;
  if (existsSync(join(webDist, 'index.html'))) {
    await app.register(fastifyStatic, {
      root: webDist,
      setHeaders: (res, path) => {
        // Gebaute Dateien unter /assets tragen einen Hash im Namen
        res.header('cache-control', /[\\/]assets[\\/]/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    });
    for (const route of spaRoutes) app.get(route, (_req, reply) => reply.sendFile('index.html'));
  } else {
    const hint = 'Die Oberfläche ist noch nicht gebaut (web/dist fehlt). Bitte im Ordner nordlicht "npm run build" ausführen.';
    for (const route of ['/', ...spaRoutes]) app.get(route, (_req, reply) => reply.code(503).type('text/plain; charset=utf-8').send(hint));
  }
  // /dev ohne DEV_TOOLS=1 ist nicht registriert und landet hier
  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: 'not found' }));

  // ---- Socket.IO ----
  let lastState = 0;
  let stateTimer: NodeJS.Timeout | null = null;

  const isParticipant = (s: Sock) => !!s.data.device && s.data.code === session.code;
  const meOf = (s: Sock): MeState => (isParticipant(s) ? session.meState(s.data.device!) : NOT_JOINED);

  const emitState = () => {
    if (stateTimer) {
      clearTimeout(stateTimer);
      stateTimer = null;
    }
    lastState = Date.now();
    io.emit('state', session.publicState());
    io.to('control').emit('control', session.controlState());
  };
  // Stimmen und Beitritte: höchstens alle 250 ms
  const emitStateSoon = () => {
    if (stateTimer) return;
    stateTimer = setTimeout(emitState, Math.max(0, lastState + STATE_INTERVAL_MS - Date.now()));
  };
  const emitMe = (device: string) => {
    for (const s of io.of('/').sockets.values()) if (s.data.device === device) s.emit('me', meOf(s));
  };
  const emitMeAll = () => {
    for (const s of io.of('/').sockets.values()) if (s.data.device) s.emit('me', meOf(s));
  };
  // Phasenwechsel: sofort speichern und an alle senden
  const phaseChanged = () => {
    store.saveNow(session);
    emitState();
    emitMeAll();
  };

  // Zugang: (a) mit App-Passwort wie bisher, (b) ohne Passwort als Teilnehmer-Verbindung, wenn s der Code
  // des laufenden Durchgangs ist und eine Geräte-Kennung mitkommt. Fehler: 'auth' (kein gültiges Passwort und
  // kein Code), 'code' (Code unbekannt oder veraltet), 'rate' (zu viele Fehlversuche von dieser IP-Adresse).
  const limiter = new ConnectLimiter();
  io.use((socket, next) => {
    const auth = (socket.handshake.auth ?? {}) as Record<string, unknown>;
    const device = auth.device;
    socket.data.device = typeof device === 'string' && device.length >= 1 && device.length <= 100 ? device : null;
    socket.data.code = normalizeCode(auth.s);
    socket.data.control = false;
    socket.data.pinFails = [];
    if (sameSecret(auth.k, config.appPassword)) {
      socket.data.full = true;
      return next();
    }
    const ip = socket.handshake.address || 'unbekannt';
    if (limiter.blocked(ip)) return next(new Error('rate'));
    if (socket.data.code && socket.data.device && socket.data.code === session.code) {
      socket.data.full = false;
      return next();
    }
    limiter.fail(ip);
    // Gültiger Code ohne Geräte-Kennung ist keine Teilnehmer-Verbindung: dann 'auth', nicht 'code'
    next(new Error(socket.data.code && socket.data.code !== session.code ? 'code' : 'auth'));
  });

  io.on('connection', (socket) => {
    socket.emit('state', session.publicState());
    if (socket.data.device) socket.emit('me', meOf(socket));

    const guard = <T extends unknown[]>(fn: (reply: (r: Ack) => void, ...args: T) => void) =>
      (...args: unknown[]) => {
        const ack = args[args.length - 1];
        const reply = typeof ack === 'function' ? (ack as (r: Ack) => void) : () => {};
        try {
          fn(reply, ...(args as T));
        } catch (e) {
          console.error(e);
          reply({ ok: false, error: 'Interner Fehler' });
        }
      };

    const participantError = (): string | null => {
      if (!socket.data.device) return 'Keine Geräte-Kennung';
      if (socket.data.code !== session.code) return 'Diese Session ist vorbei. Bitte scannt den aktuellen QR-Code.';
      return null;
    };

    socket.on('join', guard((reply, p: { name: string }) => {
      const err = participantError();
      if (err) return reply({ ok: false, error: err });
      const r = session.join(socket.data.device!, p?.name);
      if (r.ok) {
        store.saveSoon(session);
        emitMe(socket.data.device!);
        emitStateSoon();
      }
      reply(r);
    }));

    socket.on('vote', guard((reply, p: { option: OptionKey }) => {
      const err = participantError();
      if (err) return reply({ ok: false, error: err });
      const r = session.vote(socket.data.device!, p?.option);
      if (r.ok) {
        store.saveSoon(session);
        emitMe(socket.data.device!);
        emitStateSoon();
      }
      reply(r);
    }));

    socket.on('control:auth', guard((reply, p: { pin: string }) => {
      if (!socket.data.full) return reply({ ok: false, error: MODERATION_NEEDS_PASSWORD });
      const now = Date.now();
      socket.data.pinFails = socket.data.pinFails.filter((t) => now - t < PIN_WINDOW_MS);
      if (socket.data.pinFails.length >= PIN_MAX_FAILS) return reply({ ok: false, error: 'Zu viele Fehlversuche, bitte eine Minute warten' });
      if (!sameSecret(p?.pin, config.controlPin)) {
        socket.data.pinFails.push(now);
        return reply({ ok: false, error: 'PIN falsch' });
      }
      socket.data.control = true;
      void socket.join('control');
      socket.emit('control', session.controlState());
      reply({ ok: true });
    }));

    socket.on('control:action', guard((reply, a: ControlAction) => {
      if (!socket.data.full) return reply({ ok: false, error: MODERATION_NEEDS_PASSWORD });
      if (!socket.data.control) return reply({ ok: false, error: 'Nicht angemeldet, bitte PIN eingeben' });
      let r: Ack;
      if (a?.type === 'reset') {
        if (typeof a.newCode !== 'boolean') return reply({ ok: false, error: 'Reset braucht die Angabe newCode' });
        // Inhalt neu lesen; ist er fehlerhaft, startet die neue Session mit dem bisherigen Szenario
        let fresh: Scenario | undefined;
        let problem: string | null = null;
        try {
          fresh = loadScenario(opts.scenarioPath);
        } catch (e) {
          problem = (e as Error).message;
        }
        // Namensliste des endenden Durchgangs sichern; ein Fehler steht im Log und hält den Reset nicht auf
        const exported = store.exportNames(session.code, session.roster());
        if (exported) session.lastExport = exported;
        session.reset(a.newCode, fresh);
        r = problem
          ? { ok: false, error: `Neue Session gestartet, aber scenario.json ist fehlerhaft, der bisherige Inhalt bleibt aktiv.\n${problem}` }
          : { ok: true };
        phaseChanged();
      } else {
        r = session.action(a);
        if (r.ok) phaseChanged();
      }
      reply(r);
    }));
  });

  const close = async () => {
    if (stateTimer) clearTimeout(stateTimer);
    stateTimer = null;
    store.flush(session);
    io.disconnectSockets(true);
    io.engine.close();
    await app.close();
  };

  return { app, io, session, store, close };
}
