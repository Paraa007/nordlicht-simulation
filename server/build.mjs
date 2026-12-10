import { resolve } from 'node:path';
import { build } from 'esbuild';

const root = resolve(import.meta.dirname, '..');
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
