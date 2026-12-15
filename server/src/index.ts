import { resolve } from 'node:path';
import { createApp, lanAddress } from './app.js';
import { loadConfig, type Config } from './config.js';

// Startpunkt: Konfiguration und Inhalt laden, Server auf 0.0.0.0 starten, sauber beenden.

const root = resolve(import.meta.dirname, '../..');

function abort(message: string): never {
  console.error(`\nNordlicht-Server startet nicht.\n${message}\n`);
  process.exit(1);
}

let config: Config;
try {
  config = loadConfig(resolve(root, '.env'));
} catch (e) {
  abort(`${(e as Error).message}\nVorlage: .env.example`);
}

let server: Awaited<ReturnType<typeof createApp>>;
try {
  server = await createApp(config, {
    dataDir: resolve(root, config.dataDir ?? 'data'),
    scenarioPath: resolve(root, 'content/scenario.json'),
    ...(config.webDist ? { webDist: resolve(root, config.webDist) } : {}),
  });
} catch (e) {
  abort((e as Error).message);
}

try {
  await server.app.listen({ port: config.port, host: '0.0.0.0' });
} catch (e) {
  const err = e as NodeJS.ErrnoException;
  abort(err.code === 'EADDRINUSE' ? `Port ${config.port} ist schon belegt. Anderen PORT in .env wählen.` : err.message);
}

const base = config.publicBaseUrl ?? `http://${lanAddress()}:${config.port}`;
console.log(`
Nordlicht-Simulation läuft (Session ${server.session.code})
  Screen : ${base}/screen
  Control: ${base}/control   (PIN aus .env)
  Vote   : ${base}/vote?s=${server.session.code}   (Passwort steckt im QR-Code auf dem Screen)${config.devTools ? `\n  Dev    : ${base}/dev` : ''}
`);

let stopping = false;
const stop = async (signal: string) => {
  if (stopping) return;
  stopping = true;
  console.log(`\n${signal} empfangen, Server wird beendet …`);
  const force = setTimeout(() => process.exit(1), 5000);
  force.unref();
  try {
    await server.close();
  } finally {
    process.exit(0);
  }
};
process.on('SIGINT', () => void stop('SIGINT'));
process.on('SIGTERM', () => void stop('SIGTERM'));
