/**
 * Preview reflow.
 *
 * The editor is an absolute-position canvas: every element sits at a fixed
 * (x, y) with the height the author drew. That is exact for static content,
 * but a repeat element expands to N repetitions in Preview and becomes TALLER
 * than its box — so it would render straight through whatever sits below it.
 *
 * This hook measures what each element actually rendered as, and pushes every
 * element that starts BELOW a grown one down by the extra height. Elements
 * beside a grown element (their top is above its bottom) are left alone, so
 * two-column layouts don't drift apart.
 *
 * Edit mode never uses this — the canvas keeps exact boxes so dragging,
 * snapping and resizing stay predictable.
 */
import { useCallback, useLayoutEffect, useRef, useState } from 'react'

import { AgreementElement } from '../types/template.types'
import { normalizeSignatureConfig } from '../utils/signatureLayout'
import { lineBottomsOf } from '../utils/textMeasure'

/** Elements whose rendered height can exceed the authored box in Preview. */
export const canGrowInPreview = (el: AgreementElement): boolean => {
  // A signature grid bound to a collection expands exactly like repeat text:
  // its rendered height comes from the data, not from the authored box.
  if (el.type === 'signature') {
    // ANY bound group makes the area data-sized: the others still render, but
    // the height is no longer the authored box's.
    return normalizeSignatureConfig(el.content).groups.some(
      (group) => !group.hidden && group.loop.enabled && !!group.loop.collection
    )
  }
  return (
    (el.type === 'text' || el.type === 'heading' || el.type === 'paragraph') &&
    !!el.repeat &&
    el.repeat.enabled &&
    !!el.repeat.collection
  )
}

/** Sub-pixel noise must not trigger a reflow loop. */
const GROWTH_EPSILON = 1

type Offsets = Record<string, number>

const sameOffsets = (a: Offsets, b: Offsets): boolean => {
  const aKeys = Object.keys(a)
  const bKeys = Object.keys(b)
  if (aKeys.length !== bKeys.length) return false
  return aKeys.every(
    (k) => Math.abs((a[k] || 0) - (b[k] || 0)) < GROWTH_EPSILON
  )
}

/**
 * An element whose rendered content runs past the bottom of its page.
 *
 * Only Preview produces these, and only for elements it cannot split in the
 * template: a repeat expands from SAMPLE data, while the export hands the
 * backend a single `{{EL_x}}` token to expand from REAL data. Baking a
 * sample-sized split into the template would be wrong for every document
 * whose real collection is a different length. So Preview shows the
 * continuation visually and the template stays a single element.
 */
export interface PreviewSpill {
  elementId: string
  /** Rendered top edge within the page body, offsets included. */
  top: number
  /** Height the element actually rendered at, not its authored box. */
  height: number
  /**
   * Element-relative positions where the content moves to the next page,
   * ascending. Always line bottoms, so no line is ever cut in half.
   */
  cuts: number[]
  /**
   * Pages past its authored one where this content BEGINS. Non-zero when the
   * element was itself pushed onto a later page and only then ran out of room,
   * so its slices continue from there rather than from the authored page.
   */
  startStep: number
}

/** Sub-pixel tolerance when deciding whether a line fits. */
const CUT_EPSILON = 0.5

/** Tops within this distance are one row — side by side, not one after another. */
const SAME_ROW_EPSILON = 1

/** What the runtime layout needs to know about one element. */
export interface FlowItem {
  id: string
  /** Authored top edge. */
  y: number
  /** Authored box height. */
  height: number
  /** Height it actually rendered at — larger than `height` once a loop expands. */
  measured: number
}

/**
 * How far each element moves down once the elements BEFORE it have expanded.
 *
 * A repeat paragraph is a single logical block: every element that follows it
 * in document order belongs after its LAST item, not after its authored box.
 *
 * Document order, not geometry, is what decides this. The previous rule asked
 * whether an element sat below the grown element's authored BOX — but a loop
 * is authored at the height of one item, so anything tucked underneath it sits
 * inside that box, failed the test, and rendered in the middle of the expanded
 * items. Ordering by top edge and accumulating growth is what makes the block
 * behave like a block, whatever its authored height was.
 *
 * Elements sharing a top edge are one row (a two-column layout): they receive
 * the same shift and never push each other, and the row contributes its
 * tallest growth to whatever comes after it.
 *
 * TWO RULES, both needed:
 *  - accumulated growth moves each row down by however much the rows before it
 *    expanded, which PRESERVES the gaps the author drew;
 *  - a cursor at the previous row's rendered bottom then stops any row
 *    starting inside the content above it. Growth alone is not enough: an
 *    element authored overlapping the loop's box is still overlapping after
 *    both have moved by the same amount.
 */
export const computeFlowOffsets = (items: FlowItem[]): Offsets => {
  const ordered = [...items].sort((a, b) => a.y - b.y || a.id.localeCompare(b.id))
  const offsets: Offsets = {}

  let shift = 0
  // Bottom edge of the last row as RENDERED — nothing may start above it.
  let cursor = 0
  let index = 0

  while (index < ordered.length) {
    const rowTop = ordered[index].y
    const row: FlowItem[] = []

    while (
      index < ordered.length &&
      ordered[index].y - rowTop < SAME_ROW_EPSILON
    ) {
      row.push(ordered[index])
      index += 1
    }

    const wanted = rowTop + shift
    const top = cursor > wanted + GROWTH_EPSILON ? cursor : wanted

    const delta = top - rowTop
    if (delta > GROWTH_EPSILON) row.forEach((it) => (offsets[it.id] = delta))

    // Carry BOTH forward: where this row had to move to, plus how much it
    // expanded. Passing on only the movement would let the cursor close the
    // gap the author drew after the loop; passing on only the growth would let
    // a row that had to be clamped drift back up.
    const rowGrowth = Math.max(...row.map((it) => it.measured - it.height))
    shift = delta + (rowGrowth > GROWTH_EPSILON ? rowGrowth : 0)
    cursor = top + Math.max(...row.map((it) => it.measured))
  }

  return offsets
}

/**
 * An element pushed off its own page by a spilling element above it, and where
 * it lands instead.
 *
 * Without this, content under a loop is translated down by the loop's full
 * expanded height, straight past the bottom of the page — where the printable
 * area clips it and it simply disappears. It belongs on the page where the
 * loop's last item finishes.
 */
export interface PreviewRelocation {
  elementId: string
  /** Pages past its authored one. */
  step: number
  /** Top edge on that page. */
  y: number
  /**
   * Set when it does not fit on the page it moved to either: the height to
   * show there, with the rest continuing as slices.
   */
  clipHeight?: number
}

export interface PreviewFlowReport {
  spills: PreviewSpill[]
  relocations: PreviewRelocation[]
}

/**
 * Extra preview pages a template page's content needs beyond its own.
 *
 * Zero when everything fits; 2 when the content reaches two pages further on.
 */
export const extraPagesFor = (report: PreviewFlowReport): number => {
  let extra = 0
  report.spills.forEach((spill) => {
    spill.cuts.forEach((_cut, index) => {
      extra = Math.max(extra, spill.startStep + index + 1)
    })
  })
  report.relocations.forEach((moved) => {
    extra = Math.max(extra, moved.step)
  })
  return extra
}

/**
 * Where each template page's OWN elements render in the preview.
 *
 * Template page N is NOT preview page N: a page whose loops expand occupies
 * several preview pages, and every page after it has to start beyond them.
 * Without this, page 2's elements are drawn on top of page 1's continuations —
 * which is exactly where an element set to "start on a new page" ended up,
 * since the canvas had already moved it to page 2.
 */
export const previewPageStarts = (extraPerPage: number[]): number[] => {
  const starts: number[] = []
  let cursor = 0
  extraPerPage.forEach((extra) => {
    starts.push(cursor)
    cursor += Math.max(0, extra) + 1
  })
  return starts
}

/**
 * Every position at which this page's content moves to the next one.
 *
 * `contentBreaks` are the line-snapped cuts of whatever is being sliced. They
 * are NOT the whole story: a loop can expand a long way and still finish
 * inside the printable area, cutting nothing — while pushing everything under
 * it past the bottom. With no cuts there were no breaks, so nothing was moved
 * and those elements were simply clipped out of existence.
 *
 * So the page bottom itself is a break whenever content reaches beyond it,
 * repeated for as many pages as the content actually spans.
 */
export const pageBreaksFor = (
  contentBreaks: number[],
  extent: number,
  contentHeight: number
): number[] => {
  if (contentHeight <= 0) return []

  const breaks = Array.from(new Set(contentBreaks.filter((b) => b > 0))).sort(
    (a, b) => a - b
  )

  let last = breaks.length > 0 ? breaks[breaks.length - 1] : 0
  while (
    last + contentHeight < extent - CUT_EPSILON &&
    breaks.length < MAX_CUTS
  ) {
    last += contentHeight
    breaks.push(last)
  }

  return breaks
}

/**
 * Maps a position on a page that breaks at `breaks` to the page it really
 * falls on, and where on it.
 *
 * `breaks` are absolute positions in the page's own coordinate space where
 * content moves to the next page — the cut positions of whatever is spilling.
 * Returns null when the position is still on the original page.
 */
export const relocationFor = (
  top: number,
  breaks: number[]
): { step: number; y: number } | null => {
  let step = 0
  let base = 0
  breaks.forEach((position, index) => {
    if (top >= position - CUT_EPSILON) {
      step = index + 1
      base = position
    }
  })
  // Clamped: an element caught by the epsilon sits a fraction of a pixel
  // BEFORE the break, which would otherwise place it just above the printable
  // top of the page it moves to.
  return step > 0 ? { step, y: Math.max(0, top - base) } : null
}

/** Runaway guard: a document is never legitimately this many pages of one element. */
const MAX_CUTS = 500

/**
 * Where to cut an oversized element, in element-relative px.
 *
 * Cuts land on LINE BOTTOMS, never on the raw page edge — cutting at the page
 * edge slices whichever line straddles it, showing its top half on one page
 * and its bottom half on the next.
 *
 * `lineBottoms` must be ascending. When no whole line fits in the space left
 * (a single line taller than the page), it falls back to a hard cut at the
 * limit, because making no progress would loop forever.
 */
export const computePageCuts = (
  lineBottoms: number[],
  totalHeight: number,
  firstAvailable: number,
  pageHeight: number
): number[] => {
  if (pageHeight <= 0 || totalHeight <= 0) return []
  // No room at all — the element starts past the bottom of this page. There is
  // nothing to cut HERE; the caller has to place it on the page it belongs to
  // and measure the room it has there. Returning a cut anyway would emit a
  // negative position that goes on to corrupt every other element's placement.
  if (firstAvailable <= 0) return []

  const cuts: number[] = []
  let consumed = 0
  let limit = firstAvailable

  while (consumed < totalHeight - CUT_EPSILON && cuts.length < MAX_CUTS) {
    if (limit >= totalHeight - CUT_EPSILON) break

    // The last line that ends at or before the limit, and after what has
    // already been shown.
    let cut = 0
    for (const bottom of lineBottoms) {
      if (bottom > limit + CUT_EPSILON) break
      if (bottom > consumed + CUT_EPSILON) cut = bottom
    }
    if (cut <= consumed + CUT_EPSILON) cut = limit

    cuts.push(cut)
    consumed = cut
    limit = consumed + pageHeight
  }

  return cuts
}

/**
 * Turns cut positions into the slice each following page must draw.
 *
 * `top` places the element so the already-shown part sits above the page,
 * and `clipHeight` bounds the slice to the lines that belong on that page —
 * without it the slice would spill its own tail over the page below.
 */
export const spillContinuations = (
  spill: PreviewSpill
): { step: number; top: number; clipHeight: number }[] =>
  spill.cuts.map((cut, index) => ({
    step: index + 1,
    top: -cut,
    clipHeight: (spill.cuts[index + 1] ?? spill.height) - cut
  }))

export interface PreviewFlow {
  /** Ref callback for an element's positioned wrapper. */
  register: (id: string) => (node: HTMLDivElement | null) => void
  /** Extra px this element must move down to clear the ones above it. */
  offsetOf: (id: string) => number
  /**
   * Height to clip this element to on its own page, if its content continues
   * onto the next one. Clipping at the first line boundary — rather than
   * letting the page edge do it — is what stops a line being cut in half.
   */
  clipOf: (id: string) => number | undefined
}

export const usePreviewFlow = (
  elements: AgreementElement[],
  enabled: boolean,
  contentHeight?: number,
  onFlow?: (report: PreviewFlowReport) => void
): PreviewFlow => {
  const nodes = useRef(new Map<string, HTMLDivElement>())
  /**
   * Last known rendered geometry, kept alive after the node goes away.
   *
   * An element moved to a later page stops rendering on this one, so its node
   * unregisters. Falling back to the AUTHORED height then erases the very
   * growth that moved it: everything re-stacks upwards, lands back on the
   * elements above, and the layout oscillates. With three loops — where the
   * second and third are the ones that move — that is exactly when it shows.
   */
  const geometry = useRef(new Map<string, { measured: number; lines: number[] }>())
  const [offsets, setOffsets] = useState<Offsets>({})
  const [clips, setClips] = useState<Offsets>({})

  // Measurement must not depend on the CALLER's function identity: a fresh
  // `onFlow` on every render would rebuild `measure`, re-fire the layout
  // effect, and measure again, forever.
  const flowCallback = useRef(onFlow)
  flowCallback.current = onFlow

  const register = useCallback(
    (id: string) => (node: HTMLDivElement | null) => {
      if (node) nodes.current.set(id, node)
      else nodes.current.delete(id)
    },
    []
  )

  const measure = useCallback(() => {
    // Drop entries for elements that have left the page, so a deleted id can
    // never resurrect a stale height.
    const live = new Set(elements.map((el) => el.id))
    geometry.current.forEach((_v, id) => {
      if (!live.has(id)) geometry.current.delete(id)
    })

    // offsetHeight, not getBoundingClientRect: it is layout px, unaffected by
    // any zoom transform an ancestor may apply. It is also unaffected by the
    // clip we apply to spilling elements — that is done with `clip-path`,
    // which paints less without changing layout, precisely so that measuring
    // a clipped element cannot feed back into the decision to clip it.
    const next = computeFlowOffsets(
      elements.map((el) => {
        const node = nodes.current.get(el.id)
        if (node) {
          // Refresh while it is on screen; the entry then survives the element
          // being moved to another page.
          geometry.current.set(el.id, {
            measured: node.offsetHeight,
            lines: lineBottomsOf(node)
          })
        }
        const known = geometry.current.get(el.id)
        return {
          id: el.id,
          y: el.position.y,
          height: el.size.height,
          measured: known ? known.measured : el.size.height
        }
      })
    )

    // translateY does not affect layout, so re-measuring after applying the
    // offsets yields the same growth — the equality guard settles it there.
    setOffsets((prev) => (sameOffsets(prev, next) ? prev : next))

    // Report whatever now runs past the page bottom, so the modal can draw the
    // remainder on the following pages.
    const report = flowCallback.current
    if (!report || !contentHeight) return
    const nextClips: Offsets = {}
    const spills: PreviewSpill[] = []
    /** Overflowing elements that cannot be sliced; the page ends at their top. */
    const atomicBreaks: number[] = []

    const topOf = (el: AgreementElement) => el.position.y + (next[el.id] || 0)
    const geometryOf = (el: AgreementElement) =>
      el.visibility.hidden ? undefined : geometry.current.get(el.id)

    // PASS 1 — only elements that actually START on this page.
    //
    // An element pushed beyond the page bottom has a top GREATER than the
    // printable height, which would make the space available to it negative
    // and computePageCuts return nonsense cuts. Those cuts become page breaks
    // below, so the damage spreads to every other element's placement — which
    // is why this only ever showed up once a preview reached three pages.
    elements.forEach((el) => {
      const known = geometryOf(el)
      if (!known) return
      const top = topOf(el)
      if (top >= contentHeight) return

      if (top + known.measured > contentHeight + GROWTH_EPSILON) {
        // Nothing to cut ON: an image or a table has no line boxes, so it can
        // only move whole. Ending the page at its top edge does exactly that,
        // and carries whatever follows it along.
        if (known.lines.length === 0) {
          if (top > GROWTH_EPSILON) atomicBreaks.push(top)
          return
        }

        const cuts = computePageCuts(
          known.lines,
          known.measured,
          contentHeight - top,
          contentHeight
        )
        if (cuts.length > 0) {
          spills.push({
            elementId: el.id,
            top,
            height: known.measured,
            cuts,
            startStep: 0
          })
          // Its own page shows only up to the first line boundary.
          nextClips[el.id] = cuts[0]
        }
      }
    })
    setClips((prev) => (sameOffsets(prev, nextClips) ? prev : nextClips))

    // Anything pushed past a page break by the content above it moves to the
    // page that break leads to, instead of being translated off the bottom of
    // this one and clipped away.
    //
    // The breaks are the cut positions of whatever is spilling, in this page's
    // coordinates. With more than one spilling element their cuts interleave
    // and this is an approximation; with one — a loop, the case that matters —
    // it is exact.
    const spilling = new Set(spills.map((spill) => spill.elementId))

    // How far the page's content actually reaches, so the breaks can cover it.
    const extent = elements.reduce((deepest, el) => {
      const known = geometryOf(el)
      return known ? Math.max(deepest, topOf(el) + known.measured) : deepest
    }, 0)

    const breaks = pageBreaksFor(
      [
        ...spills.flatMap((spill) => spill.cuts.map((cut) => spill.top + cut)),
        ...atomicBreaks
      ],
      extent,
      contentHeight
    )

    // PASS 2 — everything the breaks pushed onto a later page.
    const relocations: PreviewRelocation[] = []
    if (breaks.length > 0) {
      elements.forEach((el) => {
        const known = geometryOf(el)
        if (!known || spilling.has(el.id)) return
        const moved = relocationFor(topOf(el), breaks)
        if (!moved) return

        // It may not fit on the page it moved to either — measure the room it
        // has THERE, never on the page it came from.
        let clipHeight: number | undefined
        if (moved.y + known.measured > contentHeight + GROWTH_EPSILON) {
          const cuts = computePageCuts(
            known.lines,
            known.measured,
            contentHeight - moved.y,
            contentHeight
          )
          if (cuts.length > 0) {
            spills.push({
              elementId: el.id,
              top: moved.y,
              height: known.measured,
              cuts,
              startStep: moved.step
            })
            clipHeight = cuts[0]
          }
        }

        relocations.push({ elementId: el.id, ...moved, clipHeight })
      })
    }

    report({ spills, relocations })
  }, [elements, contentHeight])

  useLayoutEffect(() => {
    if (!enabled) {
      setOffsets((prev) => (Object.keys(prev).length ? {} : prev))
      setClips((prev) => (Object.keys(prev).length ? {} : prev))
      return undefined
    }
    measure()

    // Sample data, web fonts and image decoding all land after the first
    // layout pass; observing the wrappers re-measures when they actually do.
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(measure)
    nodes.current.forEach((node) => observer.observe(node))
    return () => observer.disconnect()
  }, [enabled, measure])

  const offsetOf = useCallback((id: string) => offsets[id] || 0, [offsets])
  const clipOf = useCallback((id: string) => clips[id], [clips])

  return { register, offsetOf, clipOf }
}
