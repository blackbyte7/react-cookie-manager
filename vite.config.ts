import { fileURLToPath } from 'node:url';
import babel from '@rolldown/plugin-babel';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import pkg from './package.json' with { type: 'json' };

// The demo app lives in ./demo and imports the library straight from ./src through an alias,
// so it always exercises the current source exactly as a consumer would import it.
export default defineConfig({
  root: 'demo',
  base: process.env.DEMO_BASE ?? '/',
  plugins: [react(), babel({ presets: [reactCompilerPreset()] })],
  resolve: {
    alias: {
      '@blackbyte7/react-cookie-manager': fileURLToPath(new URL('./src/index.ts', import.meta.url)),
    },
  },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    outDir: '../dist-demo',
    emptyOutDir: true,
    target: 'baseline-widely-available',
  },
  server: { port: 5173 },
});
