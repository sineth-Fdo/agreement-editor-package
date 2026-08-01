/**
 * Signature template registry.
 *
 * A template is DATA, not a React component. One declarative row list drives
 * the canvas, Preview and the exported HTML alike, so those three can never
 * disagree about what a signature block looks like — the recurring failure
 * mode when each renderer owns its own markup.
 *
 * TWO VOCABULARIES, ONE UNION. The original kinds (`heading`/`rule`/`field`/
 * `caption`/`inline`/`spacer`) describe a layout in terms of BINDABLE SLOTS:
 * the template says "a name goes here" and `SignatureBlockConfig.fields` says
 * where that name comes from. The builder kinds (`text`/`divider`/`row`)
 * describe a layout the author drew, with variables written straight into the
 * text as `{{path}}` tokens. Both are `SignatureRow`s in one list, so there is
 * exactly ONE renderer switch per surface — not two rendering systems.
 *
 * THREE TIERS, one lookup. Built-ins ship with the package; hosts register
 * their own with `registerSignatureTemplate`; authors build theirs in the
 * editor and they travel INSIDE the agreement template JSON
 * (`AgreementTemplate.signatureTemplates`), which is what makes them survive a
 * reload without this package ever owning storage. Later tiers override
 * earlier ones by id, and `findSignatureTemplate` never returns undefined.
 */
import {
  SignatureDividerStyle,
  SignatureField,
  SignatureRow,
  SignatureTemplateDefinition,
  SignatureTextRow,
  SignatureTextStyle,
  TextRun
} from '../types/template.types'

// The definitions themselves live in the schema of record (author-built
// templates are persisted inside the document); re-exported here so the
// registry stays the one place callers import signature layouts from.
export type {
  SignatureColumnsRow,
  SignatureDividerRow,
  SignatureDividerStyle,
  SignatureRow,
  SignatureTemplateDefinition,
  SignatureTextRow,
  SignatureTextStyle
} from '../types/template.types'

/** Which tier a template came from — drives what the picker lets you do. */
export type SignatureTemplateSource = 'host' | 'document'

/** Id given to a stored layout that arrived without one. */
export const FALLBACK_SIGNATURE_TEMPLATE_ID = 'signature-template'

/**
 * THE PACKAGE SHIPS NO SIGNATURE LAYOUTS, exactly as it ships no variables
 * and no collections. Every layout a block can use is either registered by
 * the host or built by the author in the Template Builder, so what a
 * signature block renders is always something someone in this project
 * decided — never a stock form full of placeholder slots nobody filled in.
 */

/** Host-registered templates (code, not document data). */
const host: SignatureTemplateDefinition[] = []
/** Author-built templates, mirrored from the open agreement template. */
let document_: SignatureTemplateDefinition[] = []

/* ------------------------------------------------------------------ */
/* Normalisation — malformed templates must not break the editor        */
/* ------------------------------------------------------------------ */

const SIGNATURE_FIELDS: SignatureField[] = [
  'name',
  'role',
  'title',
  'date',
  'signature'
]

const DIVIDER_STYLES: SignatureDividerStyle[] = [
  'solid',
  'dashed',
  'dotted',
  'double'
]

const num = (value: unknown, fallback: number): number => {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

const str = (value: unknown): string => (typeof value === 'string' ? value : '')

const runsOf = (value: unknown): TextRun[] => {
  if (!Array.isArray(value)) return [{ text: '' }]
  const runs = value
    .filter((r): r is TextRun => !!r && typeof (r as TextRun).text === 'string')
    .map((r) => (r.marks ? { text: r.text, marks: { ...r.marks } } : { text: r.text }))
  return runs.length > 0 ? runs : [{ text: '' }]
}

const TEXT_ALIGNS = ['left', 'center', 'right', 'justify']
const TEXT_TRANSFORMS = ['uppercase', 'lowercase', 'capitalize']

/**
 * A CSS value the export can safely put inside a `style="…"` attribute.
 *
 * These definitions round-trip through the HOST's storage, so a colour or
 * font name arriving from there is untrusted input that ends up serialised
 * into inline CSS. Anything that could close the declaration or the attribute
 * is dropped rather than escaped — no legitimate font name contains it.
 */
const cssValue = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined
  const clean = value.trim()
  if (!clean || /[;{}<>\\]|["]|url\s*\(|expression\s*\(/i.test(clean))
    return undefined
  return clean.slice(0, 80)
}

const positive = (value: unknown, max: number): number | undefined => {
  const n = Number(value)
  return Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : undefined
}

const pick = <T extends string>(value: unknown, allowed: string[]): T | undefined =>
  typeof value === 'string' && allowed.indexOf(value) !== -1
    ? (value as T)
    : undefined

/** Whitelists the presentation of one authored line. */
const sanitizeTextStyle = (
  raw: unknown
): SignatureTextStyle | undefined => {
  if (!raw || typeof raw !== 'object') return undefined
  const s = raw as Record<string, unknown>
  const style: SignatureTextStyle = {
    fontFamily: cssValue(s.fontFamily),
    fontSize: positive(s.fontSize, 200),
    bold: s.bold === true || undefined,
    italic: s.italic === true || undefined,
    underline: s.underline === true || undefined,
    color: cssValue(s.color),
    align: pick(s.align, TEXT_ALIGNS),
    textTransform: pick(s.textTransform, TEXT_TRANSFORMS),
    lineHeight: positive(s.lineHeight, 5),
    letterSpacing: Number.isFinite(Number(s.letterSpacing))
      ? Math.min(40, Math.max(-10, Number(s.letterSpacing)))
      : undefined,
    spaceAbove: positive(s.spaceAbove, 400),
    spaceBelow: positive(s.spaceBelow, 400)
  }
  const kept = Object.keys(style).filter(
    (key) => (style as Record<string, unknown>)[key] !== undefined
  )
  if (kept.length === 0) return undefined
  // Undefined keys are dropped so a stored line stays lean, and so an unset
  // property keeps inheriting the signature element's own typography.
  return kept.reduce<SignatureTextStyle>(
    (acc, key) => ({
      ...acc,
      [key]: (style as Record<string, unknown>)[key]
    }),
    {}
  )
}

/**
 * Coerces one stored row into a renderable one, or drops it.
 *
 * `depth` stops a hand-edited document nesting columns inside columns: a block
 * template is one level deep by design, and the renderers assume it.
 */
const sanitizeRow = (raw: unknown, depth = 0): SignatureRow | null => {
  if (!raw || typeof raw !== 'object') return null
  const row = raw as { kind?: unknown; [key: string]: unknown }

  switch (row.kind) {
    case 'rule':
      return { kind: 'rule' }
    case 'spacer':
      return { kind: 'spacer', height: Math.max(0, num(row.height, 8)) }
    case 'heading':
      return { kind: 'heading', text: str(row.text) }
    case 'caption':
      return { kind: 'caption', text: str(row.text) }
    case 'field': {
      const field = row.field as SignatureField
      return SIGNATURE_FIELDS.indexOf(field) === -1
        ? null
        : { kind: 'field', field }
    }
    case 'inline': {
      const field = row.field as SignatureField
      return SIGNATURE_FIELDS.indexOf(field) === -1
        ? null
        : { kind: 'inline', label: str(row.label), field }
    }
    case 'text': {
      const out: SignatureTextRow = { kind: 'text', runs: runsOf(row.runs) }
      const style = sanitizeTextStyle(row.style)
      if (style) out.style = style
      return out
    }
    case 'divider': {
      const line = row.line as SignatureDividerStyle
      return {
        kind: 'divider',
        line: DIVIDER_STYLES.indexOf(line) === -1 ? 'solid' : line,
        thickness: Math.max(0.5, num(row.thickness, 1)),
        color: cssValue(row.color),
        width: Math.min(100, Math.max(1, num(row.width, 100))),
        align:
          row.align === 'center' || row.align === 'right'
            ? (row.align as 'center' | 'right')
            : 'left',
        spaceAbove: Math.max(0, num(row.spaceAbove, 0)),
        spaceBelow: Math.max(0, num(row.spaceBelow, 4))
      }
    }
    case 'row': {
      // One level only — a nested grid is dropped rather than rendered wrong.
      if (depth > 0 || !Array.isArray(row.columns)) return null
      const columns = (row.columns as unknown[])
        .filter(Array.isArray)
        .map((col) =>
          (col as unknown[])
            .map((child) => sanitizeRow(child, depth + 1))
            .filter((child): child is SignatureRow => child !== null)
        )
      return columns.length === 0
        ? null
        : { kind: 'row', columns, gap: Math.max(0, num(row.gap, 16)) }
    }
    default:
      // Unknown kind from a newer editor: drop the line, keep the block.
      return null
  }
}

/**
 * Forces a stored definition into a renderable one.
 *
 * Applied on load and on every registration, so an unknown row kind, a missing
 * `rows` array or a hand-edited style can never take the editor down — the
 * worst case is a line that does not render.
 */
export const normalizeSignatureTemplate = (
  raw: Partial<SignatureTemplateDefinition> | undefined
): SignatureTemplateDefinition => ({
  id: str(raw?.id).trim() || FALLBACK_SIGNATURE_TEMPLATE_ID,
  name: str(raw?.name).trim() || 'Untitled template',
  description: str(raw?.description),
  version: Math.max(1, Math.round(num(raw?.version, 1))),
  rows: (Array.isArray(raw?.rows) ? raw.rows : [])
    .map((row) => sanitizeRow(row))
    .filter((row): row is SignatureRow => row !== null),
  defaults: raw?.defaults ? { ...raw.defaults } : undefined
})

/* ------------------------------------------------------------------ */
/* Registry                                                             */
/* ------------------------------------------------------------------ */

/**
 * Adds a signature format. Re-registering an id replaces it, so a host can
 * override a built-in without forking the package.
 */
export const registerSignatureTemplate = (
  definition: SignatureTemplateDefinition
): void => {
  const clean = normalizeSignatureTemplate(definition)
  const index = host.findIndex((t) => t.id === clean.id)
  if (index === -1) host.push(clean)
  else host[index] = clean
}

/** Registers several at once — the shape a host's JSON catalog arrives in. */
export const registerSignatureTemplates = (
  definitions: SignatureTemplateDefinition[]
): void => definitions.forEach(registerSignatureTemplate)

/**
 * Mirrors the open agreement template's author-built templates into the
 * registry, the way `setCustomVariables` mirrors author-defined variables.
 *
 * Called by <AgreementEditor> during render so pure consumers — the export
 * engine, Preview resolution — read the same list the canvas does. Passing
 * nothing clears it: templates belong to the document that defined them.
 */
export const setDocumentSignatureTemplates = (
  definitions?: SignatureTemplateDefinition[]
): void => {
  document_ = (definitions ?? []).map(normalizeSignatureTemplate)
}

export const getDocumentSignatureTemplates =
  (): SignatureTemplateDefinition[] => document_

/** Host registrations, then the document's own. */
export const getSignatureTemplates = (): SignatureTemplateDefinition[] => {
  const byId = new Map<string, SignatureTemplateDefinition>()
  const order: string[] = []
  const add = (t: SignatureTemplateDefinition) => {
    if (!byId.has(t.id)) order.push(t.id)
    byId.set(t.id, t)
  }
  host.forEach(add)
  document_.forEach(add)
  return order.map((id) => byId.get(id) as SignatureTemplateDefinition)
}

/** Which tier owns `id` today — the document tier wins, as in the lookup. */
export const signatureTemplateSource = (
  id: string
): SignatureTemplateSource | null => {
  if (document_.some((t) => t.id === id)) return 'document'
  if (host.some((t) => t.id === id)) return 'host'
  return null
}

/**
 * Looks a template up.
 *
 * Returns null when nothing answers to the id — an unset block, a layout the
 * host has not registered yet, or one that was deleted. Every renderer draws
 * an explicit "no template" state for that rather than inventing a layout:
 * silently substituting one would put wording into a signed agreement that
 * nobody chose.
 */
export const findSignatureTemplate = (
  id: string | undefined
): SignatureTemplateDefinition | null =>
  (id && getSignatureTemplates().find((t) => t.id === id)) || null

/* ------------------------------------------------------------------ */
/* Introspection                                                        */
/* ------------------------------------------------------------------ */

/** Every row, flattened through column groups. */
export const flattenSignatureRows = (
  rows: SignatureRow[]
): SignatureRow[] =>
  rows.reduce<SignatureRow[]>(
    (acc, row) =>
      row.kind === 'row'
        ? acc.concat(row, ...row.columns)
        : acc.concat(row),
    []
  )

/** Fields a template actually renders — what the panel offers to bind. */
export const templateFields = (
  definition: SignatureTemplateDefinition
): SignatureField[] => {
  const seen: SignatureField[] = []
  flattenSignatureRows(definition.rows).forEach((row) => {
    if (row.kind !== 'field' && row.kind !== 'inline') return
    if (seen.indexOf(row.field) === -1) seen.push(row.field)
  })
  return seen
}

const TOKEN_REGEX = /\{\{([^{}]+)\}\}/g

/**
 * Variable paths the template's authored text references, in first-use order.
 *
 * Drives validation, the "uses" hint in the panel and the loop manifest — the
 * builder's counterpart of `templateFields` for slot-based templates.
 */
export const signatureTemplateTokens = (
  definition: SignatureTemplateDefinition
): string[] => {
  const paths: string[] = []
  flattenSignatureRows(definition.rows).forEach((row) => {
    if (row.kind !== 'text') return
    row.runs.forEach((run) => {
      const matches = run.text.match(TOKEN_REGEX) || []
      matches.forEach((raw) => {
        const path = raw.slice(2, -2).trim()
        if (path && paths.indexOf(path) === -1) paths.push(path)
      })
    })
  })
  return paths
}

/** True when the definition has nothing that would render. */
export const isSignatureTemplateEmpty = (
  definition: SignatureTemplateDefinition
): boolean => definition.rows.length === 0

/* ------------------------------------------------------------------ */
/* Authoring helpers (the Template Builder's model layer)               */
/* ------------------------------------------------------------------ */

const slug = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)

/**
 * A stable, readable id derived from the name, made unique against `taken`.
 * Ids never change once assigned — see `saveSignatureTemplate` in the store:
 * editing keeps the id so every block already using the template follows.
 */
export const uniqueSignatureTemplateId = (
  name: string,
  taken: string[]
): string => {
  const base = slug(name) || 'signature-template'
  if (taken.indexOf(base) === -1) return base
  let n = 2
  while (taken.indexOf(`${base}-${n}`) !== -1) n += 1
  return `${base}-${n}`
}

/**
 * The starting point for "Create New Template".
 *
 * A usable signing layout rather than a blank canvas: space to sign, the rule,
 * and the three lines almost every block wants. Since the package ships no
 * layouts of its own, this is what stands in for one — the author renames the
 * lines and drops their variables in.
 */
export const createSignatureTemplateDraft = (): SignatureTemplateDefinition => ({
  id: '',
  name: '',
  description: '',
  version: 1,
  rows: [
    { kind: 'spacer', height: 22 },
    {
      kind: 'divider',
      line: 'solid',
      thickness: 1,
      width: 100,
      align: 'left',
      spaceAbove: 0,
      spaceBelow: 4
    },
    { kind: 'text', runs: [{ text: 'Name' }], style: { fontSize: 13 } },
    { kind: 'text', runs: [{ text: 'Role' }], style: { fontSize: 12 } },
    { kind: 'text', runs: [{ text: 'Date' }], style: { fontSize: 12 } }
  ],
  defaults: { align: 'left', captionScale: 0.85, ruleWidth: 1 }
})

/**
 * A copy of `definition` under a new id — how a built-in or host template is
 * "edited": the original is code and must stay as shipped, so the author gets
 * their own copy in the document instead.
 */
export const duplicateSignatureTemplate = (
  definition: SignatureTemplateDefinition,
  name: string,
  taken: string[]
): SignatureTemplateDefinition => ({
  ...normalizeSignatureTemplate(definition),
  id: uniqueSignatureTemplateId(name, taken),
  name,
  version: 1
})

export interface SignatureTemplateValidation {
  /** Block saving. */
  errors: string[]
  /** Worth telling the author, but not fatal. */
  warnings: string[]
}

/**
 * Checks a draft before it is saved.
 *
 * An unknown variable path is a WARNING, never an error: the catalog is
 * supplied by the host and may legitimately be empty at design time, or the
 * backend may resolve a path the editor has never heard of. Refusing to save
 * on that would make the builder unusable in exactly those setups.
 */
export const validateSignatureTemplate = (
  definition: SignatureTemplateDefinition,
  options: { knownPaths?: string[]; takenNames?: string[] } = {}
): SignatureTemplateValidation => {
  const errors: string[] = []
  const warnings: string[] = []
  const name = definition.name.trim()

  if (!name) errors.push('Give the template a name.')
  if ((options.takenNames ?? []).some((n) => n.toLowerCase() === name.toLowerCase()))
    errors.push(`Another template is already called “${name}”.`)
  if (definition.rows.length === 0)
    errors.push('Add at least one line to the template.')

  const known = options.knownPaths
  if (known && known.length > 0) {
    signatureTemplateTokens(definition).forEach((path) => {
      if (known.indexOf(path) === -1)
        warnings.push(`No catalog variable matches “${path}”.`)
    })
  }

  const empty = definition.rows.every(
    (row) =>
      (row.kind === 'text' &&
        row.runs.every((r) => r.text.trim() === '')) ||
      row.kind === 'spacer'
  )
  if (!errors.length && empty)
    warnings.push('This template renders only blank space.')

  return { errors, warnings }
}
