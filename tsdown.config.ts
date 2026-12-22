import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: ['src/index.ts', 'src/core.ts'],
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  dts: true,
  sourcemap: true,
  clean: true,
  tsconfig: 'tsconfig.app.json',
  inputOptions: {
    // The bundler warns that 'use client' may get lost. scripts/check-dist.mjs verifies it didn't.
    onLog: (level, log, handler) => {
      if (log.code !== 'MODULE_LEVEL_DIRECTIVE') handler(level, log);
    },
  },
  deps: { neverBundle: ['react', 'react/jsx-runtime'] },
});
