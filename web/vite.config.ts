import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// PORT kommt aus der Umgebung oder aus der .env im Projektordner (eine Ebene über web/).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, fileURLToPath(new URL('..', import.meta.url)), '');
  const target = `http://localhost:${env.PORT || '3200'}`;
  return {
    plugins: [react()],
    server: {
      port: 5273,
      strictPort: true,
      proxy: {
        '/api': target,
        '/socket.io': { target, ws: true },
      },
    },
  };
});
