/**
 * Pre-publish packaging audit.
 *
 * `verify-dist.mjs` checks that the *build output* is correct. This checks that
 * the *published artifact* is correct — the part a consumer sees and that no
 * local build or test can catch, because in this repo the demo reaches the
 * library through a workspace symlink where `files`, `exports` and
 * `dependencies` are all bypassed.
 *
 * Everything here is static: it reads `npm pack --dry-run --json` plus the
 * built files. No network, no install.
 */
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { builtinModules } from 'node:module'
import { fileURLToPath } from 'node:url'

const pkgDir = fileURLToPath(new URL('..', import.meta.url))
const pkg = JSON.parse(readFileSync(`${pkgDir}package.json`, 'utf8'))

/**
 * Size budgets, deliberately generous. These exist to catch a category of
 * accident — a bundled peer dependency, a stray `dist/` from another build,
 * an accidentally published `node_modules` — not to police normal growth.
 * Raise them on purpose when the library genuinely grows.
 */
const BUDGETS = {
  unpackedBytes: 1_500_000,
  entryBytes: 400_000
}

const problems = []
const fail = (message) => problems.push(message)

const KB = (bytes) => `${Math.round(bytes / 1024)} KB`

// ---------------------------------------------------------------- pack listing

/** @type {{ files: { path: string, size: number }[], unpackedSize: number, size: number }} */
const packed = (() => {
  const raw = execFileSync(
    'npm',
    ['pack', '--dry-run', '--json', '--ignore-scripts'],
    { cwd: pkgDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }
  )
  const parsed = JSON.parse(raw)
  return Array.isArray(parsed) ? parsed[0] : parsed
})()

const files = packed.files.map((f) => f.path)
const has = (path) => files.includes(path)
const sizeOf = (path) => packed.files.find((f) => f.path === path)?.size ?? 0

// -------------------------------------------------------- contents of the tarball

for (const required of [
  'package.json',
  'README.md',
  'dist/index.js',
  'dist/index.d.ts',
  'dist/styles.css'
]) {
  if (!has(required)) fail(`the tarball is missing ${required}`)
}

// Shipping sources is not fatal, but shipping them *unintentionally* usually
// means `files` was widened by accident and now carries tests and configs too.
const leaked = files.filter((f) =>
  /^(src|test|scripts|node_modules)\//.test(f) ||
  /^(tsup|vitest)\.config\.[cm]?[jt]s$/.test(f) ||
  /^(tsconfig\.json|\.eslintrc\.json)$/.test(f)
)
if (leaked.length > 0) {
  fail(
    `the tarball ships files outside dist/: ${leaked.slice(0, 6).join(', ')}` +
      `${leaked.length > 6 ? ` (+${leaked.length - 6} more)` : ''} — check "files"`
  )
}

// ------------------------------------------------- one ESM bundle, and only one

const distJs = files.filter((f) => f.startsWith('dist/') && f.endsWith('.js'))
if (distJs.length > 1) {
  fail(
    `dist/ contains ${distJs.length} JS files (${distJs.join(', ')}) — the ` +
      'package must stay a single bundle so consumers cannot load two copies ' +
      'of the zustand store or the catalog registries. Is `splitting` back on?'
  )
}

const cjs = files.filter((f) => f.endsWith('.cjs') || f.endsWith('.d.cts'))
if (cjs.length > 0) {
  fail(
    `CJS output found (${cjs.join(', ')}) — the package is ESM-only on ` +
      'purpose; dual output risks two module instances.'
  )
}

if (pkg.type !== 'module') fail('"type" must be "module" (ESM-only package)')

const entry = readFileSync(`${pkgDir}dist/index.js`, 'utf8')

if (!/^\s*(['"])use client\1\s*;?/.test(entry)) {
  fail(
    "dist/index.js does not start with 'use client' — the whole package is " +
      'one RSC client boundary and this fails at runtime in the host, not here'
  )
}

if (!/\bexport\s*\{|\bexport\s+(default|function|class|const)\b/.test(entry)) {
  fail('dist/index.js has no ESM export statement — did the format change?')
}

// -------------------------------------------------------------- the exports map

const exportTargets = []
const walkExports = (node, path) => {
  if (typeof node === 'string') {
    exportTargets.push({ subpath: path, target: node })
    return
  }
  if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      if (key === 'require') {
        fail(
          `"exports" declares a "require" condition at ${path} — the package ` +
            'ships no CJS build, so this resolves to an ESM file under require()'
        )
      }
      walkExports(value, key.startsWith('.') ? `${path}${key.slice(1)}` : path)
    }
  }
}
walkExports(pkg.exports ?? {}, '.')

if (exportTargets.length === 0) fail('"exports" is missing — deep imports are unblocked')

for (const { subpath, target } of exportTargets) {
  const file = target.replace(/^\.\//, '')
  if (!has(file)) {
    fail(`"exports" maps ${subpath} to ${target}, which is not in the tarball`)
  }
}

if (Object.keys(pkg.exports ?? {}).some((key) => key.includes('*'))) {
  fail(
    '"exports" contains a wildcard subpath — src/index.ts is meant to be the ' +
      'only supported import path, and wildcards are not covered by semver'
  )
}

for (const field of ['main', 'module', 'types']) {
  const value = pkg[field]
  if (!value) continue
  if (!has(value.replace(/^\.\//, ''))) {
    fail(`"${field}" points at ${value}, which is not in the tarball`)
  }
}

if (!(pkg.sideEffects ?? []).some?.((glob) => glob.includes('.css'))) {
  fail('"sideEffects" must keep CSS side-effectful or bundlers drop styles.css')
}

// ------------------------------------- every import a consumer must resolve

/** Bare specifiers imported by the shipped JS and types. */
const bareImports = (source) => {
  const found = new Set()
  const patterns = [
    /(?:^|[\s;}])(?:import|export)[\s\S]*?from\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g
  ]
  for (const pattern of patterns) {
    for (const [, specifier] of source.matchAll(pattern)) {
      if (specifier.startsWith('.') || specifier.startsWith('/')) continue
      const parts = specifier.split('/')
      found.add(specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0])
    }
  }
  return found
}

const declared = new Set([
  ...Object.keys(pkg.dependencies ?? {}),
  ...Object.keys(pkg.peerDependencies ?? {}),
  ...builtinModules,
  ...builtinModules.map((m) => `node:${m}`)
])

for (const [label, source] of [
  ['dist/index.js', entry],
  ['dist/index.d.ts', readFileSync(`${pkgDir}dist/index.d.ts`, 'utf8')]
]) {
  for (const specifier of bareImports(source)) {
    if (!declared.has(specifier)) {
      fail(
        `${label} imports "${specifier}", which is in neither ` +
          '"dependencies" nor "peerDependencies" — it will not resolve for a ' +
          'consumer (it only works here because of the workspace hoist)'
      )
    }
  }
}

// React must arrive from the host, exactly once.
for (const react of ['react', 'react-dom']) {
  if (pkg.dependencies?.[react]) {
    fail(
      `"${react}" is a runtime dependency — it must be a peer dependency only, ` +
        'or a consumer can end up with two Reacts'
    )
  }
  if (!pkg.peerDependencies?.[react]) fail(`"${react}" is missing from "peerDependencies"`)
}

if (/\b(from\s*['"]react\/jsx-runtime|createElement\s*:\s*function)\b/.test(entry) === false) {
  // Informational only: the bundle should reference React, never inline it.
  if (!/from\s*['"]react['"]/.test(entry)) {
    fail('dist/index.js never imports React — is React being bundled in?')
  }
}

// ------------------------------------------------------------------- metadata

if (!/^\d+\.\d+\.\d+(?:-[\w.]+)?$/.test(pkg.version ?? '')) {
  fail(`"version" is not a publishable semver: ${pkg.version}`)
}
if (pkg.private === true) fail('"private": true — npm will refuse to publish')

// ------------------------------------------------------------------- budgets

if (packed.unpackedSize > BUDGETS.unpackedBytes) {
  fail(
    `unpacked size ${KB(packed.unpackedSize)} exceeds the ` +
      `${KB(BUDGETS.unpackedBytes)} budget — see BUDGETS in this script`
  )
}
if (sizeOf('dist/index.js') > BUDGETS.entryBytes) {
  fail(
    `dist/index.js is ${KB(sizeOf('dist/index.js'))}, over the ` +
      `${KB(BUDGETS.entryBytes)} budget — see BUDGETS in this script`
  )
}

// -------------------------------------------------------------------- report

if (problems.length > 0) {
  console.error('\n✖ verify-package: the artifact is not publishable\n')
  for (const problem of problems) console.error(`  • ${problem}`)
  console.error('')
  process.exit(1)
}

console.log(
  `✔ verify-package: ${pkg.name}@${pkg.version} — ${files.length} files, ` +
    `${KB(packed.size)} packed / ${KB(packed.unpackedSize)} unpacked, ` +
    'ESM single-bundle, exports and dependencies resolve'
)
