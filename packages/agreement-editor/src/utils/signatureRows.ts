/**
 * Presentation of the Template Builder's row kinds, and the values that fill
 * them — the shared half of "one template, three surfaces".
 *
 * Every declaration is built ONCE here, as a `CSSProperties` object of string
 * values, and the export serialises the same object with `cssText`. That is
 * what keeps the canvas, Preview and the exported HTML from drifting: they do
 * not each write their own styles, they render the same declarations.
 */
import { CSSProperties } from 'react'

import {
  collectionFieldSample,
  findCollection,
  itemFieldPath,
  ordinal
} from '../models/collections'
import { customVariableSample } from '../models/customVariables'
import { withEmptyValue } from '../models/emptyValues'
import { findVariable, sampleValue } from '../models/variables'
import {
  SignatureDividerRow,
  SignatureTextStyle
} from '../models/signatureTemplates'
import { RenderMode } from '../types/editor.types'
import {
  SignatureField,
  SignatureGroupConfig,
  TextRun
} from '../types/template.types'
import { splitIntoChunks } from './variableUtils'

const kebab = (prop: string): string =>
  prop.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)

/** Declarations -> an inline style string for the exported HTML. */
export const cssText = (decl: CSSProperties): string =>
  Object.keys(decl)
    .filter((key) => {
      const value = (decl as Record<string, unknown>)[key]
      return value !== undefined && value !== ''
    })
    .map((key) => `${kebab(key)}:${(decl as Record<string, unknown>)[key]}`)
    .join(';')

const px = (n: number | undefined): string | undefined =>
  n === undefined ? undefined : `${n}px`

/* ------------------------------------------------------------------ */
/* Row styling                                                          */
/* ------------------------------------------------------------------ */

/**
 * A divider is a bordered box, not an `<hr>`: a border gives dashed/dotted/
 * double styling, a colour and a thickness in one declaration, and it prints
 * reliably (browsers drop `hr` styling in some print paths).
 *
 * Width is a percentage of the block, so a divider keeps its proportions as
 * the signature element is resized.
 */
export const dividerCss = (row: SignatureDividerRow): CSSProperties => {
  const thickness = row.thickness ?? 1
  const align = row.align ?? 'left'
  return {
    borderBottomStyle: row.line ?? 'solid',
    borderBottomWidth: `${thickness}px`,
    borderBottomColor: row.color || 'currentColor',
    width: `${row.width ?? 100}%`,
    marginTop: px(row.spaceAbove ?? 0),
    marginBottom: px(row.spaceBelow ?? 4),
    marginLeft: align === 'right' || align === 'center' ? 'auto' : undefined,
    marginRight: align === 'left' || align === 'center' ? 'auto' : undefined,
    // A double border needs room to draw both lines.
    minHeight: row.line === 'double' ? `${thickness * 3}px` : undefined
  }
}

/** Authored text styling; unset properties inherit the element's own style. */
export const textRowCss = (style?: SignatureTextStyle): CSSProperties => {
  if (!style) return {}
  return {
    fontFamily: style.fontFamily,
    fontSize: px(style.fontSize),
    fontWeight: style.bold === undefined ? undefined : style.bold ? '700' : '400',
    fontStyle: style.italic ? 'italic' : undefined,
    textDecoration: style.underline ? 'underline' : undefined,
    color: style.color,
    textAlign: style.align,
    // CSS, so it applies to the variable's RUNTIME value too — the canvas,
    // Preview and the exported document all print the same case, and the
    // underlying data is untouched.
    textTransform: style.textTransform,
    lineHeight: style.lineHeight === undefined ? undefined : String(style.lineHeight),
    letterSpacing: px(style.letterSpacing),
    marginTop: px(style.spaceAbove),
    marginBottom: px(style.spaceBelow)
  }
}

/** Marks -> declarations, for a run inside an authored line. */
export const runCss = (run: TextRun): CSSProperties => {
  const marks = run.marks
  if (!marks) return {}
  return {
    fontWeight: marks.bold === undefined ? undefined : marks.bold ? '700' : '400',
    fontStyle: marks.italic === undefined ? undefined : marks.italic ? 'italic' : 'normal',
    textDecoration:
      marks.underline === undefined ? undefined : marks.underline ? 'underline' : 'none',
    color: marks.color,
    backgroundColor: marks.highlightColor,
    fontFamily: marks.fontFamily,
    fontSize: px(marks.fontSize)
  }
}

/* ------------------------------------------------------------------ */
/* Values                                                               */
/* ------------------------------------------------------------------ */

export interface SignatureValueContext {
  group: SignatureGroupConfig
  /** Which block of THIS GROUP — 0-based, so "BORROWER 1" is index 0. */
  index: number
  /**
   * How many of the group's blocks have data behind them. Blocks at or past
   * this are the group's blank minimum: they render empty rather than
   * repeating an earlier signatory.
   */
  dataItems: number
  mode: RenderMode
}

const looping = (group: SignatureGroupConfig): boolean =>
  !!group.loop.enabled && !!group.loop.collection

/** True when this block sits on real data rather than being a blank line. */
const hasData = (ctx: SignatureValueContext): boolean =>
  looping(ctx.group) && ctx.index < ctx.dataItems

/**
 * The value behind one `{{path}}` written into an authored line.
 *
 * Resolution order: the group's own facts (`label`, `index`, `ordinal`), then
 * the bound COLLECTION ITEM — `{{name}}` means this signatory's name, exactly
 * as in a repeating paragraph — then the global catalog.
 *
 * `label` and the position tokens resolve whether or not the group loops:
 * they are facts about where the block sits, which is what lets one template
 * title itself "BORROWER 1" and "COBORROWER 2" without a template per party.
 *
 * On the canvas an unresolved path shows the variable's LABEL, so the author
 * sees the shape of the block without business data ever looking stored.
 */
export const signatureTokenValue = (
  path: string,
  ctx: SignatureValueContext
): string => {
  const { group, index, mode } = ctx
  if (path === 'label') return group.label
  if (path === 'index') return String(index + 1)
  if (path === 'ordinal') return ordinal(index + 1)

  // The canvas is a DESIGN surface: it shows what the slot is, never what the
  // data happens to be. Sample values there make business data look stored in
  // the template, and they change the shape of a block the author is laying
  // out.
  if (mode === 'edit') return tokenDesignLabel(path)

  if (looping(group)) {
    // Past the data this is one of the group's blank minimum blocks: EVERY
    // per-item token stays blank there. Neither an earlier signatory's value
    // nor an empty-value stand-in belongs on a line somebody is meant to sign
    // by hand — "Not Applicable" printed above a signature rule is worse than
    // the blank it replaced.
    const blank = !hasData(ctx)
    const field = itemFieldPath(group.loop.collection, path)
    if (field !== undefined) {
      if (blank) return ''
      const sample = collectionFieldSample(group.loop.collection, field, index)
      if (sample !== undefined) return withEmptyValue(path, sample)
    }
    // A sequence written by the author advances with the blocks, exactly as it
    // does in a repeating paragraph.
    const custom = customVariableSample(path, index)
    if (custom !== undefined) return blank ? '' : withEmptyValue(path, custom)
  }
  return sampleValue(path)
}

/** What a token reads as at design time: its label, else the raw path. */
export const tokenDesignLabel = (path: string): string =>
  findVariable(path)?.label ?? path

/** One authored run's text with its tokens resolved. */
export const resolveSignatureRunText = (
  text: string,
  ctx: SignatureValueContext
): string =>
  splitIntoChunks(text)
    .map((chunk) =>
      chunk.kind === 'token' && chunk.path
        ? signatureTokenValue(chunk.path, ctx)
        : chunk.value
    )
    .join('')

/**
 * The value for one BOUND SLOT (`field` / `inline` rows).
 *
 * Empty means the binding is unset or this is a blank line, and the caller
 * renders the template's own rule or label instead — which is exactly what a
 * signing form needs somebody to write on.
 */
export const signatureFieldValue = (
  field: SignatureField,
  ctx: SignatureValueContext
): string => {
  const path = ctx.group.fields[field]
  if (!path) return ''
  if (ctx.mode === 'edit') return findVariable(path)?.label ?? `{{${path}}}`
  if (looping(ctx.group)) {
    const blank = !hasData(ctx)
    const field = itemFieldPath(ctx.group.loop.collection, path)
    if (field !== undefined) {
      if (blank) return ''
      const sample = collectionFieldSample(
        ctx.group.loop.collection,
        field,
        ctx.index
      )
      return withEmptyValue(path, sample)
    }
    const custom = customVariableSample(path, ctx.index)
    if (custom !== undefined) return blank ? '' : withEmptyValue(path, custom)
  }
  return sampleValue(path)
}

/**
 * How many blocks a bound group has real data for — what Preview grows to.
 *
 * Counted from the FRONT and stopped at the first item with nothing in it, so
 * a gap in the data can never shift a signatory into somebody else's slot.
 * `paths` is everything the group actually reads: its field bindings plus the
 * tokens its template writes. If none of those name a field of the bound
 * collection there is no value to grow on, so the group stays at its minimum —
 * which is what makes "bind a variable and the extra blocks appear" true.
 */
export const signatureDataItems = (
  group: SignatureGroupConfig,
  paths: string[]
): number => {
  if (!looping(group)) return 0
  const collection = findCollection(group.loop.collection)
  if (!collection) return 0

  // A binding counts when it ADDRESSES the item, however it was written —
  // the bare field, or qualified with the collection's own name.
  const bound = paths
    .map((path) => itemFieldPath(collection.path, path))
    .filter((path): path is string =>
      collection.fields.some((field) => field.path === path)
    )
  if (bound.length === 0) return 0

  let items = 0
  while (items < collection.sampleCount) {
    const filled = bound.some((path) => {
      const value = collectionFieldSample(collection.path, path, items)
      return value !== undefined && value.trim() !== ''
    })
    if (!filled) break
    items += 1
  }
  return items
}
