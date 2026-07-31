/**
 * Paste as plain text ("Keep Text Only").
 *
 * WHY: pasting from Word, a browser or another editor drops the source's
 * markup into the contentEditable, carrying its font, size, colour, background
 * and line height as inline styles. `domToRuns` then faithfully turns those
 * inline styles into run marks (see `marksFromElement`), so one paste
 * permanently writes foreign typography into the template JSON — and because
 * the marks live on individual runs, nothing in the toolbar visibly undoes it.
 * Stripping at the paste boundary is the only place this stays cheap.
 *
 * Pasted text carries NO marks of its own, so it inherits whatever formatting
 * is at the caret — it adopts the destination's style, like the surrounding
 * paragraph.
 *
 * Variables are the one thing that survives. Copy a sentence containing a
 * variable and it pastes back as the same chip, because the clipboard's HTML
 * flavour is re-read for its `{{path}}` tokens and the chips are rebuilt from
 * scratch — never reusing the copied markup, which would drag its styles along.
 */
import type React from 'react'

import {
  TOKEN_CLASS,
  domToRuns,
  runsToEditableHtml,
  runsToPlainText
} from './richText'

/**
 * Invisible characters that make pasted text behave unpredictably: zero-width
 * spaces and joiners survive every edit and silently break token matching and
 * word wrapping, and a BOM can land at the head of the run.
 */
const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF]/g

/**
 * Normalises what the clipboard hands over. Line endings first, then the
 * lookalikes: a non-breaking space renders like a space but wraps differently
 * and compares unequal, which is precisely the "looks fine, behaves oddly"
 * class of paste bug.
 */
export const normalizePastedText = (raw: string): string =>
  raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u2028\u2029]/g, '\n')
    .replace(/\u00A0/g, ' ')
    .replace(ZERO_WIDTH, '')

/**
 * The text behind a clipboard payload.
 *
 * `text/plain` is the browser's own flattening and gets newlines right, so it
 * wins by default. The exception is content copied from inside this editor:
 * there, `text/plain` degrades a variable chip to its human label ("Client
 * Name") and loses the path, so the HTML flavour is re-read through
 * `domToRuns` — which already maps chips to `{{path}}` and block boundaries to
 * newlines — and then flattened, dropping every mark.
 */
const clipboardText = (data: DataTransfer): string => {
  const html = data.getData('text/html')
  if (html && html.indexOf(TOKEN_CLASS) !== -1) {
    // DOMParser is inert: no scripts run and no resources load, unlike
    // assigning innerHTML on a detached node. The markup is never inserted
    // into the live document — only walked for its text and tokens.
    const parsed = new DOMParser().parseFromString(html, 'text/html')
    return runsToPlainText(domToRuns(parsed.body))
  }
  return data.getData('text/plain') || ''
}

/**
 * Inserts text at the caret when `execCommand('insertText')` is unavailable.
 * Newlines become <br>, which is what `domToRuns` reads back as '\n'.
 */
const insertAtCaret = (text: string): void => {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return

  const range = selection.getRangeAt(0)
  range.deleteContents()

  const fragment = document.createDocumentFragment()
  text.split('\n').forEach((line, index) => {
    if (index > 0) fragment.appendChild(document.createElement('br'))
    if (line) fragment.appendChild(document.createTextNode(line))
  })

  const tail = fragment.lastChild
  range.insertNode(fragment)
  if (!tail) return

  range.setStartAfter(tail)
  range.collapse(true)
  selection.removeAllRanges()
  selection.addRange(range)
}

/** Replaces the selection with plain text, keeping the caret after it. */
export const insertPlainText = (text: string): void => {
  if (!text) return
  // execCommand is deprecated but remains the only API that participates in
  // the browser's native undo stack for a contentEditable — the same reason
  // the toolbar uses it for selection formatting. A manual Range insert
  // (below) loses Ctrl+Z inside the editing session.
  try {
    if (document.execCommand('insertText', false, text)) return
  } catch {
    /* fall through */
  }
  insertAtCaret(text)
}

/**
 * Markup for pasted text: escaped text, plus a live chip for every `{{token}}`
 * in it. Built from a SINGLE mark-less run, so the output carries no inline
 * styles at all — the formatting comes from the caret, the chips come back.
 *
 * Any `{{path}}` in the text becomes a chip, whatever its origin. That is the
 * same rule the editable already applies every time it opens (see
 * `runsToEditableHtml`), so paste and re-edit agree.
 */
export const pastedTextToHtml = (text: string): string =>
  runsToEditableHtml([{ text }])

/**
 * Inserts markup this module generated. Never used for clipboard markup — the
 * string is always built from escaped text by `pastedTextToHtml`.
 */
const insertGeneratedHtml = (html: string): void => {
  try {
    if (document.execCommand('insertHTML', false, html)) return
  } catch {
    /* fall through */
  }

  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return

  const range = selection.getRangeAt(0)
  range.deleteContents()

  // <template> parses inertly, and the markup is ours regardless.
  const holder = document.createElement('template')
  holder.innerHTML = html
  const tail = holder.content.lastChild
  range.insertNode(holder.content)
  if (!tail) return

  range.setStartAfter(tail)
  range.collapse(true)
  selection.removeAllRanges()
  selection.addRange(range)
}

/**
 * `onPaste` for a text element. Drops every trace of the source's formatting,
 * but keeps its variables: tokens land as the same atomic chips they were
 * copied as, rather than as literal `{{path}}` text the user would have to
 * reopen the element to see resolved.
 */
export const handleTokenAwarePaste = (
  event: React.ClipboardEvent<HTMLElement>
): void => {
  if (!event.clipboardData) return
  // Nothing below runs the default paste, so the source markup never reaches
  // the DOM at all.
  event.preventDefault()
  event.stopPropagation()

  const text = normalizePastedText(clipboardText(event.clipboardData))
  if (!text) return
  insertGeneratedHtml(pastedTextToHtml(text))
}

/**
 * `onPaste` for editables with no chip support — table cells, which commit
 * through `innerText`. Chips copied from a text element still survive as their
 * `{{path}}` text, which is the canonical form the cell stores anyway.
 */
export const handlePlainTextPaste = (
  event: React.ClipboardEvent<HTMLElement>
): void => {
  if (!event.clipboardData) return
  event.preventDefault()
  event.stopPropagation()
  insertPlainText(normalizePastedText(clipboardText(event.clipboardData)))
}
