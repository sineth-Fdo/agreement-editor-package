import { defineConfig } from 'tsup'

/**
 * Single bundled ESM entry.
 *
 * WHY ONE BUNDLE, ESM ONLY:
 *  - The editor keeps module-level state (the zustand store, plus the
 *    variable / collection / element registries). Shipping ESM + CJS, or
 *    splitting into several chunks, risks a consumer loading two copies of
 *    those modules and silently getting two stores.
 *  - Every consumer of a React 18+ component library (Next, Vite, RN Web)
 *    resolves ESM. CJS would only add the dual-package hazard.
 *
 * WHY THE BANNER: the whole public surface is interactive, so the package is
 * one React Server Components client boundary. `banner` (rather than the
 * `'use client'` in src/index.ts, which esbuild strips while bundling) is
 * what actually survives into dist/index.js.
 */
export default defineConfig({
  entry: { index: 'src/index.ts' },
  format: ['esm'],
  target: 'es2022',
  platform: 'browser',
  dts: true,
  sourcemap: true,
  clean: true,
  splitting: false,
  // NOT tsup's `treeshake` — that runs a second Rollup pass which strips
  // module-level directives, silently dropping the 'use client' banner
  // below. esbuild's own tree-shaking already covers the bundle.
  treeshake: false,
  minify: false,
  external: ['react', 'react-dom'],
  banner: { js: "'use client';" }
})
