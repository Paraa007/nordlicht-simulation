import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type {
  Ack,
  ClientToServer,
  ControlAction,
  ControlState,
  GameLive,
  MeState,
  OptionKey,
  PhishRun,
  PublicState,
  ServerToClient,
} from '@nordlicht/shared';
import {
  clearControlPin,
  clearPassword,
  getControlPin,
  getDeviceId,
  getPassword,
  getSessionCode,
  setControlPin,
  setPassword as storePassword,
} from './auth';

export type Role = 'player' | 'screen' | 'control';
/**
 * Verbindungsstand. Nur für `player` gibt es zusätzlich:
 * 'need-code' (kein Session-Code bekannt, keine Verbindung), 'code-error' (Server kennt den Code nicht)
 * und 'rate-limited' (zu viele Versuche).
 */
export type GameStatus = 'connecting' | 'connected' | 'auth-error' | 'offline' | 'need-code' | 'code-error' | 'rate-limited';

export interface Game {
  state: PublicState | null;
  me: MeState | null;
  control: ControlState | null;
  /** Live-Stand des laufenden Spiels (Kanal `game`), null außerhalb von game_live */
  live: GameLive | null;
  /** Uhrversatz in ms: Serverzeit ≈ Date.now() + serverOffset (aus serverNow von `game` und `state.game`) */
  serverOffset: number;
  /** 'auth-error' auch dann, wenn noch kein Passwort vorliegt (nur Beamer und Moderation) */
  status: GameStatus;
  hasPassword: boolean;
  join: (name: string) => Promise<Ack>;
  vote: (option: OptionKey) => Promise<Ack>;
  controlAuth: (pin: string) => Promise<Ack>;
  controlAction: (action: ControlAction) => Promise<Ack>;
  /** Moderation: Medium abspielen oder anhalten */
  media: (cmd: 'play' | 'stop') => Promise<Ack>;
  /** Belege-Marathon: eigener Gesamtstand seit Spielstart, ohne Bestätigung */
  sendTaps: (taps: number) => void;
  /** Phishing-Welle: eigener Zwischenstand (Summen seit Start), ohne Bestätigung */
  sendPhish: (closed: number, leaked: number) => void;
  /** Phishing-Welle: Ergebnis des eigenen Laufs; bei Fehler erneut senden, bis ok kommt */
  sendPhishDone: (run: PhishRun) => Promise<Ack>;
  /** Für PasswordGate: speichert das Passwort und verbindet neu */
  setPassword: (pw: string) => void;
  /** Baut die Verbindung neu auf, z. B. wenn derselbe Code noch einmal eingegeben wird */
  reconnect: () => void;
}

type GameSocket = Socket<ServerToClient, ClientToServer>;
type AckCallback = (err: Error | null, r: Ack) => void;

const ACK_TIMEOUT_MS = 5000;

// Wandelt ein Ereignis mit Bestätigung in ein Promise um; Zeitüberschreitung ergibt einen Fehler-Ack
function withAck(socket: GameSocket | null, send: (s: GameSocket, cb: AckCallback) => void): Promise<Ack> {
  if (!socket || !socket.connected) return Promise.resolve({ ok: false, error: 'offline' });
  return new Promise((resolve) => {
    send(socket, (err, r) => resolve(err ? { ok: false, error: 'timeout' } : r));
  });
}

/**
 * Socket.IO-Verbindung nach Spezifikation Abschnitt 7. Nur `player` schickt Geräte-Kennung und Session-Code.
 * `player` kommt auch ohne App-Passwort hinein, wenn der Session-Code stimmt (Beitritt ohne QR-Code).
 * `sessionCode` gilt nur für `player`; ohne Angabe kommt er aus `?s=` in der Adresse.
 */
export function useGame(role: Role, sessionCode?: string): Game {
  const isPlayer = role === 'player';
  const code = isPlayer ? (sessionCode ?? getSessionCode()) : '';
  const [password, setPw] = useState<string | null>(() => getPassword());
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<PublicState | null>(null);
  const [me, setMe] = useState<MeState | null>(null);
  const [control, setControl] = useState<ControlState | null>(null);
  const [live, setLive] = useState<GameLive | null>(null);
  const [serverOffset, setServerOffset] = useState(0);
  const [status, setStatus] = useState<GameStatus>(() =>
    isPlayer ? (code ? 'connecting' : 'need-code') : password ? 'connecting' : 'auth-error',
  );
  const socketRef = useRef<GameSocket | null>(null);

  useEffect(() => {
    if (isPlayer) {
      // Ein anderer Code ist ein anderer Durchgang: nichts vom alten Stand stehen lassen
      setState(null);
      setMe(null);
      setLive(null);
      if (!code) {
        setStatus('need-code');
        return;
      }
    } else if (!password) {
      setStatus('auth-error');
      return;
    }
    setStatus('connecting');
    // Ohne Passwort schickt das Handy kein k mit; der Server prüft dann Session-Code und Gerät
    const auth = isPlayer
      ? { ...(password ? { k: password } : {}), s: code, device: getDeviceId() }
      : { k: password, s: '', device: '' };
    const socket: GameSocket = io({ auth });
    socketRef.current = socket;

    socket.on('connect', () => {
      setStatus('connected');
      // Control meldet sich nach jeder (Wieder-)Verbindung mit der gespeicherten PIN an
      const pin = role === 'control' ? getControlPin() : null;
      if (pin) {
        socket.timeout(ACK_TIMEOUT_MS).emit('control:auth', { pin }, (err: Error | null, r: Ack) => {
          if (!err && !r.ok) {
            clearControlPin();
            setControl(null);
          }
        });
      }
    });
    socket.on('connect_error', (err) => {
      const m = err.message;
      if (isPlayer && (m === 'code' || m === 'rate' || m === 'auth')) {
        socket.disconnect();
        if (m === 'auth' && password) {
          // Gespeichertes Passwort ist veraltet: vergessen und nur mit dem Session-Code versuchen
          clearPassword();
          setPw(null);
          return;
        }
        setStatus(m === 'rate' ? 'rate-limited' : 'code-error');
      } else if (m === 'auth') {
        setStatus('auth-error');
        socket.disconnect();
      } else {
        setStatus('offline');
      }
    });
    socket.on('disconnect', () =>
      setStatus((s) => (s === 'auth-error' || s === 'code-error' || s === 'rate-limited' ? s : 'offline')),
    );
    socket.on('state', (s) => {
      setState(s);
      if (s.game) setServerOffset(s.game.serverNow - Date.now());
      // Live-Stand gilt nur in game_live derselben Spielrunde
      setLive((l) => (s.phase === 'game_live' && s.game && l?.index === s.game.index ? l : null));
    });
    socket.on('me', setMe);
    socket.on('control', setControl);
    socket.on('game', (g) => {
      setServerOffset(g.serverNow - Date.now());
      setLive(g);
    });

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      if (socketRef.current === socket) socketRef.current = null;
    };
  }, [role, isPlayer, code, password, attempt]);

  const join = useCallback(
    (name: string) => withAck(socketRef.current, (s, cb) => s.timeout(ACK_TIMEOUT_MS).emit('join', { name }, cb)),
    [],
  );
  const vote = useCallback(
    (option: OptionKey) => withAck(socketRef.current, (s, cb) => s.timeout(ACK_TIMEOUT_MS).emit('vote', { option }, cb)),
    [],
  );
  const controlAuth = useCallback(async (pin: string) => {
    const r = await withAck(socketRef.current, (s, cb) => s.timeout(ACK_TIMEOUT_MS).emit('control:auth', { pin }, cb));
    if (r.ok) setControlPin(pin);
    return r;
  }, []);
  const controlAction = useCallback(
    (action: ControlAction) =>
      withAck(socketRef.current, (s, cb) => s.timeout(ACK_TIMEOUT_MS).emit('control:action', action, cb)),
    [],
  );
  const media = useCallback(
    (cmd: 'play' | 'stop') =>
      withAck(socketRef.current, (s, cb) => s.timeout(ACK_TIMEOUT_MS).emit('control:action', { type: 'media', cmd }, cb)),
    [],
  );
  // Spielstände gehen ohne Bestätigung raus (wenig Daten). Ohne Verbindung puffert Socket.IO sie bis zur
  // Wiederverbindung; weil es Gesamtstände sind, schadet ein veralteter Stand nicht.
  const sendTaps = useCallback((taps: number) => {
    socketRef.current?.emit('game:taps', { taps });
  }, []);
  const sendPhish = useCallback((closed: number, leaked: number) => {
    socketRef.current?.emit('game:phish', { closed, leaked });
  }, []);
  const sendPhishDone = useCallback(
    (run: PhishRun) => withAck(socketRef.current, (s, cb) => s.timeout(ACK_TIMEOUT_MS).emit('game:phishDone', run, cb)),
    [],
  );
  const setPassword = useCallback((pw: string) => {
    storePassword(pw);
    setPw(pw);
    setAttempt((n) => n + 1);
  }, []);
  const reconnect = useCallback(() => setAttempt((n) => n + 1), []);

  return {
    state, me, control, live, serverOffset, status, hasPassword: !!password,
    join, vote, controlAuth, controlAction, media, sendTaps, sendPhish, sendPhishDone, setPassword, reconnect,
  };
}
