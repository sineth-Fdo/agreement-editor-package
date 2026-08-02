# agreement-editor

A visual, Word-like designer for printable financial documents (agreements).
Clients design templates without code; the editor outputs a **pure JSON
template** for editing round-trips, and — on Export — the TWO files the
backend consumes to render final agreements:

1. **`agreement.html`** — the layout with **opaque placeholder tokens only**
   (`{{B9313AA001}}`, `{{EL_GUARANTOR_CLAUSE}}`, `{{IMG_2}}`,
   `{{R_HIGH_VALUE}}`). Variable names never appear in the HTML.
2. **`agreement.json`** — the manifest: `code`, `version`, `variables`,
   `elements`, `rules`, `styles`, `metadata`. Every placeholder in the HTML
   has a matching definition here (enforced by
   `__tests__/exportEngine.test.ts`).

The editor does **not** render final agreements — it only designs, configures
dynamic elements, and exports.

## Install

```bash
npm install agreement-editor
```

Peer dependencies: `react` and `react-dom` (18.2+ or 19). The package is
**ESM-only** and is a single React Server Components **client boundary** —
`dist/index.js` ships with a `'use client'` banner, so a server component may
import its *types* but must not call into it.

> The editor keeps its state in a module-level store. Mount at most **one**
> `<AgreementEditor>` at a time, and don't let your bundler load two copies of
> the package (that is why it ships ESM only — no dual-package hazard).

## Styling

The UI is built with Tailwind utility classes. Pick one of two paths:

**1. Your app doesn't use Tailwind** — import the prebuilt stylesheet once,
near your app root. It contains Tailwind's preflight plus only the utilities
this package uses (~25 KB minified):

```ts
import 'agreement-editor/styles.css'
```

**2. Your app already uses Tailwind v4** — let your own build compile the
library's classes instead, so there is one stylesheet and one preflight. Add
this to your global CSS and skip the import above:

```css
@import 'tailwindcss';
@source "../node_modules/agreement-editor/dist";
```

> If you consume the package through a **workspace link** rather than a real
> install, point `@source` at the package directory itself — Tailwind's
> scanner does not follow symlinks into `node_modules`.

## Embedding in any project

The designer is a pure component: it **never touches localStorage and never
downloads files** — every outward behaviour is a callback the host provides.
No `onSave` → no Save button and Ctrl+S is a no-op; no `onExport` → no Export
button. See [`examples/nextjs-demo`](../../examples/nextjs-demo) for the
reference wiring of the full API. Import everything from the package root —
deep imports are blocked by `exports` and are not covered by semver:

```tsx
'use client'

import {
  AgreementEditor,
  type AgreementEditorHandle,
  type VariableGroup
} from 'agreement-editor'

const editorRef = useRef<AgreementEditorHandle>(null)

<AgreementEditor
  ref={editorRef}
  initialTemplate={templateFromApi}     // template to open on mount
  variables={myProjectCatalog}          // project-specific {{variables}}
  onChange={(template) => …}            // every edit / move / undo / load — persist your draft here
  onSave={(template) => api.save(t)}    // Save button & Ctrl+S (button hidden without this)
  onExport={(bundle) => api.render(b)}  // render bundle (button hidden without this)
  onSelectionChange={(el) => …}         // selected element or null
  onPreviewChange={(open) => …}
  toolbar={{ newTemplate: false }}      // hide New / Save / Export / Preview buttons
  className="h-full"                    // default: h-[calc(100vh-4rem)]
/>

// Imperative handle for host-driven flows:
editorRef.current.getTemplate() / .setTemplate(t) / .newTemplate()
editorRef.current.exportHtml() / .openPreview() / .undo() / .redo()
```

## Architecture

```
packages/agreement-editor/
├── src/
│   ├── index.ts              # the public barrel — the ONLY supported import
│   ├── styles.css            # Tailwind entry compiled to dist/styles.css
│   ├── types/
│   │   ├── template.types.ts # THE JSON schema (persisted, no HTML anywhere)
│   │   └── editor.types.ts   # editor-only types (selection, drag payloads…)
│   ├── models/
│   │   ├── constants.ts      # A4 px sizes, fonts, zoom, colours
│   │   ├── variables.ts      # runtime-variable catalog registry (host-supplied)
│   │   └── elementFactory.ts # element defaults, one place
│   ├── store/
│   │   └── editorStore.ts    # zustand store + snapshot undo/redo
│   ├── utils/
│   │   ├── templateUtils.ts  # pure query/update helpers (unit-testable)
│   │   ├── pagination.ts     # auto page-break reflow engine
│   │   ├── styleUtils.ts     # ElementStyle JSON -> CSS mapping
│   │   ├── variableUtils.ts  # {{token}} parsing / sample resolution
│   │   ├── htmlExport.ts     # the backend export bundle
│   │   └── persistence.ts    # schema migrations for stored templates
│   ├── hooks/
│   │   ├── useElementInteraction # pointer move/resize (zoom-compensated)
│   │   ├── useCanvasDrop     # palette -> page HTML5 drag & drop
│   │   └── useKeyboardShortcuts  # undo/redo/save/delete/nudge/duplicate
│   └── components/
│       ├── AgreementEditor.tsx   # shell (toolbar/sidebar/canvas/properties)
│       └── Toolbar/ Sidebar/ Canvas/ Elements/ Properties/ Preview/
├── test/exportEngine.test.ts # backend-contract tests (vitest)
├── scripts/verify-dist.mjs   # post-build guard ('use client', types, CSS)
├── tsup.config.ts            # ESM bundle + .d.ts
└── dist/                     # index.js · index.d.ts · styles.css (published)
```

## Developing

```bash
npm install          # from the workspace root
npm run build        # bundle + types + stylesheet + verify
npm run dev          # tsup --watch
npm test             # vitest — export-engine contract tests
npm run typecheck
```

`npm run build` fails loudly if `dist/index.js` loses its `'use client'`
directive or the stylesheet comes out empty — both are failures that would
otherwise only surface at runtime in a consuming app.

## Key decisions

- **JSON template, never HTML.** Every element is a typed node
  (`AgreementElement` discriminated union) with `id / type / position / size /
style / content / visibility`. The renderer, diffing, versioning and
  permissions can all reason about documents structurally.
- **Absolute positioning on fixed A4 pages** (like Acrobat's form designer).
  Dimensions are CSS px @96dpi (A4 = 794×1123) so the editor is WYSIWYG and
  px→mm conversion at print time is deterministic.
- **Auto page-breaks** (`utils/pagination.ts`): after any geometry change,
  elements overflowing the printable area cascade to the next page
  (auto-created); elements dragged above a page's top flow back to the
  previous page. Pages are never auto-deleted (an intentional blank page from
  "Page Break" must survive).
- **Smart-guide snapping** (`utils/snapping.ts`): while dragging, elements
  magnetise to the region's centre lines (solid rose guide), its edges, and
  other elements' edges/centres (dashed blue guides). The 8-screen-px magnet
  is divided by zoom so it feels identical at every zoom level; hold Alt to
  drag freely.
- **Undo/redo = template snapshots.** Discrete edits record one entry each;
  continuous gestures (drag/resize/column-drag) use
  `beginInteraction()`/`endInteraction()` so a whole gesture is one undo step.
  Live gesture updates use structural sharing (`replaceElement`) — no deep
  clone per mousemove.
- **Header/footer are single shared configs** rendered on every page; page
  numbers are a `pageNumber` element with a `{page}/{total}` format string.
- **Variables** come from a static catalog (`models/variables.ts`) today —
  swap it for a backend call without touching anything else. They exist both
  as standalone `variable` elements and as inline `{{path}}` tokens inside
  text, highlighted as chips.
- **Preview mode** reuses the exact same `PageView` with `mode="preview"`:
  variables resolved with sample values, hidden elements omitted.
- **Word-level rich text.** Text elements store **styled runs**
  (`content.runs: TextRun[]` — still pure JSON, marks like
  `bold/italic/underline/color/highlightColor/fontFamily/fontSize` per run;
  explicit `false` overrides the element style). While a text element is in
  inline edit mode, toolbar B/I/U and colour commands apply to the _current
  selection_ via `document.execCommand` (the browser splits text nodes and
  keeps the caret); on blur `utils/richText.ts#domToRuns` serialises the DOM
  back to runs — HTML never reaches the template. Formatting buttons
  `preventDefault` on mousedown so the selection survives the click. Outside
  edit mode the same buttons style the whole element; font family/size
  selects stay element-level. Old `content.text` templates are migrated on
  load (`persistence.ts#migrateTemplate`).

## Export (backend contract)

`utils/htmlExport.ts` (`exportTemplateToHtml`) returns
`{ html, manifest }`. The reference host (the demo's `app/editor/page.tsx`)
posts them to its API and downloads them as
`<name>.agreement.html` + `<name>.agreement.json`.

Placeholder kinds (all IDs generated at export by `utils/placeholderIds.ts`):

| Token                     | Kind                                                                  | Manifest section |
| ------------------------- | --------------------------------------------------------------------- | ---------------- |
| `{{B9313AA001}}`          | one scalar-variable OCCURRENCE (10-char hex)                          | `variables`      |
| `{{EL_GUARANTOR_CLAUSE}}` | repeated text (one clause repeated per collection item)               | `elements`       |
| `{{IMG_2}}`               | dynamic image (src filled at render time)                             | `elements`       |
| `{{R_HIGH_VALUE}}`        | conditional-text rule output; other rules referenced via `data-rules` | `rules`          |

```jsonc
{
  "code": "AGR-7F3A2B", // template business code (editable in Document settings)
  "version": 3,
  "variables": {
    "B9313AA001": {
      "path": "customer.nic",
      "label": "NIC",
      "elementId": "…",
      "elementType": "paragraph",
      "region": "page",
      "pageIndex": 0,
      "formatter": "currency", // optional (date/currency/…)
      "formatterOptions": { "symbol": "Rs." },
      "rules": ["R_FREQUENCY_MAP"], // mapping/formatter rules that apply
      // What to print when the runtime value is missing or blank. Already
      // merged (this variable's override, else the document default), so
      // there is nothing to look up. Absent = no policy configured.
      "whenEmpty": { "mode": "text", "text": "Not Applicable" }
    }
  },
  // The author's empty-value policy, present only when they set one. Scalars
  // carry their rule inline (above); this is what a repeated element's
  // loop-local tokens and anything else resolve against.
  "emptyValues": {
    "default": { "mode": "token" }, // token | empty | text
    "byPath": { "customer.nic": { "mode": "text", "text": "Not Applicable" } }
  },
  "elements": {
    "EL_GUARANTOR_CLAUSE": {
      "kind": "repeatText",
      "elementId": "…",
      "styleClass": "el-2",
      "config": {
        "collection": "guarantors",
        "minCount": 0,
        "maxCount": 0, // 0 = all items
        "itemHtml": "<div class=\"repeat-item\">{{name}} (holder of NIC {{nic}}) of {{address}} (the “{{ordinal}} GUARANTOR”) of the {{partLabel}}, guaranteeing {{B9313AA001}}</div>",
        "separator": "\n\n", // raw authored text
        "separatorHtml": "<br/><br/>",
        // Item fields the template uses, ALWAYS relative to one item: an
        // author who picked "Guarantor Name" ({{guarantor.name}}) from the
        // catalog inside a loop over `guarantors` meant this guarantor, and
        // the token is exported as {{name}}.
        "fields": ["name", "nic", "address"],
        // Author-defined LOOP variables in itemHtml — defined under
        // `customVariables`; a Sequence takes values[i] at iteration i.
        "loopVariables": ["partLabel"],
        // Legacy element-local sequences (pre-Variables-panel documents).
        "sequences": {},
        "builtIns": ["index", "ordinal"], // {{index}} = 1,2,3…, {{ordinal}} = 1st,2nd…
        // Placeholder ids in itemHtml that are NOT loop-local: ordinary
        // `variables` entries, identical on every iteration.
        "variables": ["B9313AA001"],
        // Empty-value rules for the loop-local tokens, keyed as they appear
        // in itemHtml. Absent/empty = the author configured no policy.
        "whenEmpty": {
          "nic": { "mode": "text", "text": "Not Applicable" }
        }
      }
    },
    "IMG_1": {
      "kind": "dynamicImage",
      "elementId": "…",
      "styleClass": "el-3",
      "config": {
        "path": "customer.photo",
        "alt": "Customer photo",
        "objectFit": "contain"
      }
    }
  },
  "rules": {
    "R_HIGH_VALUE": {
      "type": "conditionalText",
      "elementId": "…",
      "config": {
        "when": {
          "combinator": "and",
          "conditions": [
            { "variable": "loan.amount", "operator": "gt", "value": "50000" }
          ]
        },
        "thenText": "ABC",
        "elseText": "XYZ"
      }
    }
  },
  "styles": {
    "global": "@page{size:A4;margin:0}…",
    "elements": {
      "el-3": "font-family:Arial;font-size:14px;letter-spacing:1px"
    }
  },
  "metadata": {
    "templateId": "…",
    "pageCount": 2,
    "pageSize": "A4",
    "orientation": "portrait"
  }
}
```

Backend algorithm:

1. Scan tokens with `/\{\{([A-Z0-9_]+)\}\}/g`.
2. `variables[t]` → resolve `path` against runtime data, apply
   `formatter`/`rules`, replace in place. `elements[t]` of kind `repeatText`
   → repeat `itemHtml` once per collection item (capped by `maxCount`),
   joined by `separatorHtml`; inside `itemHtml`, resolve `{{token}}` against
   the ITEM first, then `customVariables[token].values[i]` (the tokens listed
   in `config.loopVariables`) and `sequences[token][i]`, then the built-ins
   `index`/`ordinal` — **everything loop-local is read at the iteration being
   rendered**, never once for the whole loop. Uppercase ids inside `itemHtml`
   (listed in `config.variables`) are ordinary `variables` entries — resolve
   them once and reuse on every iteration. `elements[t]` of kind
   `dynamicImage` → resolve the image URL. `rules[t]` → evaluate `when`,
   inject `thenText`/`elseText`.
   Wherever a resolved value is missing or blank, substitute the empty-value
   rule instead: `variables[t].whenEmpty` for a scalar, `config.whenEmpty[token]`
   for a loop-local one (`text` → print it, `empty` → print nothing, `token` →
   leave the raw `{{path}}`). A `signatureBlock`'s blocks PAST the data are
   the form's blank signing lines and stay blank whatever the rule says.
3. Evaluate visibility rules (named per element in `data-rules`); strip
   hidden elements via `data-element-id`.
4. Element CSS is class-based: inject `styles.elements` as-is (the exported
   HTML already contains the same classes in its `<style>` block).
5. Return the same HTML — no re-layout needed. Static images are embedded
   data-URLs.

## Designer UX

- **`/` or Ctrl+/** (while NOT typing) — Notion-style command palette:
  fuzzy-search every registered element/preset and insert at the active page.
- **Typing `{{` or pressing Ctrl+/ while editing text** — searchable
  variable picker at the caret; picks insert `{{path}}` chips (IDs are
  generated only at export). On a repeating element the picker lists the
  item fields, sequence variables and `index`/`ordinal` first.
- **Repeat** (text/paragraph → Properties → Repeat) — write a clause once,
  bind it to a collection (e.g. Guarantors) and it repeats per item.
  Per-iteration wording ("THIRD PART/FOURTH PART/…") is a **Sequence
  variable** with scope *Loop only*, created in the sidebar's Variables tab
  like every other custom variable and used as an ordinary `{{token}}`: it is
  read at the iteration being rendered, so it advances in repeating text and
  in signature blocks alike. The canvas shows the single template with a
  "repeats" badge; Preview and the exported bundle expand it.
- **Empty values** (sidebar → Variables → *When a variable has no value*) —
  the author decides what a missing value prints: the token, nothing, or text
  like "Not Applicable". One document-wide default plus per-variable
  overrides, listed against the variables this template actually uses. It is
  template data, not catalog data — the same `{{customer.nic}}` reads "N/A"
  on one form and stays blank on another — and it reaches the backend through
  the manifest, so the rendered document agrees with Preview. Blocks past the
  data in a signature area stay blank regardless: those are lines to sign.
- **Rules** — every element has a visual rule builder (Properties → Rules):
  visibility, conditional text, value mapping (MONTH → Monthly), formatter.
  No raw JSON editing.
- **Elements** — Text, Heading, Paragraph, Variable, Image (static or
  dynamic), Logo (image preset), Table, Page Break. Each type gets its own
  content panel in `ContentSection`.
- **Import** — toolbar Import re-opens a saved template JSON, or converts an
  existing HTML file into a starter template (best effort).
- **Ctrl+C/X/V** copy/cut/paste elements, Ctrl+D duplicate.
- **Resizable side panels** — drag the strip between either panel and the
  canvas, double-click it to restore the default, or focus it and use
  ←/→ (Shift = 4× step, Home = reset). Each panel has its own min/max, and
  both are additionally capped so the canvas keeps `CANVAS_MIN_WIDTH`: a drag
  can never push the page out of the middle, and a panel that was legal in a
  wide window is re-clamped when the window narrows. Widths are session state
  — the package stores nothing, so persist them in your host if you want them
  remembered.

## Extending (registries — no editor changes needed)

- **New element/preset**: `registerElementDefinition({ id, label, icon,
category, keywords, create })` (`models/elementRegistry.ts`) — it appears in
  the sidebar palette, the command palette and drag-and-drop automatically.
  A genuinely new `type` additionally needs: the union in
  `template.types.ts`, a factory branch, a view + `ElementRenderer` case and
  a properties panel case.
- **New formatter**: `registerFormatter({ id, label, options, applySample })`
  (`models/formatters.ts`).
- **New variables**: pass the `variables` prop — a module registry,
  swappable per host project.
- **Custom CSS**: per-element (Properties → Advanced) — exported into the
  class-based `styles` section, never inlined.
