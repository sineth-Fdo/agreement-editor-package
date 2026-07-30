import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // The export engine is pure — no DOM needed. Component tests, if added
    // later, should opt into jsdom per-file with `// @vitest-environment jsdom`.
    environment: 'node',
    globals: true,
    include: ['test/**/*.test.ts', 'test/**/*.test.tsx']
  }
})
