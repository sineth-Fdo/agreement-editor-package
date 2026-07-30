/**
 * Out-of-workspace consumer smoke test.
 *
 * The demo in examples/ reaches the library through the workspace symlink, so
 * it resolves files the tarball may not ship and dependencies the root
 * node_modules happens to hoist. This packs the real tarball, installs it into
 * a throwaway project outside the repo, and checks that a stranger's app can:
 *
 *   1. resolve the package and its ./styles.css subpath (ESM resolution),
 *   2. type-check `import { AgreementEditor } from 'agreement-editor'`,
 *   3. NOT reach into dist/ via a deep import (the exports map must block it).
 *
 * Needs network for `npm install`. Run it in CI and before publishing, not on
 * every save.
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const pkgDir = fileURLToPath(new URL('..', import.meta.url))
const scratch = mkdtempSync(join(tmpdir(), 'agreement-editor-consumer-'))

const run = (command, args, options = {}) =>
  execFileSync(command, args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options
  })

const fail = (message, detail) => {
  console.error(`\n✖ verify-consumer: ${message}\n`)
  if (detail) console.error(`${detail}\n`)
  rmSync(scratch, { recursive: true, force: true })
  process.exit(1)
}

try {
  console.log('… packing the library')
  run('npm', ['pack', '--pack-destination', scratch, '--ignore-scripts'], { cwd: pkgDir })
  const tarball = readdirSync(scratch).find((f) => f.endsWith('.tgz'))
  if (!tarball) fail('npm pack produced no tarball')

  writeFileSync(
    join(scratch, 'package.json'),
    JSON.stringify(
      {
        name: 'consumer-smoke-test',
        version: '0.0.0',
        private: true,
        type: 'module'
      },
      null,
      2
    )
  )

  writeFileSync(
    join(scratch, 'tsconfig.json'),
    JSON.stringify(
      {
        compilerOptions: {
          // Deliberately the strictest realistic host config: a modern Next or
          // Vite app resolves with "bundler", and that is where an exports map
          // or a missing .d.ts dependency breaks.
          target: 'ES2022',
          lib: ['ES2022', 'DOM'],
          module: 'ESNext',
          moduleResolution: 'bundler',
          jsx: 'react-jsx',
          strict: true,
          noEmit: true,
          skipLibCheck: false
        },
        include: ['app.tsx']
      },
      null,
      2
    )
  )

  writeFileSync(
    join(scratch, 'app.tsx'),
    `import { AgreementEditor } from 'agreement-editor'\n` +
      `import type { AgreementTemplate } from 'agreement-editor'\n\n` +
      `export function Host({ template }: { template: AgreementTemplate }) {\n` +
      `  return <AgreementEditor initialTemplate={template} />\n` +
      `}\n`
  )

  console.log('… installing the tarball into a scratch project')
  run(
    'npm',
    [
      'install',
      '--no-audit',
      '--no-fund',
      '--ignore-scripts',
      `./${tarball}`,
      'react@^19',
      'react-dom@^19',
      '@types/react@^19',
      '@types/react-dom@^19',
      'typescript@^5.9'
    ],
    { cwd: scratch }
  )

  console.log('… resolving the public entry points')
  const resolve = (specifier) =>
    run(
      'node',
      [
        '--input-type=module',
        '-e',
        `console.log(import.meta.resolve(${JSON.stringify(specifier)}))`
      ],
      { cwd: scratch }
    ).trim()

  for (const specifier of ['agreement-editor', 'agreement-editor/styles.css']) {
    const resolved = resolve(specifier)
    if (!resolved.includes('agreement-editor')) {
      fail(`"${specifier}" resolved somewhere unexpected: ${resolved}`)
    }
    console.log(`  ✓ ${specifier} → ${resolved.split('node_modules/').pop()}`)
  }

  console.log('… checking that deep imports stay blocked')
  let deepImportResolved = false
  try {
    resolve('agreement-editor/dist/index.js')
    deepImportResolved = true
  } catch {
    console.log('  ✓ agreement-editor/dist/index.js is not reachable')
  }
  if (deepImportResolved) {
    fail(
      'agreement-editor/dist/index.js resolved for a consumer — the "exports" ' +
        'map is supposed to make src/index.ts the only supported import path'
    )
  }

  console.log('… type-checking a consumer component')
  try {
    run('npx', ['tsc', '--noEmit', '-p', 'tsconfig.json'], { cwd: scratch })
  } catch (error) {
    fail(
      'a consumer app does not type-check against the published types',
      `${error.stdout ?? ''}${error.stderr ?? ''}`
    )
  }

  console.log(
    '\n✔ verify-consumer: the tarball installs, resolves and type-checks ' +
      'outside the workspace\n'
  )
} catch (error) {
  if (error?.status !== undefined || error?.code) {
    fail(
      'the consumer smoke test crashed',
      `${error.stdout ?? ''}${error.stderr ?? ''}${error.stack ?? ''}`
    )
  }
  throw error
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
