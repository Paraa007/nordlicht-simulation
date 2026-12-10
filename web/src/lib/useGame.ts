import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type {
  Ack,
  ClientToServer,
  ControlAction,
  ControlState,
  MeState,
  OptionKey,
  PublicState,
  ServerToClient,
} from '@nordlicht/shared';
import {
  clearControlPin,
  getControlPin,
  getDeviceId,
  getPassword,
  getSessionCode,
  setControlPin,
  setPassword as storePassword,
} from './auth';

export type Role = 'player' | 'screen' | 'control';
export type GameStatus = 'connecting' | 'connected' | 'auth-error' | 'offline';

export interface Game {
  state: PublicState | null;
  me: MeState | null;
  control: ControlState | null;
  /** 'auth-error' auch dann, wenn noch kein Passwort vorliegt */
  status: GameStatus;
  hasPassword: boolean;
  join: (name: string) => Promise<Ack>;
  vote: (option: OptionKey) => Promise<Ack>;
  controlAuth: (pin: string) => Promise<Ack>;
  controlAction: (action: ControlAction) => Promise<Ack>;
  /** Für PasswordGate: speichert das Passwort und verbindet neu */
  setPassword: (pw: string) => void;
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

/** Socket.IO-Verbindung nach Spezifikation Abschnitt 7. Nur `player` schickt Geräte-Kennung und Session-Code. */
export function useGame(role: Role): Game {
  const [password, setPw] = useState<string | null>(() => getPassword());
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<PublicState | null>(null);
  const [me, setMe] = useState<MeState | null>(null);
  const [control, setControl] = useState<ControlState | null>(null);
  const [status, setStatus] = useState<GameStatus>(password ? 'connecting' : 'auth-error');
  const socketRef = useRef<GameSocket | null>(null);

  useEffect(() => {
    if (!password) {
      setStatus('auth-error');
      return;
    }
    setStatus('connecting');
    const isPlayer = role === 'player';
    const socket: GameSocket = io({
      auth: { k: password, s: isPlayer ? getSessionCode() : '', device: isPlayer ? getDeviceId() : '' },
    });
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
      if (err.message === 'auth') {
        setStatus('auth-error');
        socket.disconnect();
      } else {
        setStatus('offline');
      }
    });
    socket.on('disconnect', () => setStatus((s) => (s === 'auth-error' ? s : 'offline')));
    socket.on('state', setState);
    socket.on('me', setMe);
    socket.on('control', setControl);

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      if (socketRef.current === socket) socketRef.current = null;
    };
  }, [role, password, attempt]);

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
  const setPassword = useCallback((pw: string) => {
    storePassword(pw);
    setPw(pw);
    setAttempt((n) => n + 1);
  }, []);

  return { state, me, control, status, hasPassword: !!password, join, vote, controlAuth, controlAction, setPassword };
}
