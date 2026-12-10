import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Ein Paket ohne Workspaces: @nordlicht/shared zeigt direkt auf den Quelltext in shared/src.
const alias = { '@nordlicht/shared': fileURLToPath(new URL('./shared/src/index.ts', import.meta.url)) };

export default defineConfig({
  test: {
    projects: [
      { resolve: { alias }, test: { name: 'shared', root: './shared', include: ['test/**/*.test.ts'] } },
      { resolve: { alias }, test: { name: 'server', root: './server', include: ['test/**/*.test.ts'] } },
    ],
  },
});
