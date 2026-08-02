# agreement-editor

npm workspaces monorepo for **`agreement-editor`** — a visual,
Word-like designer for printable agreement templates — plus a Next.js
reference host.

```
agreement-editor/
├── packages/agreement-editor/   # the publishable package (README ▸ full API)
└── examples/nextjs-demo/        # Next.js 16 App Router host app
```

## Quick start

```bash
npm install     # installs both workspaces and links the package into the demo
npm run demo    # builds the package, then starts the demo on :3000
```

Then open <http://localhost:3000/editor>.

The demo consumes the package exactly the way a separate repository would —
through `agreement-editor`, never a relative path — so anything
that works there works after `npm publish`.

## Scripts (workspace root)

| Command              | What it does                                            |
| -------------------- | ------------------------------------------------------- |
| `npm run build`      | Build the package (`dist/index.js`, `.d.ts`, CSS) + verify |
| `npm run dev`        | `tsup --watch` on the package                            |
| `npm test`           | Export-engine contract tests (vitest)                    |
| `npm run typecheck`  | `tsc --noEmit` across both workspaces                    |
| `npm run demo`       | Build the package, then `next dev`                       |
| `npm run demo:build` | Build the package, then `next build`                     |
| `npm run clean`      | Remove `node_modules`, `dist`, `.next`                   |

While iterating on the library and the demo at once, run `npm run dev` and
`npm run dev -w nextjs-demo` in two terminals — the workspace symlink means
Next picks up each rebuild of `dist/`.

## Publishing

```bash
npm publish -w agreement-editor
```

`prepublishOnly` cleans and rebuilds; only `dist/` and the README ship.

The name is **unscoped and public** — `agreement-editor` was free on npm at the
time of writing, but nothing reserves it. To keep it private instead, add to
[packages/agreement-editor/package.json](packages/agreement-editor/package.json):

```jsonc
"publishConfig": { "registry": "https://your-registry.example.com" }
// or rename to "@your-scope/agreement-editor" with:
"publishConfig": { "access": "restricted" }
```

`license` is `UNLICENSED` — change it before publishing anything public.

## What lives where

The split is the whole point of the package boundary:

- **The package renders the designer and nothing else.** It never touches
  `localStorage`, never downloads a file, and ships no variable catalog.
- **The host owns every side effect.** In the demo that is
  `examples/nextjs-demo/lib/templateApi.ts` (drafts, API calls, downloads),
  `app/api/templates/route.ts` (a stand-in backend), and
  `data/db.json` + `lib/catalog.ts` (a fake runtime database, and the mapping
  that turns it into the `variables` / `collections` props — scalars become
  variables, arrays become collections).

See [`packages/agreement-editor/README.md`](packages/agreement-editor/README.md)
for the component API, the template JSON schema, and the
`agreement.html` + `agreement.json` backend contract.
