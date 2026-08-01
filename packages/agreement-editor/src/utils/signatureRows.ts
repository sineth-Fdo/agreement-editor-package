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

import { collectionFieldSample, ordinal } from '../models/collections'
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

  if (looping(group)) {
    // Past the data this is one of the group's blank minimum blocks. Wrapping
    // round to an earlier signatory here would print somebody's name on a line
    // meant for a different person.
    if (!hasData(ctx)) return ''
    const sample = collectionFieldSample(group.loop.collection, path, index)
    if (sample !== undefined) return sample
  }
  if (mode === 'edit') return tokenDesignLabel(path)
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
  if (looping(ctx.group)) {
    if (!hasData(ctx)) return ''
    const sample = collectionFieldSample(
      ctx.group.loop.collection,
      path,
      ctx.index
    )
    return sample ?? ''
  }
  if (ctx.mode === 'edit') return findVariable(path)?.label ?? `{{${path}}}`
  return sampleValue(path)
}
