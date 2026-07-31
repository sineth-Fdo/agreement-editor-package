/**
 * Splitting and rejoining a paragraph across a page boundary — the pure half.
 *
 * The DOM decides WHERE to split (`textMeasure.ts` finds the offset of the
 * last line that fits); everything here is plain data, so the run arithmetic
 * is unit-testable and the store can stay synchronous.
 *
 * The contract that makes the feature reversible: for any offset,
 * `joinRuns(...splitRunsAt(runs, offset))` reproduces the original text. Marks
 * survive on both sides of the cut, so splitting never changes formatting.
 */
import { AgreementElement, TextElement, TextRun } from '../types/template.types'

/**
 * Narrows to the elements that own `content.runs`. `VariableElement` also has
 * a `type` outside the text kinds but stores a path, not runs, so the check
 * has to be a real predicate rather than an exclusion of image/table.
 */
export const isTextElement = (el: AgreementElement): el is TextElement =>
  el.type === 'text' || el.type === 'heading' || el.type === 'paragraph'

/** The element kinds that flow across pages. Tables and images move whole. */
export const isFlowableText = (el: AgreementElement): boolean =>
  isTextElement(el) &&
  // A repeat element's rendered length comes from sample data, not the runs,
  // so there is nothing stable to split.
  !(el.repeat && el.repeat.enabled && el.repeat.collection)

/** Total character count across runs — the coordinate space of a split offset. */
export const runsTextLength = (runs: TextRun[]): number =>
  runs.reduce((total, run) => total + run.text.length, 0)

/** Drops empty runs, then merges neighbours that share formatting. */
const compact = (runs: TextRun[]): TextRun[] => {
  const out: TextRun[] = []
  runs.forEach((run) => {
    if (!run.text) return
    const last = out[out.length - 1]
    if (last && JSON.stringify(last.marks) === JSON.stringify(run.marks)) {
      last.text += run.text
    } else {
      out.push({ ...run })
    }
  })
  return out.length > 0 ? out : [{ text: '' }]
}

/**
 * Cuts the runs at a character offset, keeping each side's marks.
 *
 * The offset is a plain character index across the concatenated text, so it
 * can land mid-run — that run is the one that gets divided.
 */
export const splitRunsAt = (
  runs: TextRun[],
  offset: number
): [TextRun[], TextRun[]] => {
  if (offset <= 0) return [[{ text: '' }], compact(runs)]
  if (offset >= runsTextLength(runs)) return [compact(runs), [{ text: '' }]]

  const head: TextRun[] = []
  const tail: TextRun[] = []
  let seen = 0

  runs.forEach((run) => {
    const start = seen
    const end = seen + run.text.length
    seen = end

    if (end <= offset) {
      head.push({ ...run })
    } else if (start >= offset) {
      tail.push({ ...run })
    } else {
      const cut = offset - start
      head.push({ ...run, text: run.text.slice(0, cut) })
      tail.push({ ...run, text: run.text.slice(cut) })
    }
  })

  return [compact(head), compact(tail)]
}

/** Concatenates two halves back into one run list. The inverse of splitRunsAt. */
export const joinRuns = (head: TextRun[], tail: TextRun[]): TextRun[] =>
  compact([...head, ...tail])

/** The plain text a split offset indexes into. */
export const runsPlainText = (runs: TextRun[]): string =>
  runs.map((run) => run.text).join('')

/**
 * A `{{variable}}` is one atomic unit: it renders as a single chip and means
 * nothing cut in half, so a split may never land inside one.
 *
 * The offset is pulled BACK to the token's start, never forward — moving it
 * forward would push the token past the page boundary it did not fit inside.
 * Returning 0 (token starts the paragraph) is the caller's signal that there
 * is no legal split, not an instruction to split at 0.
 */
export const clampToTokenBoundary = (
  runs: TextRun[],
  offset: number
): number => {
  const text = runsPlainText(runs)
  const pattern = /\{\{[^{}]*\}\}/g
  let match = pattern.exec(text)
  while (match) {
    const start = match.index
    const end = start + match[0].length
    // Strictly inside: landing exactly on either edge keeps the token whole.
    if (offset > start && offset < end) return start
    if (start > offset) break
    match = pattern.exec(text)
  }
  return offset
}

/**
 * A split lands at the end of the last line that fits, so the tail usually
 * starts with the space that separated the two lines. Rendering that space at
 * the top of the next page would indent the first line by a hair.
 */
export const trimFlowStart = (runs: TextRun[]): TextRun[] => {
  if (runs.length === 0) return runs
  const out = runs.map((run) => ({ ...run }))
  out[0].text = out[0].text.replace(/^[ \t]+/, '')
  return compact(out)
}
