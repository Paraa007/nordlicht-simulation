// Zugang im Browser: App-Passwort, Session-Code, Geräte-Kennung, Control-PIN (Spezifikation Abschnitt 8).

const PASSWORD_KEY = 'nl_k';
const PIN_KEY = 'nl_control_pin';

function safeGet(store: Storage, key: string): string | null {
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(store: Storage, key: string, value: string): void {
  try {
    store.setItem(key, value);
  } catch {
    // Speicher gesperrt (privater Modus): Wert gilt dann nur bis zum Neuladen
  }
}

function safeRemove(store: Storage, key: string): void {
  try {
    store.removeItem(key);
  } catch {
    // ignorieren
  }
}

/** Liest `#k=…` aus der Adresse, speichert das Passwort und entfernt es aus der Adresszeile. */
export function capturePasswordFromHash(): void {
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash) return;
  const params = new URLSearchParams(hash);
  const k = params.get('k');
  if (k === null) return;
  if (k) setPassword(k);
  params.delete('k');
  const rest = params.toString();
  const url = window.location.pathname + window.location.search + (rest ? `#${rest}` : '');
  window.history.replaceState(window.history.state, '', url);
}

let memoryPassword: string | null = null;

export function getPassword(): string | null {
  return safeGet(localStorage, PASSWORD_KEY) ?? memoryPassword;
}

export function setPassword(pw: string): void {
  memoryPassword = pw;
  safeSet(localStorage, PASSWORD_KEY, pw);
}

export function clearPassword(): void {
  memoryPassword = null;
  safeRemove(localStorage, PASSWORD_KEY);
}

/** Session-Code aus `?s=`, sonst ''. */
export function getSessionCode(): string {
  return new URLSearchParams(window.location.search).get('s') ?? '';
}

/** Test-Gerät aus `?dev=<n>`, sonst null. */
export function getDevSlot(): string | null {
  const n = new URLSearchParams(window.location.search).get('dev');
  return n && /^[\w-]{1,16}$/.test(n) ? n : null;
}

// crypto.randomUUID gibt es nur über HTTPS oder localhost, im WLAN über http nicht
function randomId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

let memoryDevice: string | null = null;

/**
 * Geräte-Kennung: UUID im localStorage unter `nl_device`.
 * Mit `?dev=<n>` im sessionStorage unter `nl_device_<n>`, damit Test-Handys im selben Browser getrennt zählen.
 */
export function getDeviceId(): string {
  const slot = getDevSlot();
  const store = slot ? sessionStorage : localStorage;
  const key = slot ? `nl_device_${slot}` : 'nl_device';
  let id = safeGet(store, key);
  if (!id) {
    id = memoryDevice ?? randomId();
    safeSet(store, key, id);
  }
  memoryDevice = id;
  return id;
}

/** Control-PIN liegt im sessionStorage, damit Neuladen nicht aussperrt. */
export function getControlPin(): string | null {
  return safeGet(sessionStorage, PIN_KEY);
}

export function setControlPin(pin: string): void {
  safeSet(sessionStorage, PIN_KEY, pin);
}

export function clearControlPin(): void {
  safeRemove(sessionStorage, PIN_KEY);
}
