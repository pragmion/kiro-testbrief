#!/usr/bin/env node
// Bundles the MCP server into a single CommonJS file for Kiro Powers loading.

import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const root = resolve(__dirname, '..');

await build({
  entryPoints: [resolve(root, 'src/server.ts')],
  bundle: true,
  platform: 'node',
  target: 'node18',
  format: 'cjs',
  outfile: resolve(root, 'dist/server.cjs'),
  external: [],
  sourcemap: false,
  minify: false,
  logLevel: 'info',
});

console.log('Bundle written to dist/server.cjs');
