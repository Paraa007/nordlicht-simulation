import { existsSync, readFileSync } from 'node:fs';

// Konfiguration aus nordlicht/.env und den Prozessvariablen.
// Vorrang: gesetzte Prozessvariable vor .env-Datei (wie bei dotenv üblich), damit Tests und
// einmalige Starts mit `PORT=… npm start` die Datei überstimmen können.

export interface Config {
  port: number;
  publicBaseUrl: string | null;
  controlPin: string;
  appPassword: string;
  devTools: boolean;
  /** Datenordner (session.json, Namensarchiv, Namenslisten); null: nordlicht/data */
  dataDir: string | null;
  /** Ordner der gebauten Oberfläche; null: nordlicht/web/dist (für Tests und Vorschauen) */
  webDist: string | null;
}

const KEYS = ['PORT', 'PUBLIC_BASE_URL', 'CONTROL_PIN', 'APP_PASSWORD', 'DEV_TOOLS', 'DATA_DIR', 'WEB_DIST'] as const;

/** Einfacher .env-Parser: KEY=VALUE pro Zeile, Kommentare nur auf eigener Zeile, Anführungszeichen optional. */
export function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let value = m[2]!.trim();
    if (value.length >= 2 && (value[0] === '"' || value[0] === "'") && value.endsWith(value[0]!)) {
      value = value.slice(1, -1);
    }
    out[m[1]!] = value;
  }
  return out;
}

export function loadConfig(envPath: string | null, env: NodeJS.ProcessEnv = process.env): Config {
  const file = envPath && existsSync(envPath) ? parseEnv(readFileSync(envPath, 'utf8')) : {};
  const get = (key: (typeof KEYS)[number]): string => {
    const fromProcess = env[key];
    if (fromProcess !== undefined && fromProcess !== '') return fromProcess.trim();
    return (file[key] ?? '').trim();
  };

  const problems: string[] = [];
  const portText = get('PORT') || '3200';
  const port = Number(portText);
  if (!/^\d+$/.test(portText) || port < 1 || port > 65535) problems.push(`PORT „${portText}“ ist keine gültige Portnummer (1 bis 65535)`);

  const pin = get('CONTROL_PIN');
  if (!pin) problems.push('CONTROL_PIN fehlt (PIN für /control, mindestens 4 Ziffern)');
  else if (!/^\d{4,}$/.test(pin)) problems.push('CONTROL_PIN muss aus mindestens 4 Ziffern bestehen');

  const password = get('APP_PASSWORD');
  if (!password) problems.push('APP_PASSWORD fehlt (Passwort der App, 6 bis 64 Zeichen)');
  else if (password.length < 6 || password.length > 64) problems.push('APP_PASSWORD muss 6 bis 64 Zeichen lang sein');

  const dev = get('DEV_TOOLS') || '0';
  if (dev !== '0' && dev !== '1') problems.push(`DEV_TOOLS muss 0 oder 1 sein, nicht „${dev}“`);

  const base = get('PUBLIC_BASE_URL').replace(/\/+$/, '');
  if (base && !/^https?:\/\/[^\s/]+/.test(base)) problems.push('PUBLIC_BASE_URL muss mit http:// oder https:// beginnen');

  if (problems.length > 0) {
    const where = envPath ? ` (Datei ${envPath} oder Umgebungsvariablen)` : '';
    throw new Error(`Konfiguration unvollständig${where}:\n- ${problems.join('\n- ')}`);
  }
  return {
    port,
    publicBaseUrl: base || null,
    controlPin: pin,
    appPassword: password,
    devTools: dev === '1',
    dataDir: get('DATA_DIR') || null,
    webDist: get('WEB_DIST') || null,
  };
}
