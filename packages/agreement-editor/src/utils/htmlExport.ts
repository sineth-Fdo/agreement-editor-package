/**
 * Export engine — produces the TWO files the backend consumes:
 *
 *   agreement.html   layout HTML whose dynamic parts are opaque placeholder
 *                    tokens: {{B9313AA001}} (scalar variable occurrence),
 *                    {{IMG_2}} (dynamic image), {{R_HIGH_VALUE}}
 *                    (conditional-text rule). Variable NAMES never appear
 *                    in the HTML.
 *
 *   agreement.json   the manifest: every placeholder has a matching
 *                    definition under `variables` / `elements` / `rules`,
 *                    element CSS lives under `styles` (class-based, not
 *                    inlined), plus `code`, `version` and `metadata`.
 *
 * BACKEND CONTRACT:
 *   1. scan tokens with /\{\{([A-Z0-9_]+)\}\}/g
 *   2. look each token up: variables[t] -> resolve path (+formatters/rules),
 *      elements[t] -> resolve the dynamic image URL,
 *      rules[t] -> evaluate the condition, inject thenText/elseText
 *   3. evaluate visibility rules (data-rules attribute names them) and strip
 *      hidden elements via their data-element-id
 *   4. return the same HTML with tokens replaced — no re-layout needed.
 */
import { PlaceholderIdFactory } from './placeholderIds'
import { marksToCssString, runsToPlainText } from './richText'
import {
  buildRenderMatrix,
  cellBorderCss,
  flattenRows,
  markerFor,
  tableBorderCss
} from './tableModel'
import {
  normalizeSignatureConfig,
  signatureBlockWidth
} from './signatureLayout'
import { cssText, dividerCss, runCss, textRowCss } from './signatureRows'
import { getContentSize, getPageDimensions } from './templateUtils'
import {
  findSignatureTemplate,
  SignatureRow,
  SignatureTemplateDefinition
} from '../models/signatureTemplates'
import { splitIntoChunks } from './variableUtils'
import { findCollection, itemFieldPath, ordinal } from '../models/collections'
import {
  emptyValueRule,
  getEmptyValuePolicy,
  setEmptyValuePolicy
} from '../models/emptyValues'
import { FOOTER_EDGE_OFFSET, HEADER_EDGE_OFFSET } from '../models/constants'
import {
  findCustomVariable,
  getCustomVariables
} from '../models/customVariables'
import { findVariable } from '../models/variables'
import { Region } from '../types/editor.types'
import {
  AgreementElement,
  AgreementTemplate,
  CustomVariable,
  ElementRule,
  ElementStyle,
  ElementType,
  EmptyValuePolicy,
  EmptyValueRule,
  FormatterId,
  RepeatConfig,
  SignatureBlockConfig,
  SignatureElement,
  SignatureField,
  SignatureGroupConfig,
  TableElement,
  TextElement
} from '../types/template.types'

/* ------------------------------------------------------------------ */
/* Manifest types (the backend contract)                               */
/* ------------------------------------------------------------------ */

export interface ManifestVariable {
  /** Runtime data path, e.g. "customer.nic". */
  path: string
  label: string
  elementId: string
  elementType: ElementType
  region: Region
  /** 0-based page of this occurrence. */
  pageIndex: number
  /** Formatter the backend should apply (date format, currency…). */
  formatter?: FormatterId | string
  formatterOptions?: Record<string, string>
  /** Rule tokens (mapping/formatter rules) that apply to this variable. */
  rules?: string[]
  /** Set when this occurrence references an author-defined variable (see `customVariables`). */
  custom?: string
  /**
   * What to print when the runtime value is missing or blank. Present only
   * when the author configured a policy; the effective rule is already merged
   * (the variable's own override, else the document default), so the backend
   * substitutes it without consulting `emptyValues`.
   */
  whenEmpty?: EmptyValueRule
}

export interface ManifestElement {
  kind: 'dynamicImage' | 'repeatText' | 'signatureBlock'
  elementId: string
  region: Region
  pageIndex: number
  /** CSS class of the element in the HTML/styles section. */
  styleClass: string
  config: Record<string, unknown>
}

export interface ManifestRule {
  type: ElementRule['type'] | 'visibilityExpression'
  name: string
  elementId: string
  config: Record<string, unknown>
}

export interface AgreementManifest {
  code: string
  version: number
  variables: Record<string, ManifestVariable>
  /** Author-defined variable definitions, keyed by name (backend evaluates). */
  customVariables: Record<string, CustomVariable>
  /**
   * The author's empty-value policy, when the document has one: what to print
   * for a variable the runtime data leaves missing or blank. Scalar
   * occurrences carry their effective rule inline (`variables[t].whenEmpty`);
   * this section is what a repeated element's LOOP-LOCAL tokens resolve
   * against, and it documents the default for anything else.
   */
  emptyValues?: EmptyValuePolicy
  elements: Record<string, ManifestElement>
  rules: Record<string, ManifestRule>
  styles: {
    /** Page-level CSS (page box, print rules). */
    global: string
    /** Per-element CSS keyed by class name — injected by the backend as-is. */
    elements: Record<string, string>
  }
  metadata: {
    templateId: string
    name: string
    schemaVersion: number
    pageCount: number
    pageSize: 'A4'
    orientation: 'portrait' | 'landscape'
    generatedAt: string
    editor: string
    editorVersion: number
  }
}

export interface ExportBundle {
  html: string
  manifest: AgreementManifest
}

/** Back-compat alias for earlier host wiring. */
export type HtmlExportResult = ExportBundle

/* ------------------------------------------------------------------ */
/* Shared helpers                                                       */
/* ------------------------------------------------------------------ */

const escapeHtml = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const px = (n: number): string => `${Math.round(n)}px`

/** Text -> HTML preserving newlines (used inside generated item templates). */
const textToHtml = (s: string): string => escapeHtml(s).replace(/\n/g, '<br/>')

/** ElementStyle JSON -> CSS declarations (goes into the class, not inline). */
const styleCss = (style: ElementStyle): string => {
  const parts: string[] = []
  if (style.fontFamily) parts.push(`font-family:${style.fontFamily}`)
  if (style.fontSize) parts.push(`font-size:${px(style.fontSize)}`)
  if (style.fontWeight) parts.push(`font-weight:${style.fontWeight}`)
  if (style.fontStyle && style.fontStyle !== 'normal')
    parts.push(`font-style:${style.fontStyle}`)
  if (style.textDecoration && style.textDecoration !== 'none')
    parts.push(`text-decoration:${style.textDecoration}`)
  if (style.color) parts.push(`color:${style.color}`)
  if (style.backgroundColor)
    parts.push(`background-color:${style.backgroundColor}`)
  if (style.textAlign) parts.push(`text-align:${style.textAlign}`)
  if (style.lineHeight) parts.push(`line-height:${style.lineHeight}`)
  if (style.padding) parts.push(`padding:${px(style.padding)}`)
  if (style.borderStyle && style.borderStyle !== 'none') {
    parts.push(
      `border:${px(style.borderWidth || 1)} ${style.borderStyle} ${style.borderColor || '#111827'}`
    )
  }
  if (style.borderRadius) parts.push(`border-radius:${px(style.borderRadius)}`)
  if (style.opacity !== undefined && style.opacity !== 1)
    parts.push(`opacity:${style.opacity}`)
  if (style.rotation) parts.push(`transform:rotate(${style.rotation}deg)`)
  return parts.join(';')
}

/* ------------------------------------------------------------------ */
/* Export context                                                       */
/* ------------------------------------------------------------------ */

interface ExportContext {
  region: Region
  pageIndex: number
  manifest: AgreementManifest
  ids: PlaceholderIdFactory
  /** element.id -> assigned CSS class (header/footer elements repeat per page). */
  classByElement: Map<string, string>
  classSeq: { n: number }
  /** element.id -> IMG_ token (reused when the element repeats). */
  tokenByElement: Map<string, string>
  /** `${element.id}:${rule.id}` -> R_ token. */
  tokenByRule: Map<string, string>
}

/** Assigns (once per element) the CSS class carrying its visual style. */
const elementClass = (ctx: ExportContext, el: AgreementElement): string => {
  const existing = ctx.classByElement.get(el.id)
  if (existing) return existing
  ctx.classSeq.n += 1
  const cls = `el-${ctx.classSeq.n}`
  ctx.classByElement.set(el.id, cls)
  const custom = el.customCss
    ? `;${el.customCss.replace(/\s+/g, ' ').trim()}`
    : ''
  ctx.manifest.styles.elements[cls] = `${styleCss(el.style)}${custom}`
  return cls
}

/** Registers the element's rules once and returns their tokens. */
const ruleTokens = (ctx: ExportContext, el: AgreementElement): string[] => {
  const tokens: string[] = []
  const register = (rule: ElementRule) => {
    const key = `${el.id}:${rule.id}`
    let token = ctx.tokenByRule.get(key)
    if (!token) {
      token = ctx.ids.slugId('R', rule.name || rule.type)
      ctx.tokenByRule.set(key, token)
      const config: Record<string, unknown> = {}
      Object.entries(rule).forEach(([k, v]) => {
        if (['id', 'name', 'enabled', 'type'].indexOf(k) === -1) config[k] = v
      })
      ctx.manifest.rules[token] = {
        type: rule.type,
        name: rule.name || rule.type,
        elementId: el.id,
        config
      }
    }
    tokens.push(token)
  }
  ;(el.rules || []).filter((r) => r.enabled).forEach(register)

  // Legacy free-text condition -> exported as an expression visibility rule.
  if (el.visibility.condition) {
    const key = `${el.id}:legacy-condition`
    let token = ctx.tokenByRule.get(key)
    if (!token) {
      token = ctx.ids.slugId('R', 'CONDITION')
      ctx.tokenByRule.set(key, token)
      ctx.manifest.rules[token] = {
        type: 'visibilityExpression',
        name: 'Condition',
        elementId: el.id,
        config: { expression: el.visibility.condition }
      }
    }
    tokens.push(token)
  }
  return tokens
}

/** Rule tokens of a given type already registered for this element. */
const rulesOfType = (
  ctx: ExportContext,
  el: AgreementElement,
  type: ElementRule['type']
): string[] =>
  (el.rules || [])
    .filter((r) => r.enabled && r.type === type)
    .map((r) => ctx.tokenByRule.get(`${el.id}:${r.id}`))
    .filter((t): t is string => !!t)

/** Registers one scalar-variable occurrence and returns its {{TOKEN}}. */
const registerVariable = (
  ctx: ExportContext,
  el: AgreementElement,
  path: string,
  formatter?: FormatterId | string,
  formatterOptions?: Record<string, string>
): string => {
  const token = ctx.ids.variableId()
  const def = findVariable(path)
  const custom = findCustomVariable(path)
  const applicable = (el.rules || [])
    .filter(
      (r) =>
        r.enabled &&
        (r.type === 'mapping' || r.type === 'formatter') &&
        r.variable === path
    )
    .map((r) => ctx.tokenByRule.get(`${el.id}:${r.id}`))
    .filter((t): t is string => !!t)
  ctx.manifest.variables[token] = {
    path,
    label: def ? def.label : custom ? custom.label || path : path,
    elementId: el.id,
    elementType: el.type,
    region: ctx.region,
    pageIndex: ctx.pageIndex,
    // A column/explicit formatter wins; otherwise fall back to the custom var's.
    formatter:
      formatter ?? (custom && custom.format ? custom.format.type : undefined),
    formatterOptions:
      formatterOptions ??
      (custom && custom.format ? custom.format.options : undefined),
    custom: custom ? custom.name : undefined,
    rules: applicable.length > 0 ? applicable : undefined,
    // Resolved here so the backend never has to merge the override with the
    // document default — it either has a rule to apply or it has none.
    whenEmpty: emptyValueRule(path)
  }
  return `{{${token}}}`
}

/** Escapes text and swaps every inline {{path}} token for a generated ID token. */
const textWithTokens = (
  ctx: ExportContext,
  el: AgreementElement,
  text: string
): string =>
  splitIntoChunks(text)
    .map((chunk) =>
      chunk.kind === 'token' && chunk.path
        ? registerVariable(ctx, el, chunk.path)
        : escapeHtml(chunk.value)
    )
    .join('')

/** Registers a dynamic image; returns its stable {{IMG_n}} token. */
const registerDynamicImage = (
  ctx: ExportContext,
  el: AgreementElement,
  config: Record<string, unknown>
): string => {
  let token = ctx.tokenByElement.get(el.id)
  if (!token) {
    token = ctx.ids.imageId()
    ctx.tokenByElement.set(el.id, token)
    ctx.manifest.elements[token] = {
      kind: 'dynamicImage',
      elementId: el.id,
      region: ctx.region,
      pageIndex: ctx.pageIndex,
      styleClass: elementClass(ctx, el),
      config
    }
  }
  return token
}

/**
 * Tokens inside a repeat item template resolve in TWO different scopes, and
 * the manifest has to keep them apart:
 *
 *   loop-local  {{dueDate}} {{partLabel}} {{index}} — re-resolved by the
 *               backend on EVERY iteration, so they must survive verbatim
 *               inside `itemHtml`.
 *   global      {{company.name}} — an ordinary scalar occurrence that is the
 *               same on every iteration; it gets the usual opaque placeholder
 *               id and a `variables` entry (label, formatter, rules).
 *
 * Returns the token to WRITE INTO `itemHtml` — item-relative — or undefined
 * for a global. A token qualified by the collection's own name comes back
 * shortened: `{{guarantor.name}}` inside a loop over `guarantors` is THIS
 * guarantor and exports as `{{name}}`, so the backend resolves it per
 * iteration exactly as Preview does. Exporting it as a scalar instead would
 * print the first guarantor's name against every one of them.
 */
const loopLocalToken = (
  repeat: RepeatConfig,
  token: string
): string | undefined => {
  if (token === 'index' || token === 'ordinal') return token
  if (repeat.sequences.some((s) => s.name === token)) return token
  const field = itemFieldPath(repeat.collection, token)
  // A catalogued field, or a token qualified by the collection's own name.
  if (findCollection(repeat.collection) && field !== undefined) return field
  // An author-defined LOOP variable (a Sequence, say) is re-resolved per
  // iteration from `manifest.customVariables`, so it stays verbatim.
  const custom = findCustomVariable(token)
  if (custom) return custom.scope === 'loop' ? token : undefined
  if (findVariable(token)) return undefined
  // Uncatalogued collection (the backend supplies the array at runtime): a
  // bare or collection-qualified token can only be an item field.
  return field
}

/**
 * Item-template text -> HTML. Loop-local tokens pass through untouched;
 * globals are registered like any other occurrence and replaced by their
 * opaque id, so no runtime variable NAME leaks into the exported HTML.
 * Collects the ids it mints into `globals`.
 */
const repeatItemHtml = (
  ctx: ExportContext,
  el: TextElement,
  repeat: RepeatConfig,
  text: string,
  globals: string[]
): string =>
  splitIntoChunks(text)
    .map((chunk) => {
      if (chunk.kind !== 'token' || !chunk.path) return textToHtml(chunk.value)
      const local = loopLocalToken(repeat, chunk.path)
      if (local !== undefined) return textToHtml(`{{${local}}}`)
      const token = registerVariable(ctx, el, chunk.path)
      globals.push(token.slice(2, -2))
      return token
    })
    .join('')

/**
 * Registers a repeated text element; returns its stable {{EL_x}} token.
 * The item template stays in the MANIFEST with its {{field}} / {{sequence}}
 * tokens intact — the backend repeats it per collection item, resolving
 * tokens against the item first, then sequences/index/ordinal, then root
 * runtime data. Run marks (bold words etc.) are preserved as inline spans.
 */
const registerRepeatText = (ctx: ExportContext, el: TextElement): string => {
  let token = ctx.tokenByElement.get(el.id)
  if (token) return token
  const repeat = el.repeat as NonNullable<TextElement['repeat']>
  token = ctx.ids.slugId('EL', el.name || repeat.collection || 'REPEAT')
  ctx.tokenByElement.set(el.id, token)

  const globals: string[] = []
  const itemHtml = el.content.runs
    .map((run) => {
      const marksCss = marksToCssString(run.marks)
      const inner = repeatItemHtml(ctx, el, repeat, run.text, globals)
      return marksCss ? `<span style="${marksCss}">${inner}</span>` : inner
    })
    .join('')

  const sequences: Record<string, string[]> = {}
  repeat.sequences.forEach((s) => {
    if (s.name) sequences[s.name] = s.values
  })

  // Item fields actually referenced — everything loop-local that is not a
  // sequence or a built-in. Lets the backend validate the row shape upfront.
  const fields: string[] = []
  const loopVariables: string[] = []
  // Empty-value rules for the LOOP-LOCAL tokens, keyed as they appear in
  // `itemHtml`: the author set the rule against the path they wrote
  // ({{guarantor.name}}), the backend sees the item-relative token ({{name}}).
  const whenEmpty: Record<string, EmptyValueRule> = {}
  el.content.runs.forEach((run) => {
    splitIntoChunks(run.text).forEach((chunk) => {
      const { path } = chunk
      if (chunk.kind !== 'token' || !path) return
      const local = loopLocalToken(repeat, path)
      if (local === undefined) return
      const rule = emptyValueRule(path)
      if (rule && !whenEmpty[local]) whenEmpty[local] = rule
      if (local === 'index' || local === 'ordinal') return
      if (sequences[local]) return
      // An author-defined variable is not a field of the item — it is defined
      // in `customVariables` and read at the iteration index.
      if (findCustomVariable(local)) {
        if (loopVariables.indexOf(local) === -1) loopVariables.push(local)
        return
      }
      if (fields.indexOf(local) === -1) fields.push(local)
    })
  })

  ctx.manifest.elements[token] = {
    kind: 'repeatText',
    elementId: el.id,
    region: ctx.region,
    pageIndex: ctx.pageIndex,
    styleClass: elementClass(ctx, el),
    config: {
      collection: repeat.collection,
      minCount: repeat.minCount,
      maxCount: repeat.maxCount,
      itemHtml: `<div class="repeat-item">${itemHtml}</div>`,
      separator: repeat.separator,
      separatorHtml: textToHtml(repeat.separator),
      /** Item fields referenced by the template, relative to one item. */
      fields,
      /**
       * Author-defined LOOP variables referenced (Sequence, accumulator…).
       * Their definitions are in `customVariables`; a sequence takes its
       * `values[i]` at iteration i, exactly as `sequences` does.
       */
      loopVariables,
      sequences,
      /** Always available in the item template alongside `sequences`. */
      builtIns: ['index', 'ordinal'],
      /**
       * Placeholder ids inside `itemHtml` that are NOT loop-local — resolve
       * them once from `variables` and reuse on every iteration.
       */
      variables: globals,
      /**
       * What to print for a loop-local token an item leaves empty, keyed by
       * the token as it appears in `itemHtml`. Absent = no policy configured.
       */
      whenEmpty
    }
  }
  return token
}

/* ------------------------------------------------------------------ */
/* Element HTML                                                         */
/* ------------------------------------------------------------------ */

const NUMBER_COL_PX = 40

const tableHtml = (ctx: ExportContext, el: TableElement): string => {
  const c = el.content
  const numberStyle = c.numbering ? c.numbering.style : 'none'
  const hasNumber = numberStyle !== 'none'
  const startAt = c.numbering ? c.numbering.startAt : 1
  const flat = flattenRows(c.rows, c.headerRow)
  const colCount = c.columnWidths.length
  const matrix = buildRenderMatrix(flat, colCount)
  const cellBorder = cellBorderCss(c.borderPreset, el.style)
  const vAlign = c.verticalAlign || 'top'
  const headerFill = c.headerFill || '#f3f4f6'
  const columnAligns = c.columnAligns || []
  const headerAligns = c.headerAligns || columnAligns

  const cols =
    (hasNumber ? `<col style="width:${NUMBER_COL_PX}px"/>` : '') +
    c.columnWidths
      .map((w) => `<col style="width:${(w * 100).toFixed(2)}%"/>`)
      .join('')

  let bodyIdx = -1
  const rowsHtml = flat.map((f, ri) => {
    const { isHeader } = f
    if (!isHeader) bodyIdx += 1
    const zebraRow = c.zebra && !isHeader && bodyIdx % 2 === 1
    const rowBg = isHeader
      ? headerFill
      : zebraRow
        ? '#f9fafb'
        : el.style.backgroundColor || ''
    const bgCss = rowBg ? `;background-color:${rowBg}` : ''
    const borderCss = cellBorder ? `;${cellBorder}` : ''
    const headCss = isHeader ? ';font-weight:bold' : ''

    const numTd = hasNumber
      ? `<td style="padding:4px;vertical-align:${vAlign};text-align:center;color:#6b7280${headCss}${bgCss}${borderCss}">${
          isHeader ? '' : escapeHtml(markerFor(f.path, numberStyle, startAt))
        }</td>`
      : ''
    const cells = matrix[ri]
      .map((rc) => {
        const { cell } = rc
        const align =
          cell.align ||
          (isHeader ? headerAligns[rc.col] : columnAligns[rc.col]) ||
          el.style.textAlign
        const alignCss = align ? `;text-align:${align}` : ''
        const indent = rc.col === 0 && f.level > 0 ? 4 + f.level * 16 : 4
        const span =
          (rc.colSpan > 1 ? ` colspan="${rc.colSpan}"` : '') +
          (rc.rowSpan > 1 ? ` rowspan="${rc.rowSpan}"` : '')
        const content = textWithTokens(ctx, el, runsToPlainText(cell.runs))
        return `<td${span} style="padding:4px;padding-left:${indent}px;vertical-align:${vAlign};white-space:pre-wrap${alignCss}${headCss}${bgCss}${borderCss}">${content}</td>`
      })
      .join('')
    return `<tr style="height:${px(f.row.height)}">${numTd}${cells}</tr>`
  })

  const tableBorder = tableBorderCss(c.borderPreset, el.style)
  const tableStyle = `width:100%;border-collapse:collapse;table-layout:fixed${
    tableBorder ? `;${tableBorder}` : ''
  }`
  const colgroup = `<colgroup>${cols}</colgroup>`

  // Header repeat: put the header row in a <thead> that repeats on each page.
  if (c.headerRepeat && flat.length > 0 && flat[0].isHeader) {
    const thead = `<thead style="display:table-header-group">${rowsHtml[0]}</thead>`
    const tbody = `<tbody>${rowsHtml.slice(1).join('')}</tbody>`
    return `<table style="${tableStyle}">${colgroup}${thead}${tbody}</table>`
  }
  return `<table style="${tableStyle}">${colgroup}<tbody>${rowsHtml.join('')}</tbody></table>`
}

/** Inner HTML for one element (wrapper carries class + position). */

/* ------------------------------------------------------------------ */
/* Signature block                                                      */
/* ------------------------------------------------------------------ */

/**
 * How a template's data references become HTML.
 *
 * `field` resolves a bound SLOT; `text` resolves the authored text of a
 * builder line, tokens and all. The two export modes differ only in these:
 * a static block gets opaque placeholders, a looping one gets loop-local
 * `{{path}}` tokens the backend resolves per signatory.
 */
interface SignatureResolvers {
  field: (field: SignatureField) => string
  text: (raw: string) => string
}

/**
 * One signature block as HTML, built from the SAME declarative template rows
 * the editor renders — so the exported document cannot drift from the canvas.
 * Author-built templates go through this identical path: the builder produces
 * data, never markup, and there is no second renderer for it.
 */
const signatureBlockHtml = (
  definition: SignatureTemplateDefinition,
  resolve: SignatureResolvers,
  width: string
): string => {
  const defaults = definition.defaults ?? {}
  const align = defaults.align ?? 'left'
  const rule = `border-bottom:${defaults.ruleWidth ?? 1}px solid currentColor;width:100%;margin-bottom:4px`

  const rowHtml = (row: SignatureRow): string => {
    switch (row.kind) {
      case 'spacer':
        return `<div style="height:${px(row.height)}"></div>`
      case 'rule':
        return `<div style="${rule}"></div>`
      case 'heading':
        return `<div style="font-weight:600;letter-spacing:0.04em">${textToHtml(row.text)}</div>`
      case 'caption':
        return `<div style="opacity:.7;font-size:.85em">${textToHtml(row.text)}</div>`
      case 'field':
        return `<div style="word-break:break-word">${resolve.field(row.field)}</div>`
      case 'inline':
        return `<div style="display:flex;align-items:baseline;gap:6px;font-size:.85em"><span style="opacity:.7">${textToHtml(row.label)}:</span><span style="flex:1;border-bottom:1px solid currentColor">${resolve.field(row.field)}</span></div>`
      case 'divider':
        return `<div style="${cssText(dividerCss(row))}"></div>`
      case 'text': {
        const style = cssText({
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
          ...textRowCss(row.style)
        })
        const inner = row.runs
          .map((run) => {
            const marks = cssText(runCss(run))
            const text = resolve.text(run.text)
            return marks ? `<span style="${marks}">${text}</span>` : text
          })
          .join('')
        return `<div style="${style}">${inner}</div>`
      }
      case 'row': {
        const columns = row.columns
          .map(
            (column) =>
              `<div style="flex:1;min-width:0">${column.map(rowHtml).join('')}</div>`
          )
          .join('')
        return `<div style="display:flex;gap:${px(row.gap ?? 16)};align-items:flex-start;width:100%">${columns}</div>`
      }
      default:
        return ''
    }
  }

  const rows = definition.rows.map(rowHtml).join('')

  return `<div class="signature-block" style="width:${width};text-align:${align};min-width:0">${rows}</div>`
}

/**
 * A signature grid bound to a collection exports as ONE {{EL_x}} token, the
 * same contract repeat text uses: the backend knows the real signatory count,
 * the editor only ever saw samples.
 */
const registerSignatureBlock = (
  ctx: ExportContext,
  el: SignatureElement,
  config: SignatureBlockConfig,
  group: SignatureGroupConfig,
  definition: SignatureTemplateDefinition
): string => {
  const key = `${el.id}:${group.id}`
  let token = ctx.tokenByElement.get(key)
  if (token) return token
  token = ctx.ids.slugId(
    'EL',
    group.label || el.name || group.loop.collection || 'SIGNATURES'
  )
  ctx.tokenByElement.set(key, token)

  const fields: string[] = []
  const globals: string[] = []
  const loopVariables: string[] = []
  const whenEmpty: Record<string, EmptyValueRule> = {}
  // Loop-local: resolved by the backend per signatory, so the collection field
  // name is meaningful here and is not an opaque placeholder.
  const useField = (path: string): string => {
    if (fields.indexOf(path) === -1) fields.push(path)
    return `{{${path}}}`
  }
  /**
   * One authored token. A field of the bound collection — however the author
   * wrote it, `{{name}}` or `{{guarantor.name}}` — stays loop-local and is
   * emitted item-relative. Anything else is a document-wide scalar that
   * happens to sit inside a signing block ({{company.name}} on every line),
   * so it gets the usual opaque id and is resolved once.
   */
  const useToken = (path: string): string => {
    const rule = emptyValueRule(path)
    const field = itemFieldPath(group.loop.collection, path)
    if (field !== undefined) {
      if (rule && !whenEmpty[field]) whenEmpty[field] = rule
      return useField(field)
    }
    // An author-defined LOOP variable advances per BLOCK here, the way it
    // advances per repetition in a paragraph, so it stays verbatim too.
    const custom = findCustomVariable(path)
    if (custom && custom.scope === 'loop') {
      if (loopVariables.indexOf(path) === -1) loopVariables.push(path)
      if (rule && !whenEmpty[path]) whenEmpty[path] = rule
      return `{{${path}}}`
    }
    const token = registerVariable(ctx, el, path)
    globals.push(token.slice(2, -2))
    return token
  }
  const itemHtml = signatureBlockHtml(
    definition,
    {
      field: (field) => {
        const path: string | undefined = group.fields[field]
        return path ? useToken(path) : ''
      },
      text: (raw) =>
        splitIntoChunks(raw)
          .map((chunk) => {
            if (chunk.kind !== 'token' || !chunk.path)
              return textToHtml(chunk.value)
            // The group's own facts are known at export time — they describe
            // where the block sits, not what data it holds.
            if (chunk.path === 'label') return textToHtml(group.label)
            if (chunk.path === 'index' || chunk.path === 'ordinal')
              return `{{${chunk.path}}}`
            return useToken(chunk.path)
          })
          .join('')
    },
    signatureBlockWidth(config.columns, config.gap)
  )

  ctx.manifest.elements[token] = {
    kind: 'signatureBlock',
    elementId: el.id,
    region: ctx.region,
    pageIndex: ctx.pageIndex,
    styleClass: elementClass(ctx, el),
    config: {
      groupId: group.id,
      label: group.label,
      templateId: definition.id,
      collection: group.loop.collection,
      columns: config.columns,
      /**
       * Blocks to render ALWAYS, data or not — the blank lines a printed form
       * needs. NOTE this is a floor, not a fixed count: render
       * `clamp(items, minBlocks, maxBlocks)` blocks and leave the ones past
       * the data empty. `items` counts collection entries that actually carry
       * a value for one of `fields` — an entry with nothing in it must not
       * produce a block.
       */
      minBlocks: group.minBlocks,
      /** 0 = render every item. */
      maxBlocks: group.maxBlocks,
      gap: config.gap,
      itemHtml,
      /** Item fields referenced, relative to one signatory. */
      fields,
      /**
       * Author-defined loop variables referenced (defined in
       * `customVariables`); a Sequence takes its `values[i]` at block i.
       */
      loopVariables,
      /** Always available inside `itemHtml`, alongside the item's fields. */
      builtIns: ['index', 'ordinal'],
      /**
       * Placeholder ids inside `itemHtml` that are NOT loop-local — resolve
       * them once from `variables` and reuse on every block.
       */
      variables: globals,
      /**
       * What to print for a field a signatory leaves empty. Blocks PAST the
       * data are a different thing entirely — they are the blank lines the
       * form is for, and stay blank whatever this says.
       */
      whenEmpty,
      /**
       * The blocks belong to the ELEMENT's grid, which the surrounding
       * container already opens — emit them as siblings so the next group
       * continues in the same row rather than starting its own.
       */
      inlineIntoGrid: true
    }
  }

  return token
}

const elementInnerHtml = (ctx: ExportContext, el: AgreementElement): string => {
  // A conditional-text rule REPLACES the element's static content: the
  // backend evaluates the condition and injects thenText/elseText.
  const conditional = rulesOfType(ctx, el, 'conditionalText')
  if (conditional.length > 0) {
    return `<div style="white-space:pre-wrap;width:100%;height:100%">{{${conditional[0]}}}</div>`
  }

  switch (el.type) {
    case 'signature': {
      const config = normalizeSignatureConfig(el.content)
      const container = `display:flex;flex-wrap:wrap;gap:${px(config.gap)};align-content:flex-start;width:100%;height:100%`
      const width = signatureBlockWidth(config.columns, config.gap)

      // ONE container for every group, so the grid stays continuous: a group
      // that leaves a free cell is followed into it by the next one, exactly
      // as on the canvas.
      const segments = config.groups
        .filter((group) => !group.hidden)
        .map((group) => {
          const definition = findSignatureTemplate(group.templateId)
          // No layout chosen, or one that is no longer registered: contribute
          // nothing. Falling back to some other layout would put wording
          // nobody picked into a document that gets signed.
          if (!definition) return ''

          if (group.loop.enabled && group.loop.collection) {
            // The backend expands this into `clamp(items, min, max)` sibling
            // blocks; it knows the real signatory count, the editor only ever
            // saw samples.
            const token = registerSignatureBlock(
              ctx,
              el,
              config,
              group,
              definition
            )
            return `{{${token}}}`
          }

          // Static group: one block per configured slot, every field resolved
          // to an opaque placeholder so variable paths never appear in the
          // HTML.
          return Array.from({ length: Math.max(0, group.minBlocks) })
            .map((_v, index) =>
              signatureBlockHtml(
                definition,
                {
                  field: (field) => {
                    const path: string | undefined = group.fields[field]
                    return path ? textWithTokens(ctx, el, `{{${path}}}`) : ''
                  },
                  // Authored text goes through the same registration, so a
                  // variable the author typed into a custom template is just
                  // as opaque in the HTML as a bound slot. The group's own
                  // facts are known here and resolve to literal text.
                  text: (raw) =>
                    textWithTokens(
                      ctx,
                      el,
                      raw
                        .replace(/\{\{\s*label\s*\}\}/g, group.label)
                        .replace(/\{\{\s*index\s*\}\}/g, String(index + 1))
                        .replace(/\{\{\s*ordinal\s*\}\}/g, ordinal(index + 1))
                    )
                },
                width
              )
            )
            .join('')
        })
        .join('')

      return `<div style="${container}">${segments}</div>`
    }
    case 'text':
    case 'heading':
    case 'paragraph': {
      // Repeat-enabled text exports as ONE {{EL_x}} placeholder; its item
      // template + sequences live in the manifest, not the HTML.
      if (el.repeat && el.repeat.enabled && el.repeat.collection) {
        const token = registerRepeatText(ctx, el)
        return `<div style="white-space:pre-wrap;word-break:break-word;width:100%;height:100%">{{${token}}}</div>`
      }
      const runsHtml = el.content.runs
        .map((run) => {
          const inner = textWithTokens(ctx, el, run.text)
          const marksCss = marksToCssString(run.marks)
          const highlight =
            !(run.marks && run.marks.highlightColor) && el.style.highlightColor
              ? `background-color:${el.style.highlightColor}${marksCss ? ';' : ''}`
              : ''
          const css = `${highlight}${marksCss}`
          return css ? `<span style="${css}">${inner}</span>` : inner
        })
        .join('')
      return `<div style="white-space:pre-wrap;word-break:break-word;width:100%;height:100%">${runsHtml}</div>`
    }

    case 'variable':
      return `<div style="width:100%;height:100%;overflow:hidden">${registerVariable(ctx, el, el.content.path)}</div>`

    case 'image': {
      if (el.content.sourceType === 'dynamic' && el.content.path) {
        const token = registerDynamicImage(ctx, el, {
          path: el.content.path,
          alt: el.content.alt,
          objectFit: el.content.objectFit
        })
        return `<img src="{{${token}}}" alt="${escapeHtml(el.content.alt)}" style="width:100%;height:100%;object-fit:${el.content.objectFit}"/>`
      }
      return el.content.src
        ? `<img src="${el.content.src}" alt="${escapeHtml(el.content.alt)}" style="width:100%;height:100%;object-fit:${el.content.objectFit}"/>`
        : ''
    }

    case 'table':
      return tableHtml(ctx, el)

    default:
      return ''
  }
}

/** One element: positioned wrapper + style class + backend hooks. */
const elementHtml = (ctx: ExportContext, el: AgreementElement): string => {
  // Statically hidden elements with no way to become visible are skipped.
  const hasVisibilityRule =
    !!el.visibility.condition ||
    (el.rules || []).some((r) => r.enabled && r.type === 'visibility')
  if (el.visibility.hidden && !hasVisibilityRule) return ''

  const tokens = ruleTokens(ctx, el)
  const rulesAttr = tokens.length > 0 ? ` data-rules="${tokens.join(' ')}"` : ''
  const cls = elementClass(ctx, el)
  return `<div data-element-id="${el.id}" data-element-type="${el.type}"${rulesAttr} class="ag-el ${cls}" style="position:absolute;left:${px(el.position.x)};top:${px(el.position.y)};width:${px(el.size.width)};height:${px(el.size.height)}">${elementInnerHtml(ctx, el)}</div>`
}

/* ------------------------------------------------------------------ */
/* Bundle assembly                                                      */
/* ------------------------------------------------------------------ */

export const exportTemplateToHtml = (
  template: AgreementTemplate
): ExportBundle => {
  // The empty-value policy is TEMPLATE data, so honour the template being
  // exported: a host that exports server-side, without ever mounting the
  // editor that installs the registry, still gets the author's document.
  if (template.emptyValues) setEmptyValuePolicy(template.emptyValues)

  const dims = getPageDimensions(template.pageSetup)
  const content = getContentSize(template.pageSetup)
  const { margins } = template.pageSetup
  const pageCount = template.pages.length

  const globalCss = [
    '@page{size:A4;margin:0}',
    'body{margin:0;background:#ffffff}',
    `.agreement-page{position:relative;width:${px(dims.width)};height:${px(dims.height)};background:#ffffff;overflow:hidden;page-break-after:always}`,
    `.agreement-body{position:absolute;left:${px(margins.left)};top:${px(margins.top)};width:${px(content.width)};height:${px(content.height)}}`
  ].join('\n')

  const manifest: AgreementManifest = {
    code: template.code,
    version: template.version,
    variables: {},
    customVariables: Object.fromEntries(
      getCustomVariables().map((v) => [v.name, v])
    ),
    emptyValues: getEmptyValuePolicy(),
    elements: {},
    rules: {},
    styles: { global: globalCss, elements: {} },
    metadata: {
      templateId: template.id,
      name: template.name,
      schemaVersion: template.schemaVersion,
      pageCount,
      pageSize: 'A4',
      orientation: template.pageSetup.orientation,
      generatedAt: new Date().toISOString(),
      editor: 'agreement-designer',
      editorVersion: 2
    }
  }

  const shared = {
    manifest,
    ids: new PlaceholderIdFactory(),
    classByElement: new Map<string, string>(),
    classSeq: { n: 0 },
    tokenByElement: new Map<string, string>(),
    tokenByRule: new Map<string, string>()
  }

  const band = (kind: 'header' | 'footer', pageIndex: number): string => {
    const config = kind === 'header' ? template.header : template.footer
    if (!config.enabled || config.elements.length === 0) return ''
    const ctx: ExportContext = { ...shared, region: kind, pageIndex }
    const top =
      kind === 'header'
        ? HEADER_EDGE_OFFSET
        : dims.height - FOOTER_EDGE_OFFSET - config.height
    const children = config.elements.map((el) => elementHtml(ctx, el)).join('')
    return `<div class="agreement-${kind}" style="position:absolute;left:${px(margins.left)};top:${px(top)};width:${px(content.width)};height:${px(config.height)}">${children}</div>`
  }

  const pages = template.pages
    .map((page, pageIndex) => {
      const ctx: ExportContext = { ...shared, region: 'page', pageIndex }
      const body = page.elements.map((el) => elementHtml(ctx, el)).join('')
      return `<div class="agreement-page" data-page-index="${pageIndex}">${band('header', pageIndex)}<div class="agreement-body">${body}</div>${band('footer', pageIndex)}</div>`
    })
    .join('\n')

  const elementCss = Object.entries(manifest.styles.elements)
    .map(([cls, css]) => `.${cls}{${css}}`)
    .join('\n')

  const html = [
    '<!DOCTYPE html>',
    '<html><head><meta charset="utf-8"/>',
    `<title>${escapeHtml(template.name)}</title>`,
    `<style>\n${globalCss}\n${elementCss}\n</style>`,
    '</head><body>',
    pages,
    '</body></html>'
  ].join('\n')

  return { html, manifest }
}
