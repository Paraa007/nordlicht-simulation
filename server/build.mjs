import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { constants, gzipSync } from 'node:zlib';
import { build } from 'esbuild';

// Baut den Server nach server/dist und legt zu den Dateien der Oberfläche (web/dist) fertig
// komprimierte .gz-Dateien ab. @fastify/static liefert sie mit preCompressed: true an Browser aus,
// die gzip verstehen (Handy: etwa 184 statt 414 KB). Ohne neues Paket, nur node:zlib.
//
//   node server/build.mjs                 Server bauen und web/dist komprimieren (Teil von npm run build)
//   node server/build.mjs --gzip <ordner> nur die .gz-Dateien in <ordner> schreiben (z. B. für eine Vorschau)

const root = resolve(import.meta.dirname, '..');
const GZIP_EXT = /\.(js|mjs|css|html|svg|json|txt|map)$/i;
const MIN_BYTES = 1024; // Kleinere Dateien lohnen das Komprimieren nicht

/** Schreibt zu jeder passenden Datei <datei>.gz, wenn das kleiner ist. Gibt Zahlen für die Ausgabe zurück. */
export function gzipDir(dir) {
  let files = 0;
  let before = 0;
  let after = 0;
  const walk = (d) => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const path = join(d, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile() && GZIP_EXT.test(entry.name) && statSync(path).size >= MIN_BYTES) {
        const raw = readFileSync(path);
        const gz = gzipSync(raw, { level: constants.Z_BEST_COMPRESSION });
        if (gz.length >= raw.length) continue;
        writeFileSync(`${path}.gz`, gz);
        files++;
        before += raw.length;
        after += gz.length;
      }
    }
  };
  walk(dir);
  return { files, before, after };
}

const report = (dir, r) =>
  console.log(`gzip: ${r.files} Dateien in ${dir}, ${Math.round(r.before / 1024)} KB → ${Math.round(r.after / 1024)} KB`);

const args = process.argv.slice(2);
if (args[0] === '--gzip') {
  if (!args[1]) throw new Error('Aufruf: node server/build.mjs --gzip <ordner>');
  const dir = resolve(args[1]);
  report(dir, gzipDir(dir));
} else {
  await build({
    entryPoints: [resolve(import.meta.dirname, 'src/index.ts')],
    outfile: resolve(import.meta.dirname, 'dist/index.js'),
    bundle: true,
    packages: 'external',
    platform: 'node',
    format: 'esm',
    target: 'node20.12',
    plugins: [{
      name: 'workspace-shared',
      setup(ctx) {
        ctx.onResolve({ filter: /^@nordlicht\/shared$/ }, () => ({ path: resolve(root, 'shared/src/index.ts') }));
      },
    }],
  });
  const webDist = resolve(root, 'web/dist');
  report(webDist, gzipDir(webDist));
}
