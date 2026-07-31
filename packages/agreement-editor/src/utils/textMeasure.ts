/**
 * Where does a paragraph cross the page boundary?
 *
 * The only honest answer comes from the browser's own line breaking, so this
 * measures the element as it is actually rendered rather than re-implementing
 * text layout. `Range.getBoundingClientRect()` over a prefix of the text gives
 * the height that prefix occupies; the offset we want is the largest prefix
 * still inside the available height.
 *
 * Because every character on a line shares that line's bottom edge, the
 * largest fitting prefix ends exactly at a LINE boundary — no extra snapping,
 * and never a half-line sliced through the middle.
 *
 * DOM-only, so it is not covered by the node test suite; the pure run
 * arithmetic it feeds lives in textFlow.ts and is.
 */

/** Sub-pixel rounding must not make a line that fits look like it doesn't. */
const FIT_EPSILON = 0.5

/** Does this engine expose Range geometry? Everything here depends on it. */
const canMeasureRanges = (): boolean =>
  typeof document !== 'undefined' &&
  typeof document.createRange === 'function' &&
  typeof document.createRange().getBoundingClientRect === 'function'

interface TextPosition {
  node: Text
  /** Offset of this text node's first character in the element's text. */
  start: number
}

/** Every text node under the element, in document order. */
const textPositions = (root: HTMLElement): TextPosition[] => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const positions: TextPosition[] = []
  let start = 0
  let node = walker.nextNode()
  while (node) {
    const text = node as Text
    positions.push({ node: text, start })
    start += text.data.length
    node = walker.nextNode()
  }
  return positions
}

/** Total characters the element renders — the split offset's coordinate space. */
export const renderedTextLength = (root: HTMLElement): number =>
  textPositions(root).reduce((total, p) => total + p.node.data.length, 0)

/**
 * Height occupied by the first `offset` characters.
 *
 * A Range ending mid-line still reports the full line's bottom, which is
 * exactly the behaviour that snaps the result to a line boundary.
 */
const prefixHeight = (
  root: HTMLElement,
  positions: TextPosition[],
  offset: number
): number => {
  if (offset <= 0) return 0

  const target = positions.find(
    (p) => offset <= p.start + p.node.data.length
  )
  if (!target) return root.scrollHeight

  const range = document.createRange()
  range.setStart(root, 0)
  range.setEnd(target.node, offset - target.start)

  const rect = range.getBoundingClientRect()
  if (rect.height === 0) return 0
  return rect.bottom - root.getBoundingClientRect().top
}

/** True when the caret sits at the very end of the element's text. */
export const caretAtEndOf = (root: HTMLElement): boolean => {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return false

  const range = selection.getRangeAt(0)
  if (!root.contains(range.endContainer)) return false

  const after = document.createRange()
  after.selectNodeContents(root)
  after.setStart(range.endContainer, range.endOffset)
  // Only whitespace left after the caret still counts as "typing at the end".
  return after.toString().trim().length === 0
}

/**
 * Split offset for RUNS text, measured on a throwaway mirror.
 *
 * WHY A MIRROR: while editing, a variable renders as a chip showing its human
 * label, so DOM character offsets and run offsets are different coordinate
 * spaces — a mapping between them is fiddly and drifts around <br> and block
 * boundaries. Rendering the runs' own plain text (tokens as `{{path}}`) makes
 * the offset it returns already a run offset, with no conversion at all.
 *
 * It also measures the RIGHT thing: the split has to be correct for how the
 * document finally renders and exports, not for the transient chip layout that
 * only exists while the caret is in the element.
 *
 * The mirror is inserted next to the live element so it inherits exactly the
 * same style cascade, and removed before returning.
 */
export const findRunsSplitOffset = (
  reference: HTMLElement,
  plainText: string,
  availableHeight: number
): number | null => {
  const parent = reference.parentElement
  if (!parent) return null

  const mirror = document.createElement('div')
  mirror.style.position = 'absolute'
  mirror.style.top = '0'
  mirror.style.left = '-99999px'
  mirror.style.visibility = 'hidden'
  mirror.style.pointerEvents = 'none'
  mirror.style.width = `${reference.clientWidth}px`
  mirror.style.whiteSpace = 'pre-wrap'
  mirror.style.wordBreak = 'break-word'
  mirror.style.height = 'auto'
  mirror.textContent = plainText

  parent.appendChild(mirror)
  try {
    return findSplitOffset(mirror, availableHeight)
  } finally {
    parent.removeChild(mirror)
  }
}

/**
 * Puts the caret at a character offset, counting through the element's text
 * nodes. Used after a split moves the text the user was typing in.
 */
export const placeCaretAt = (root: HTMLElement, offset: number): void => {
  const positions = textPositions(root)
  const selection = window.getSelection()
  if (!selection) return

  const range = document.createRange()
  const target = positions.find(
    (p) => offset <= p.start + p.node.data.length
  )

  if (target) {
    range.setStart(target.node, Math.max(0, offset - target.start))
  } else {
    // Past the end (or no text at all) — land at the very end instead.
    range.selectNodeContents(root)
    range.collapse(false)
  }
  range.collapse(true)
  selection.removeAllRanges()
  selection.addRange(range)
}

/**
 * The bottom edge of every rendered line box, relative to the element's top.
 *
 * A Range over the whole content reports one rect per line box, which is the
 * only reliable way to know where lines actually end once wrapping, mixed font
 * sizes and inline chips are in play. These are the ONLY positions a page may
 * cut at — cutting anywhere else slices a line in half horizontally, leaving
 * its top on one page and its bottom on the next.
 */
export const lineBottomsOf = (root: HTMLElement): number[] => {
  if (!canMeasureRanges()) return []

  const range = document.createRange()
  range.selectNodeContents(root)
  if (typeof range.getClientRects !== 'function') return []

  const rects = Array.from(range.getClientRects())
  if (rects.length === 0) return []

  const top = root.getBoundingClientRect().top
  const bottoms = rects
    .map((rect) => Math.round((rect.bottom - top) * 100) / 100)
    .filter((bottom) => bottom > 0)

  return Array.from(new Set(bottoms)).sort((a, b) => a - b)
}

/** Height of the first rendered line — the granularity a split can move by. */
export const firstLineHeight = (root: HTMLElement): number => {
  const positions = textPositions(root)
  if (positions.length === 0) return 0

  const range = document.createRange()
  range.setStart(positions[0].node, 0)
  range.setEnd(
    positions[0].node,
    Math.min(1, positions[0].node.data.length)
  )
  const rects = range.getClientRects()
  if (rects.length > 0) return rects[0].height

  // A single empty text node still occupies a line box.
  return root.getBoundingClientRect().height
}

/**
 * The character offset at which the text stops fitting in `availableHeight`,
 * or `null` when all of it fits.
 *
 * Binary search is valid because a prefix's height never decreases as the
 * prefix grows — text flows one way down the page.
 */
export const findSplitOffset = (
  root: HTMLElement,
  availableHeight: number
): number | null => {
  // No layout engine (jsdom, and some older/embedded engines) means no line
  // boxes to find. Report "it all fits" rather than throwing: the worst case
  // is text that does not split, which the whole-element cascade still
  // catches. Throwing here would take down the render.
  if (!canMeasureRanges()) return null

  const positions = textPositions(root)
  const total = positions.reduce((n, p) => n + p.node.data.length, 0)
  if (total === 0) return null
  if (availableHeight <= 0) return 0

  // Everything fits — nothing to split.
  if (prefixHeight(root, positions, total) <= availableHeight + FIT_EPSILON) {
    return null
  }

  let low = 0
  let high = total
  while (low < high) {
    const mid = Math.ceil((low + high) / 2)
    if (prefixHeight(root, positions, mid) <= availableHeight + FIT_EPSILON) {
      low = mid
    } else {
      high = mid - 1
    }
  }

  // Not even the first line fits. Splitting at 0 would move the whole
  // paragraph and leave an empty head behind, so let the caller decide.
  return low > 0 ? low : 0
}
