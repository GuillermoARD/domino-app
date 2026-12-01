import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // En los tests usamos el código fuente de @domino/juego directamente (sin compilarlo antes).
    alias: {
      '@domino/juego': fileURLToPath(new URL('../../packages/juego/src/index.ts', import.meta.url)),
    },
  },
});
