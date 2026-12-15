import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// PORT kommt aus der Umgebung oder aus der .env im Projektordner (eine Ebene über web/).
// root ist web/, auch wenn Vite aus dem Projektordner gestartet wird (npm run dev, npm run build).
// @nordlicht/shared zeigt direkt auf den Quelltext in shared/src, es gibt dafür kein Paket in node_modules.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, fileURLToPath(new URL('..', import.meta.url)), '');
  const target = `http://localhost:${env.PORT || '3200'}`;
  return {
    root: fileURLToPath(new URL('.', import.meta.url)),
    plugins: [react()],
    resolve: {
      alias: { '@nordlicht/shared': fileURLToPath(new URL('../shared/src/index.ts', import.meta.url)) },
    },
    server: {
      port: 5273,
      strictPort: true,
      proxy: {
        '/api': target,
        '/media': target,
        '/socket.io': { target, ws: true },
      },
    },
  };
});
