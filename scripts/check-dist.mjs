// Checks promises about the built files that types and unit tests can't see. Run after build:lib.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';

/** What each import costs an app, minified and gzipped, in bytes. Raise these on purpose, not by accident. */
const LIMITS = {
  'index.js': 13_000,
  'core.js': 12_000,
};

const problems = [];

for (const [entry, limit] of Object.entries(LIMITS)) {
  const path = fileURLToPath(new URL(`../dist/${entry}`, import.meta.url));
  const result = await build({
    configFile: false,
    logLevel: 'error',
    build: {
      write: false,
      minify: true,
      rolldownOptions: {
        input: path,
        external: /^react($|\/)/,
        preserveEntrySignatures: 'strict',
        // The bundle is only measured, so it doesn't matter that it drops 'use client'.
        onLog: (level, log, handler) => {
          if (log.code !== 'MODULE_LEVEL_DIRECTIVE') handler(level, log);
        },
      },
    },
  });
  const chunks = [result].flat().flatMap((r) => r.output);
  const size = chunks.reduce((sum, c) => sum + gzipSync(c.code ?? '').length, 0);
  const packages = [...new Set(chunks.flatMap((c) => c.imports ?? []))].filter(
    (id) => !chunks.some((c) => c.fileName === id),
  );
  console.log(
    `${entry}: ${size} B min+gzip (limit ${limit}), imports ${packages.join(', ') || 'nothing'}`,
  );
  if (size > limit) problems.push(`${entry} is ${size - limit} bytes over its limit`);

  const isClient = /^\s*['"]use client['"]/.test(readFileSync(path, 'utf8'));
  if (entry === 'index.js' && !isClient) problems.push("index.js lost its 'use client' directive");
  if (entry === 'core.js' && (isClient || packages.length > 0))
    problems.push('core.js must be importable from server code: no directive, no dependencies');
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
