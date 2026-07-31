/**
 * Page fragmentation for text.
 *
 * A paragraph that outgrows the printable area is SPLIT at the page boundary:
 * the lines that fit stay, the rest becomes a real element at the top of the
 * next page. Both halves live in the template, because `.agreement-page` clips
 * overflow on export — text left hanging past the boundary would simply vanish
 * from the rendered document.
 *
 * WHY MEASURE INSTEAD OF CALCULATE: only the browser knows where its own line
 * breaks land, once fonts, kerning, inline chips and the element's width are
 * all in play. This reads the elements the canvas already rendered.
 *
 * WHY IT DOES NOT OSCILLATE: a correct split leaves less than one line of
 * slack under the last fitting line — by definition, since the next line was
 * what did not fit. So the rejoin test is "is there a WHOLE line of room
 * spare", which is false immediately after a split and only becomes true once
 * the author actually deletes enough text. Split and rejoin therefore cannot
 * take turns firing.
 */
import { RefObject, useCallback, useEffect, useRef } from 'react'

import { useEditorStore } from '../store/editorStore'
import { AgreementElement, TemplatePage } from '../types/template.types'
import { domToRuns } from '../utils/richText'
import { getContentSize } from '../utils/templateUtils'
import {
  clampToTokenBoundary,
  isFlowableText,
  runsPlainText,
  runsTextLength
} from '../utils/textFlow'
import {
  caretAtEndOf,
  findRunsSplitOffset,
  findSplitOffset,
  firstLineHeight
} from '../utils/textMeasure'

/** Slack under the last line before a rejoin is worth attempting, in px. */
const REJOIN_SLACK = 2

/** Height differences below this are sub-pixel noise, not a box to resize. */
const HEIGHT_EPSILON = 1

/**
 * Marks the node whose box the text actually flows in. The positioned wrapper
 * around an element has the AUTHORED height, so its scrollHeight cannot reveal
 * an overflow; this is the inner element that the text overflows.
 */
export const FLOW_ATTR = 'data-flow-id'

const runsOf = (el: AgreementElement) =>
  'runs' in el.content ? el.content.runs : null

/**
 * Measures every flowable paragraph on a page and splits or rejoins it.
 *
 * `contentHeight` is the printable body height; an element's available height
 * is whatever is left below its own top edge.
 */
/**
 * Flow WHILE TYPING — the case the measurement pass below cannot cover.
 *
 * React never re-renders the contentEditable mid-keystroke (that is what keeps
 * the caret stable), so the template has not seen the new text yet and the
 * element renders no `FLOW_ATTR` node to measure. This reads the live editable
 * on input instead: when what the user has typed no longer fits above the page
 * bottom, it commits the split and lets the caret follow its text over.
 *
 * Returns the handler to attach to the editable's `onInput`.
 */
export const useTypingFlow = (
  editableRef: RefObject<HTMLElement | null>,
  element: AgreementElement,
  isEditing: boolean
): (() => void) => {
  const pending = useRef(0)

  const check = useCallback(() => {
    const node = editableRef.current
    if (!node || !isEditing || !isFlowableText(element)) return

    const store = useEditorStore.getState()
    const contentHeight = getContentSize(store.template.pageSetup).height
    const available = contentHeight - element.position.y
    if (available <= 0) return

    // Cheap reject first: only pay for run serialisation and a mirror render
    // once the text has actually outgrown the space.
    if (node.scrollHeight <= available) return

    const runs = domToRuns(node)
    const plain = runsPlainText(runs)
    const raw = findRunsSplitOffset(node, plain, available)
    if (raw === null) return

    const offset = clampToTokenBoundary(runs, raw)
    // 0 means not even one line fits, or a variable at the very start would
    // have to be cut — neither is a legal split.
    if (offset <= 0 || offset >= runsTextLength(runs)) return

    store.splitTextFlowWhileEditing(
      element.id,
      runs,
      offset,
      available,
      caretAtEndOf(node)
    )
  }, [editableRef, element, isEditing])

  // Coalesce to one check per frame: a fast typist fires input far more often
  // than the browser lays out, and each check costs a mirror render.
  return useCallback(() => {
    if (pending.current) cancelAnimationFrame(pending.current)
    pending.current = requestAnimationFrame(() => {
      pending.current = 0
      check()
    })
  }, [check])
}

export const useTextFlow = (
  body: RefObject<HTMLElement | null>,
  page: TemplatePage,
  contentHeight: number,
  enabled: boolean
): void => {
  // One measurement pass at a time: splitting mutates the store, which
  // re-renders and re-fires the effect. Without this the intermediate render
  // would be measured and split again from stale geometry.
  const busy = useRef(false)

  const measure = useCallback(() => {
    if (busy.current) return
    const root = body.current
    if (!root) return
    const store = useEditorStore.getState()
    // Never re-flow the paragraph under the caret: the split would move text
    // out from under the user mid-keystroke.
    const editing = store.editingElementId

    for (const el of page.elements) {
      if (el.id === editing) continue
      if (!isFlowableText(el)) continue
      if (el.visibility.hidden) continue

      const node = root.querySelector<HTMLElement>(
        `[${FLOW_ATTR}="${el.id}"]`
      )
      const runs = runsOf(el)
      if (!node || !runs) continue

      const available = contentHeight - el.position.y
      // Starts below the page bottom already — the cascade, not the flow
      // engine, is what needs to deal with this one.
      if (available <= 0) continue

      const raw = findSplitOffset(node, available)

      if (raw === null) {
        // It all fits. Is there a whole line spare to pull back up?
        if (el.continuesTo) {
          const slack = available - node.scrollHeight
          const line = firstLineHeight(node)
          if (line > 0 && slack >= line + REJOIN_SLACK) {
            busy.current = true
            store.rejoinTextFlow(el.id)
            break
          }
        }
        // A continuation is created before its height can be measured, so its
        // box starts as a guess. Settle it now that it has rendered, or the
        // page below it gaps (too tall) or clips it (too short).
        if (el.continuedFrom || el.continuesTo) {
          const actual = node.scrollHeight
          if (Math.abs(actual - el.size.height) > HEIGHT_EPSILON) {
            busy.current = true
            store.fitTextHeight(el.id, actual)
            break
          }
        }
        continue
      }

      // Never cut a variable in half — pull back to its start.
      const offset = clampToTokenBoundary(runs, raw)

      // Not even one line fits (or a variable at the very start would have to
      // be cut): splitting would leave an empty head, so let the whole element
      // cascade instead.
      if (offset <= 0) continue
      if (offset >= runsTextLength(runs)) continue

      busy.current = true
      store.splitTextFlow(el.id, offset, available)
      break
    }
  }, [body, page.elements, contentHeight])

  useEffect(() => {
    busy.current = false
    if (!enabled) return undefined

    // After layout, not during it: fonts and sample data land late, and
    // measuring mid-commit reads the previous frame's geometry.
    const frame = requestAnimationFrame(measure)
    return () => cancelAnimationFrame(frame)
  }, [enabled, measure])
}
