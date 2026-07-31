/**
 * Runtime layout: where elements sit once a loop has expanded.
 *
 * A repeat paragraph is authored at the height of ONE item but renders as all
 * of them, so everything after it in document order has to move down by the
 * difference. These cover the ordering guarantee — nothing after a loop may
 * ever appear between its items.
 *
 * `measured` is what the browser reported; the numbers here stand in for it so
 * the layout rule itself is testable without a layout engine.
 */
import { describe, expect, it } from 'vitest'

import { computeFlowOffsets, FlowItem } from '../src/hooks/usePreviewFlow'

/** Authored at `height`, rendered at `measured` (defaults to no growth). */
const item = (
  id: string,
  y: number,
  height: number,
  measured = height
): FlowItem => ({ id, y, height, measured })

/** Runtime top of each element, in document order. */
const layout = (items: FlowItem[]): { id: string; top: number }[] => {
  const offsets = computeFlowOffsets(items)
  return [...items]
    .sort((a, b) => a.y - b.y)
    .map((i) => ({ id: i.id, top: i.y + (offsets[i.id] || 0) }))
}

describe('computeFlowOffsets — a loop is one block', () => {
  it('moves the following element past ALL loop items', () => {
    // Loop authored 40px tall (one item) but renders 3 items = 120px.
    // 'after' must clear 120px, not 40px.
    const items = [item('loop', 100, 40, 120), item('after', 140, 30)]

    expect(layout(items)).toEqual([
      { id: 'loop', top: 100 },
      { id: 'after', top: 220 }
    ])
  })

  it('moves an element authored INSIDE the loop’s box — the original bug', () => {
    // The author tucks the next element under the single visible item, so its
    // top lands inside the loop's authored box. The old geometric test ("is it
    // below the authored bottom?") failed here and left it among the items.
    const items = [item('loop', 100, 40, 120), item('after', 120, 30)]

    const tops = layout(items)
    expect(tops[1].id).toBe('after')
    // Strictly after the loop's rendered bottom (100 + 120).
    expect(tops[1].top).toBeGreaterThanOrEqual(220)
  })

  it('keeps every following element after the loop, in order', () => {
    const items = [
      item('a', 0, 30),
      item('loop', 40, 40, 200),
      item('b', 90, 30),
      item('c', 130, 30)
    ]

    expect(layout(items)).toEqual([
      { id: 'a', top: 0 },
      { id: 'loop', top: 40 },
      { id: 'b', top: 250 },
      { id: 'c', top: 290 }
    ])
  })

  it('never reorders elements', () => {
    const items = [
      item('a', 0, 30),
      item('loop', 40, 40, 500),
      item('b', 90, 30),
      item('c', 130, 30)
    ]

    const order = layout(items).map((e) => e.id)
    expect(order).toEqual(['a', 'loop', 'b', 'c'])
    // Tops must be strictly increasing — no element overtakes another.
    const tops = layout(items).map((e) => e.top)
    expect([...tops].sort((x, y) => x - y)).toEqual(tops)
  })

  it('leaves elements ABOVE the loop untouched', () => {
    const items = [item('above', 0, 30), item('loop', 100, 40, 400)]
    expect(layout(items)[0]).toEqual({ id: 'above', top: 0 })
  })
})

describe('computeFlowOffsets — collection sizes', () => {
  it('does not move anything for an empty collection', () => {
    // Zero items: the loop renders no taller than authored, so nothing shifts
    // and the following element keeps its place.
    const items = [item('loop', 100, 40, 40), item('after', 140, 30)]

    expect(layout(items)).toEqual([
      { id: 'loop', top: 100 },
      { id: 'after', top: 140 }
    ])
  })

  it('does not move anything for a single-item collection', () => {
    const items = [item('loop', 100, 40, 40), item('after', 140, 30)]
    expect(layout(items)[1].top).toBe(140)
  })

  it('shifts further as the collection grows, from the same template', () => {
    const three = layout([item('loop', 0, 40, 120), item('after', 40, 30)])
    const twenty = layout([item('loop', 0, 40, 800), item('after', 40, 30)])

    expect(three[1].top).toBe(120)
    expect(twenty[1].top).toBe(800)
  })

  it('handles items of different heights — growth is measured, not assumed', () => {
    // 3 items where one wraps to 3 lines: 20 + 60 + 20 = 100, not 3 × 20.
    const items = [item('loop', 0, 20, 100), item('after', 20, 30)]
    expect(layout(items)[1].top).toBe(100)
  })
})

describe('computeFlowOffsets — several loops', () => {
  it('accumulates growth from every loop before an element', () => {
    const items = [
      item('loopA', 0, 40, 120), // +80
      item('afterA', 40, 30),
      item('loopB', 80, 40, 160), // +120
      item('afterB', 120, 30)
    ]

    // loopB keeps the gap the author drew after afterA (80 - 40 = 40 of
    // authored offset), carried down by loopA's 80px of growth: 160.
    expect(layout(items)).toEqual([
      { id: 'loopA', top: 0 },
      { id: 'afterA', top: 120 },
      { id: 'loopB', top: 160 },
      { id: 'afterB', top: 320 }
    ])
  })

  it('starts a second loop after the first one’s full output', () => {
    const items = [
      item('loopA', 0, 40, 120),
      item('loopB', 40, 40, 160),
      item('after', 80, 30)
    ]

    const tops = layout(items)
    expect(tops[1].top).toBe(120) // loopB starts where loopA ended
    expect(tops[2].top).toBe(280) // after clears both
  })

  it('stacks three loops without any of them overlapping', () => {
    // Three loops authored 40px apart, each expanding to 5 items (200px).
    // Every one must clear the one before it, and the trailing text must clear
    // all three.
    const items = [
      item('intro', 0, 30),
      item('loopA', 40, 40, 200),
      item('loopB', 90, 40, 200),
      item('loopC', 140, 40, 200),
      item('outro', 190, 30)
    ]

    const offsets = computeFlowOffsets(items)
    const boxes = [...items]
      .sort((a, b) => a.y - b.y)
      .map((i) => ({
        id: i.id,
        top: i.y + (offsets[i.id] || 0),
        bottom: i.y + (offsets[i.id] || 0) + i.measured
      }))

    boxes.slice(1).forEach((box, index) => {
      expect(box.top).toBeGreaterThanOrEqual(boxes[index].bottom)
    })
    expect(boxes.map((b) => b.id)).toEqual([
      'intro',
      'loopA',
      'loopB',
      'loopC',
      'outro'
    ])
  })

  it('never overlaps however many loops are stacked', () => {
    // Ten loops of differing sizes, authored densely enough that their boxes
    // already overlap before expansion.
    const items = Array.from({ length: 10 }, (_v, i) =>
      item(`loop${i}`, i * 20, 40, 100 + i * 30)
    )
    const offsets = computeFlowOffsets(items)

    const boxes = items.map((i) => ({
      top: i.y + (offsets[i.id] || 0),
      bottom: i.y + (offsets[i.id] || 0) + i.measured
    }))
    boxes.slice(1).forEach((box, index) => {
      expect(box.top).toBeGreaterThanOrEqual(boxes[index].bottom)
    })
  })

  it('keeps one loop’s expansion from disturbing an earlier one', () => {
    const items = [item('loopA', 0, 40, 120), item('loopB', 200, 40, 400)]
    expect(layout(items)[0].top).toBe(0)
  })
})

describe('computeFlowOffsets — element kinds and layout shapes', () => {
  it('moves any element type after a loop, not just text', () => {
    // Images, tables, headings and variables are all just boxes here — the
    // rule is about document order, never about the kind of element.
    const items = [
      item('loop', 0, 40, 200),
      item('image', 40, 80),
      item('table', 130, 100),
      item('heading', 240, 30)
    ]

    const tops = layout(items)
    expect(tops.map((e) => e.id)).toEqual(['loop', 'image', 'table', 'heading'])
    tops.slice(1).forEach((e) => expect(e.top).toBeGreaterThanOrEqual(200))
  })

  it('treats elements sharing a top edge as one row', () => {
    // A two-column layout must not push itself apart.
    const items = [item('left', 100, 40), item('right', 100, 40)]
    expect(layout(items)).toEqual([
      { id: 'left', top: 100 },
      { id: 'right', top: 100 }
    ])
  })

  it('carries a row’s tallest growth to what follows it', () => {
    const items = [
      item('left', 0, 40, 100), // +60
      item('right', 0, 40, 140), // +100 — the taller of the row
      item('after', 40, 30)
    ]
    expect(layout(items)[2].top).toBe(140)
  })

  it('is deterministic for elements at identical positions', () => {
    const items = [item('b', 0, 40, 100), item('a', 0, 40, 100)]
    expect(computeFlowOffsets(items)).toEqual(computeFlowOffsets([...items].reverse()))
  })

  it('handles an empty page', () => {
    expect(computeFlowOffsets([])).toEqual({})
  })

  it('ignores sub-pixel growth as measurement noise', () => {
    const items = [item('loop', 0, 40, 40.4), item('after', 40, 30)]
    expect(computeFlowOffsets(items)).toEqual({})
  })
})
