/**
 * Rich-text helpers: conversion between the persisted run model
 * (TextRun[] — pure JSON) and the browser DOM used while editing.
 *
 * EDITING MODEL: while a text element is being edited we hand the DOM to the
 * browser (uncontrolled contentEditable) and apply selection formatting with
 * document.execCommand — the browser does the hard part (splitting text
 * nodes around the selection, caret preservation). On commit we walk the
 * resulting DOM and serialise it back to runs, so HTML never reaches the
 * template JSON.
 */
import { CSSProperties } from 'react'

import { splitIntoChunks } from './variableUtils'
import { findVariable } from '../models/variables'
import { TextMarks, TextRun } from '../types/template.types'

/* ------------------------------------------------------------------ */
/* Plain-text bridges                                                  */
/* ------------------------------------------------------------------ */

export const runsToPlainText = (runs: TextRun[]): string =>
  runs.map((r) => r.text).join('')

export const plainTextToRuns = (text: string): TextRun[] => [{ text }]

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

/** Run marks -> React style. undefined fields inherit the element style. */
export const marksToCss = (marks?: TextMarks): CSSProperties | undefined => {
  if (!marks) return undefined
  const css: CSSProperties = {}
  if (marks.bold !== undefined) css.fontWeight = marks.bold ? 'bold' : 'normal'
  if (marks.italic !== undefined)
    css.fontStyle = marks.italic ? 'italic' : 'normal'
  if (marks.underline !== undefined)
    css.textDecoration = marks.underline ? 'underline' : 'none'
  if (marks.color) css.color = marks.color
  if (marks.highlightColor) css.backgroundColor = marks.highlightColor
  if (marks.fontFamily) css.fontFamily = marks.fontFamily
  if (marks.fontSize) css.fontSize = marks.fontSize
  return Object.keys(css).length > 0 ? css : undefined
}

/** Same mapping as an inline CSS string (HTML export). */
export const marksToCssString = (marks?: TextMarks): string => {
  if (!marks) return ''
  const parts: string[] = []
  if (marks.bold !== undefined)
    parts.push(`font-weight:${marks.bold ? 'bold' : 'normal'}`)
  if (marks.italic !== undefined)
    parts.push(`font-style:${marks.italic ? 'italic' : 'normal'}`)
  if (marks.underline !== undefined)
    parts.push(`text-decoration:${marks.underline ? 'underline' : 'none'}`)
  if (marks.color) parts.push(`color:${marks.color}`)
  if (marks.highlightColor)
    parts.push(`background-color:${marks.highlightColor}`)
  if (marks.fontFamily) parts.push(`font-family:${marks.fontFamily}`)
  if (marks.fontSize) parts.push(`font-size:${Math.round(marks.fontSize)}px`)
  return parts.join(';')
}

const escapeHtml = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

/**
 * CSS class marking an inline variable chip inside the contentEditable. The
 * chip is atomic (contenteditable=false); `domToRuns` reads its data-token
 * back into a {{path}} token, and the visible label / × button never leak
 * into the serialised runs.
 */
export const TOKEN_CLASS = 'ae-token'

/**
 * Markup for one atomic variable chip. `path` is the canonical token path
 * (kept in data-token for serialisation); the label is display-only. Any
 * `marks` are written as INLINE styles on the chip so they override the
 * decorative `.ae-token` class rule (inline beats a stylesheet selector) and
 * therefore actually show while editing.
 */
export const tokenChipHtml = (path: string, marks?: TextMarks): string => {
  const clean = path.trim()
  const label = findVariable(clean)?.label ?? clean
  const css = marksToCssString(marks)
  const styleAttr = css ? ` style="${css}"` : ''
  return (
    `<span class="${TOKEN_CLASS}" data-token="${escapeHtml(clean)}" contenteditable="false"${styleAttr}>` +
    `<span class="ae-token-label">${escapeHtml(label)}</span>` +
    `<button type="button" tabindex="-1" class="ae-token-x" aria-label="Remove variable">×</button>` +
    `</span>`
  )
}

/**
 * Runs -> HTML for the contentEditable (safe: text escaped, styles
 * controlled). Inline {{tokens}} are rendered as atomic chips so they read /
 * delete as a single unit while editing.
 */
export const runsToEditableHtml = (runs: TextRun[]): string =>
  runs
    .map((run) => {
      const css = marksToCssString(run.marks)
      const inner = splitIntoChunks(run.text)
        .map((chunk) =>
          chunk.kind === 'token' && chunk.path
            ? tokenChipHtml(chunk.path, run.marks)
            : escapeHtml(chunk.value)
        )
        .join('')
      return css ? `<span style="${css}">${inner}</span>` : inner
    })
    .join('')

/* ------------------------------------------------------------------ */
/* DOM -> runs (commit path)                                           */
/* ------------------------------------------------------------------ */

const isTransparent = (color: string): boolean =>
  color === 'transparent' ||
  /^rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)$/.test(color)

/** Drops empty mark objects so unformatted runs stay lean in the JSON. */
const cleanMarks = (marks: TextMarks): TextMarks | undefined =>
  Object.keys(marks).length > 0 ? { ...marks } : undefined

const marksFromElement = (el: HTMLElement, inherited: TextMarks): TextMarks => {
  const m: TextMarks = { ...inherited }
  const tag = el.tagName

  if (tag === 'B' || tag === 'STRONG') m.bold = true
  if (tag === 'I' || tag === 'EM') m.italic = true
  if (tag === 'U') m.underline = true
  if (tag === 'FONT') {
    const color = el.getAttribute('color')
    const face = el.getAttribute('face')
    if (color) m.color = color
    if (face) m.fontFamily = face
  }

  // execCommand runs with styleWithCSS=true, so most formatting arrives as
  // inline styles on spans.
  const { style } = el
  if (style.fontWeight) {
    const w = style.fontWeight
    m.bold = w === 'bold' || w === 'bolder' || parseInt(w, 10) >= 600
  }
  if (style.fontStyle) m.italic = style.fontStyle === 'italic'
  if (style.textDecoration || style.textDecorationLine) {
    const deco = style.textDecorationLine || style.textDecoration
    m.underline = deco.indexOf('underline') !== -1
  }
  if (style.color) m.color = style.color
  if (style.backgroundColor) {
    m.highlightColor = isTransparent(style.backgroundColor)
      ? undefined
      : style.backgroundColor
  }
  if (style.fontFamily) m.fontFamily = style.fontFamily.replace(/["']/g, '')
  if (style.fontSize) {
    const size = parseFloat(style.fontSize)
    if (!Number.isNaN(size)) m.fontSize = size
  }
  return m
}

const BLOCK_TAGS = ['DIV', 'P', 'LI']

/**
 * Serialises the contentEditable DOM back to runs. Newlines: <br> and block
 * boundaries (contentEditable inserts <div> on Enter) become '\n' inside the
 * run text — display mode renders them via white-space:pre-wrap.
 */
export const domToRuns = (root: HTMLElement): TextRun[] => {
  const runs: TextRun[] = []

  const push = (text: string, marks: TextMarks) => {
    if (!text) return
    runs.push({ text, marks: cleanMarks(marks) })
  }

  const walk = (node: Node, marks: TextMarks) => {
    if (node.nodeType === Node.TEXT_NODE) {
      push(node.nodeValue || '', marks)
      return
    }
    if (!(node instanceof HTMLElement)) return
    if (node.tagName === 'BR') {
      push('\n', marks)
      return
    }
    // Atomic variable chip: emit its {{path}} token with the chip's own inline
    // marks, and skip its children (the label + × button must not reach the
    // runs). The chip's decorative styling lives in a CSS class, not inline,
    // so marksFromElement only picks up styles the user actually applied.
    if (node.classList.contains(TOKEN_CLASS)) {
      const path = (node.getAttribute('data-token') || '').trim()
      if (path) push(`{{${path}}}`, marksFromElement(node, marks))
      return
    }
    const m = marksFromElement(node, marks)
    if (BLOCK_TAGS.indexOf(node.tagName) !== -1 && runs.length > 0) {
      const last = runs[runs.length - 1]
      if (!last.text.endsWith('\n')) push('\n', {})
    }
    node.childNodes.forEach((child) => walk(child, m))
  }

  root.childNodes.forEach((child) => walk(child, {}))

  // Merge adjacent runs with identical marks (execCommand fragments freely).
  const merged: TextRun[] = []
  runs.forEach((run) => {
    const last = merged[merged.length - 1]
    if (last && JSON.stringify(last.marks) === JSON.stringify(run.marks)) {
      last.text += run.text
    } else {
      merged.push({ ...run })
    }
  })

  // contentEditable leaves a trailing <br>/newline behind — trim it.
  const last = merged[merged.length - 1]
  if (last) {
    last.text = last.text.replace(/\n$/, '')
    if (!last.text) merged.pop()
  }

  return merged.length > 0 ? merged : [{ text: '' }]
}
