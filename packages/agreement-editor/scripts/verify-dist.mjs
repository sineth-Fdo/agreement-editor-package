/**
 * Post-build guard.
 *
 * The `'use client'` directive is easy to lose silently — tsup's `treeshake`
 * option, for instance, runs a Rollup pass that strips module-level
 * directives. Without it Next.js treats the package as a server module and
 * the editor fails at runtime, not at build time. Fail the build here instead.
 */
import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const dist = fileURLToPath(new URL('../dist/', import.meta.url))

const fail = (message) => {
  console.error(`\n✖ verify-dist: ${message}\n`)
  process.exit(1)
}

const js = (() => {
  try {
    return readFileSync(`${dist}index.js`, 'utf8')
  } catch {
    return fail('dist/index.js is missing — did tsup run?')
  }
})()

if (!/^\s*(['"])use client\1\s*;?/.test(js)) {
  fail("dist/index.js does not start with the 'use client' directive")
}

for (const file of ['index.d.ts', 'styles.css']) {
  try {
    if (statSync(`${dist}${file}`).size === 0) fail(`dist/${file} is empty`)
  } catch {
    fail(`dist/${file} is missing`)
  }
}

if (!readFileSync(`${dist}styles.css`, 'utf8').includes('cursor-col-resize')) {
  fail(
    'dist/styles.css looks like it did not scan src/ — Tailwind emitted no editor utilities'
  )
}

console.log('✔ verify-dist: use client directive, types and stylesheet OK')
