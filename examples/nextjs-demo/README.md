# nextjs-demo

Reference host for `agreement-editor` — Next.js 16, App Router,
React 19, Tailwind v4.

```bash
npm run demo        # from the workspace root (builds the package first)
```

<http://localhost:3000> · editor at `/editor`

## Map

| File                       | Shows                                                                                                             |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `app/editor/page.tsx`      | The full props API + the imperative `ref` handle. A client component.                                              |
| `app/page.tsx`             | A **server** component — proof the package's types cross the RSC boundary even though its code cannot.             |
| `app/api/templates/route.ts` | Stand-in backend for Save/Export. Imports the package with `import type` only.                                    |
| `lib/templateApi.ts`       | Host-owned persistence: localStorage drafts, `fetch` calls, file downloads. None of this belongs in the package.    |
| `data/db.json`             | The fake database: one agreement's runtime data — scalar entities plus the arrays a loop binds to.                 |
| `lib/catalog.ts`           | Derives the `variables` / `collections` catalogs from that data. The package ships neither.                        |
| `app/layout.tsx`           | `import 'agreement-editor/styles.css'` — the zero-config styling path.                                  |

## Things worth noticing

- **Drafts survive a reload.** `onChange` fires on every edit, move and
  undo; the page debounces it into `localStorage`. Clear the
  `nextjs-demo:agreement-draft` key to start fresh.
- **Save and Export are the host's.** Remove `onSave` and the Save button and
  Ctrl+S disappear; remove `onExport` and the Export button does. The
  component has no built-in persistence to fall back on.
- **Export downloads two files** — `<name>.agreement.html` (opaque
  `{{TOKENS}}` only) and `<name>.agreement.json` (the manifest defining every
  token) — and posts the same bundle to `/api/templates`, which reports the
  placeholder counts back into the status bar.
- **The API store is in-memory** and resets whenever the dev server restarts.
- **Missing values are the author's call.** The fifth guarantor in
  `db.json` has no email — with Variables → *When a variable has no value* set
  to "Show text: Not Applicable", that block prints it while the four
  guarantors who do have one print theirs. The rule travels in the exported
  manifest, so the backend does the same.
- **Loops show real, different data.** `data/db.json` holds one agreement's
  runtime data — a customer and a loan, plus arrays of borrowers, guarantors,
  collateral, charges, a 12-row installment schedule, clauses, signatories and
  witnesses — and `lib/catalog.ts` turns the scalars into `variables` and the
  arrays into `collections`. Bind a repeating paragraph or a signature group
  to *Guarantors* and Preview walks the four guarantors: `{{name}}`,
  `{{guarantors.name}}` and the catalog's own **Guarantor Name**
  (`{{guarantor.name}}`) all mean *this* guarantor, while `{{company.name}}`
  stays the same on every block, as it should.

## Styling alternative

The layout imports the package's prebuilt stylesheet. If you would rather let
your own Tailwind build compile the library (one stylesheet, one preflight),
delete that import and add to `app/globals.css`:

```css
@source "../node_modules/agreement-editor/dist";
```

**Inside this workspace that line matches nothing** — Tailwind's scanner does
not follow the npm-workspace symlink at
`node_modules/agreement-editor`. Use the package path directly here:

```css
@source "../../../packages/agreement-editor/dist";
```

After a real `npm install` that path is an ordinary directory and the
`node_modules` form works, which is why it is the one the package README
documents.
