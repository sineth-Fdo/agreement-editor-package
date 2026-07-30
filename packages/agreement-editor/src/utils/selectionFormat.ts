/**
 * Selection-level text formatting for the contentEditable.
 *
 * Two mechanisms, both leaving inline-styled DOM that domToRuns already reads
 * back into TextMarks on commit:
 *  - toggles (bold/italic/underline) use execCommand, which can turn a mark
 *    OFF as well as on and exposes queryCommandState for active indication;
 *  - set-value styles (colour, highlight, font family/size) wrap the selected
 *    range in a <span style> — avoids execCommand('fontSize')'s legacy 1–7
 *    sizes and gives real px.
 *
 * Callers keep the selection alive by invoking these from focus-preserving
 * controls (onMouseDown preventDefault), the same trick the toolbar uses.
 */

import { TOKEN_CLASS } from './richText'

export type InlineToggle = 'bold' | 'italic' | 'underline'

const enableCssStyling = (): void => {
  try {
    document.execCommand('styleWithCSS', false, 'true')
  } catch {
    /* older engines still serialise fine via domToRuns */
  }
}

/** Toggles bold/italic/underline on the current selection. */
export const toggleInline = (toggle: InlineToggle): void => {
  enableCssStyling()
  document.execCommand(toggle, false)
}

/** True when the current selection has the given toggle applied. */
export const queryToggle = (toggle: InlineToggle): boolean => {
  try {
    return document.queryCommandState(toggle)
  } catch {
    return false
  }
}

/**
 * Wraps the current (non-collapsed) selection in a span carrying `css`, so the
 * style applies to just that range. Nested spans are fine — domToRuns reads
 * the effective style from the ancestor chain.
 */
export const applyStyleToSelection = (
  css: Partial<CSSStyleDeclaration>
): void => {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return
  const range = selection.getRangeAt(0)
  if (range.collapsed) return

  const span = document.createElement('span')
  Object.assign(span.style, css)
  span.appendChild(range.extractContents())
  range.insertNode(span)

  // Re-select the newly wrapped content so consecutive tweaks keep targeting it.
  const next = document.createRange()
  next.selectNodeContents(span)
  selection.removeAllRanges()
  selection.addRange(next)
}

export const setSelectionColor = (color: string): void =>
  applyStyleToSelection({ color })

/** Empty/undefined clears the highlight (transparent → dropped by domToRuns). */
export const setSelectionHighlight = (color?: string): void =>
  applyStyleToSelection({ backgroundColor: color || 'transparent' })

export const setSelectionFontFamily = (fontFamily: string): void =>
  applyStyleToSelection({ fontFamily })

export const setSelectionFontSize = (px: number): void =>
  applyStyleToSelection({ fontSize: `${px}px` })

/* ------------------------------------------------------------------ */
/* Variable-chip selection                                             */
/* ------------------------------------------------------------------ */

const isChip = (node: unknown): node is HTMLElement =>
  node instanceof HTMLElement && node.classList.contains(TOKEN_CLASS)

/** Selects a chip node so the styling panel / variable section target it. */
export const selectChip = (chip: HTMLElement): void => {
  const range = document.createRange()
  range.selectNode(chip)
  const selection = window.getSelection()
  if (selection) {
    selection.removeAllRanges()
    selection.addRange(range)
  }
}

/**
 * The single variable chip the selection wraps (as produced by `selectChip` or
 * `applyStyleToSelection` re-selecting a wrapper), or null when the selection
 * is plain text / spans more than one node.
 */
export const selectedTokenChip = (): HTMLElement | null => {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed)
    return null
  const range = selection.getRangeAt(0)
  if (
    range.startContainer === range.endContainer &&
    range.endOffset - range.startOffset === 1
  ) {
    const child = range.startContainer.childNodes[range.startOffset]
    if (isChip(child)) return child
    // One level of wrapping (a style span applied to the chip).
    if (child instanceof HTMLElement && isChip(child.firstChild)) {
      return child.firstChild as HTMLElement
    }
  }
  return null
}

/** Repoints a chip at a new variable, updates its label, and keeps it selected. */
export const changeTokenChip = (
  chip: HTMLElement,
  path: string,
  label: string
): void => {
  chip.setAttribute('data-token', path)
  const labelEl = chip.querySelector('.ae-token-label')
  if (labelEl) labelEl.textContent = label
  selectChip(chip)
}

/**
 * Styles a chip DIRECTLY via inline styles (which beat the `.ae-token` class),
 * so formatting a variable actually shows — wrapping it in a parent span does
 * not, because the chip's own class rule wins over inherited styles.
 */
export const styleChip = (
  chip: HTMLElement,
  css: Partial<CSSStyleDeclaration>
): void => {
  Object.assign(chip.style, css)
  selectChip(chip)
}

/** Toggles a boolean-ish inline style (bold/italic/underline) on a chip. */
export const toggleChipStyle = (
  chip: HTMLElement,
  prop: 'fontWeight' | 'fontStyle' | 'textDecoration',
  onValue: string
): void => {
  const kebab = prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)
  if (chip.style.getPropertyValue(kebab) === onValue)
    chip.style.removeProperty(kebab)
  else chip.style.setProperty(kebab, onValue)
  selectChip(chip)
}
