/**
 * Preview continuation of content that cannot be split in the template.
 *
 * A repeat element expands from SAMPLE data in Preview but exports as one
 * `{{EL_x}}` token the backend expands from REAL data, so its overflow is
 * drawn across pages rather than written into the template.
 *
 * The property that matters here: a page may only ever cut at a LINE BOTTOM.
 * Cutting at the raw page edge slices whichever line straddles it, leaving its
 * top half on one page and its bottom half on the next.
 */
import { describe, expect, it } from 'vitest'

import {
  computePageCuts,
  extraPagesFor,
  pageBreaksFor,
  previewPageStarts,
  relocationFor,
  spillContinuations
} from '../src/hooks/usePreviewFlow'

/** 20px lines, as a browser would report them: 20, 40, 60 … */
const lines = (count: number, height = 20): number[] =>
  Array.from({ length: count }, (_v, i) => (i + 1) * height)

describe('computePageCuts', () => {
  it('returns no cuts when the content fits', () => {
    expect(computePageCuts(lines(5), 100, 200, 200)).toEqual([])
  })

  it('cuts on a line bottom, never at the page edge', () => {
    // 10 lines of 20px = 200px of content, 150px of room. The page edge falls
    // mid-way through the 8th line (140–160), so the cut must be 140.
    expect(computePageCuts(lines(10), 200, 150, 200)).toEqual([140])
  })

  it('never cuts inside a line for any available height', () => {
    const bottoms = lines(20)
    for (let available = 30; available <= 390; available += 7) {
      const cuts = computePageCuts(bottoms, 400, available, 400)
      cuts.forEach((cut) => expect(bottoms).toContain(cut))
    }
  })

  it('cuts exactly at the boundary when a line ends there', () => {
    // 140 is a line bottom, so no pulling back is needed.
    expect(computePageCuts(lines(10), 200, 140, 200)).toEqual([140])
  })

  it('continues across several pages, each on a line bottom', () => {
    // 600px of lines, 200px first page, 200px per page after.
    const cuts = computePageCuts(lines(30), 600, 200, 200)
    expect(cuts).toEqual([200, 400])
    cuts.forEach((cut) => expect(cut % 20).toBe(0))
  })

  it('accounts for the element starting partway down its page', () => {
    // Only 90px of room left, so the 4th line (bottom 80) is the last that
    // fits. The remaining 120px then fits on the next page, so that is the
    // only cut — a further one would fall past the end of the content.
    expect(computePageCuts(lines(10), 200, 90, 200)).toEqual([80])
  })

  it('hard-cuts when a single line is taller than the page', () => {
    // Nothing else is possible, and making no progress would loop forever.
    expect(computePageCuts([500], 500, 200, 200)).toEqual([200, 400])
  })

  it('terminates on pathological input instead of hanging', () => {
    expect(computePageCuts([], 10000, 100, 100).length).toBeLessThanOrEqual(500)
  })

  it('guards a zero or negative page height', () => {
    expect(computePageCuts(lines(5), 100, 50, 0)).toEqual([])
    expect(computePageCuts(lines(5), 100, 50, -10)).toEqual([])
  })

  it('returns no usable cut when there is no room left at all', () => {
    // An element pushed beyond the page bottom has NEGATIVE space available.
    // Cuts derived from that are meaningless, and they used to be fed back in
    // as page breaks, corrupting where every other element landed — which is
    // why the damage only appeared once a preview reached three pages. The
    // caller must measure such an element on the page it moved to instead.
    const cuts = computePageCuts(lines(10), 200, -50, 200)
    cuts.forEach((cut) => expect(cut).toBeGreaterThan(0))
  })
})

describe('spillContinuations — content that begins on a later page', () => {
  it('anchors slices to where the content actually started', () => {
    // startStep is carried by the caller, not by the slice offsets: an element
    // pushed one page forward before running out of room continues from THERE.
    const spill = {
      elementId: 'a',
      top: 0,
      height: 400,
      cuts: [200],
      startStep: 2
    }
    expect(spillContinuations(spill)).toEqual([
      { step: 1, top: -200, clipHeight: 200 }
    ])
    expect(spill.startStep).toBe(2)
  })
})

describe('spillContinuations', () => {
  const spill = (cuts: number[], height: number) => ({
    elementId: 'a',
    top: 0,
    height,
    cuts,
    startStep: 0
  })

  it('is empty when nothing was cut', () => {
    expect(spillContinuations(spill([], 100))).toEqual([])
  })

  it('shifts the element up by the cut so the right lines show', () => {
    expect(spillContinuations(spill([140], 200))).toEqual([
      { step: 1, top: -140, clipHeight: 60 }
    ])
  })

  it('bounds each slice to the lines belonging to its page', () => {
    // Without clipHeight, page 2's slice would render lines that belong to
    // page 3 straight over the boundary again.
    expect(spillContinuations(spill([200, 400], 600))).toEqual([
      { step: 1, top: -200, clipHeight: 200 },
      { step: 2, top: -400, clipHeight: 200 }
    ])
  })

  it('covers the content exactly once, with no gap and no repeat', () => {
    const cuts = [140, 300, 460]
    const height = 520
    const slices = spillContinuations(spill(cuts, height))

    // Page 1 shows [0, cuts[0]); each slice continues where the last stopped.
    let covered = cuts[0]
    slices.forEach(({ top, clipHeight }) => {
      expect(-top).toBe(covered)
      covered += clipHeight
    })
    expect(covered).toBe(height)
  })
})

describe('relocationFor', () => {
  // A loop that breaks at 800 and 1750 in its page's coordinate space.
  const breaks = [800, 1750]

  it('leaves an element above the first break where it is', () => {
    expect(relocationFor(500, breaks)).toBeNull()
  })

  it('moves an element pushed past the first break onto the next page', () => {
    // A paragraph translated to 900 by the loop's growth sits 100px after the
    // break, so it belongs 100px down the following page.
    expect(relocationFor(900, breaks)).toEqual({ step: 1, y: 100 })
  })

  it('moves it two pages on when it clears both breaks', () => {
    expect(relocationFor(1800, breaks)).toEqual({ step: 2, y: 50 })
  })

  it('lands at the top of the next page when it sits exactly on a break', () => {
    // This is the case that matters: a paragraph authored directly under a
    // loop should start where the loop's last item finished, not overlap it.
    expect(relocationFor(800, breaks)).toEqual({ step: 1, y: 0 })
  })

  it('does nothing when nothing is spilling', () => {
    expect(relocationFor(900, [])).toBeNull()
  })

  it('keeps relative order of two elements pushed onto the same page', () => {
    const first = relocationFor(900, breaks)
    const second = relocationFor(1000, breaks)
    expect(first?.step).toBe(second?.step)
    expect(first!.y).toBeLessThan(second!.y)
  })

  it('treats a sub-pixel gap before a break as sitting on it', () => {
    // Rounded line bottoms land fractionally short of the break; without the
    // tolerance the element would stay behind on the previous page.
    // Clamped to 0: a fraction of a pixel before the break must not place the
    // element above the printable top of the page it moves to.
    expect(relocationFor(799.7, breaks)).toEqual({ step: 1, y: 0 })
  })
})

describe('pageBreaksFor', () => {
  const PAGE = 1000

  it('has no breaks when the content fits the page', () => {
    expect(pageBreaksFor([], 800, PAGE)).toEqual([])
  })

  it('has no breaks when the content ends exactly at the bottom', () => {
    expect(pageBreaksFor([], PAGE, PAGE)).toEqual([])
  })

  it('breaks at the page bottom when nothing was sliced — the reported bug', () => {
    // A loop can expand a long way and still FINISH inside the printable area,
    // so it produces no cuts. Everything it pushed past the bottom still has
    // to move; with no break at all it was clipped out of existence instead.
    expect(pageBreaksFor([], 1400, PAGE)).toEqual([1000])
  })

  it('keeps adding pages until the content is covered', () => {
    expect(pageBreaksFor([], 3400, PAGE)).toEqual([1000, 2000, 3000])
  })

  it('prefers a line-snapped cut over the raw page bottom', () => {
    // 980 is where a line actually ended; the page must break there, not at
    // 1000, or the last line is sliced in half.
    expect(pageBreaksFor([980], 1500, PAGE)).toEqual([980])
  })

  it('continues from the last real cut, one page at a time', () => {
    // Breaks at 980 and 1980 give pages [0,980), [980,1980), [1980,2980).
    // Content ending at 2600 is inside that third page, so a break at 2980
    // would create a page with nothing on it.
    expect(pageBreaksFor([980], 2600, PAGE)).toEqual([980, 1980])
  })

  it('sorts and de-duplicates the cuts it is given', () => {
    expect(pageBreaksFor([1980, 980, 980], 2000, PAGE)).toEqual([980, 1980])
  })

  it('ignores non-positive cuts', () => {
    expect(pageBreaksFor([-50, 0], 1400, PAGE)).toEqual([1000])
  })

  it('guards a zero or negative page height', () => {
    expect(pageBreaksFor([], 5000, 0)).toEqual([])
    expect(pageBreaksFor([], 5000, -10)).toEqual([])
  })

  it('terminates on an absurd extent', () => {
    expect(pageBreaksFor([], 10_000_000, PAGE).length).toBeLessThanOrEqual(500)
  })

  it('moves an element past the bottom onto the next page', () => {
    // End to end: the loop fits, the paragraph under it does not.
    const breaks = pageBreaksFor([], 1120, PAGE)
    expect(relocationFor(1020, breaks)).toEqual({ step: 1, y: 20 })
  })
})

describe('preview page sequencing', () => {
  const spill = (cuts: number[], startStep = 0) => ({
    elementId: 'loop',
    top: 0,
    height: 1000,
    cuts,
    startStep
  })

  it('needs no extra pages when nothing overflows', () => {
    expect(extraPagesFor({ spills: [], relocations: [] })).toBe(0)
  })

  it('counts a slice that continues onto the next page', () => {
    expect(extraPagesFor({ spills: [spill([500])], relocations: [] })).toBe(1)
  })

  it('counts every page a long spill reaches', () => {
    expect(
      extraPagesFor({ spills: [spill([500, 900, 1300])], relocations: [] })
    ).toBe(3)
  })

  it('counts pages beyond a spill that itself began later', () => {
    expect(extraPagesFor({ spills: [spill([500], 2)], relocations: [] })).toBe(3)
  })

  it('counts a relocated element', () => {
    expect(
      extraPagesFor({
        spills: [],
        relocations: [{ elementId: 'x', step: 2, y: 0 }]
      })
    ).toBe(2)
  })

  it('takes the furthest reach when both are present', () => {
    expect(
      extraPagesFor({
        spills: [spill([500])],
        relocations: [{ elementId: 'x', step: 3, y: 0 }]
      })
    ).toBe(3)
  })
})

describe('previewPageStarts', () => {
  it('is one preview page per template page when nothing expands', () => {
    expect(previewPageStarts([0, 0, 0])).toEqual([0, 1, 2])
  })

  it('starts a template page after everything the pages before it consumed', () => {
    // THE REPORTED BUG: page 1's loops expand across 4 preview pages, so
    // page 2 — which holds the element set to start on a new page — must begin
    // at preview page 4, not preview page 1 on top of the continuations.
    expect(previewPageStarts([3, 0])).toEqual([0, 4])
  })

  it('accumulates across several expanding pages', () => {
    expect(previewPageStarts([2, 1, 0, 3])).toEqual([0, 3, 5, 6])
  })

  it('handles a single page', () => {
    expect(previewPageStarts([0])).toEqual([0])
  })

  it('handles no pages', () => {
    expect(previewPageStarts([])).toEqual([])
  })

  it('never places two template pages on the same preview page', () => {
    const starts = previewPageStarts([4, 0, 2, 0, 1])
    expect(new Set(starts).size).toBe(starts.length)
    starts.slice(1).forEach((start, i) => expect(start).toBeGreaterThan(starts[i]))
  })

  it('treats a negative reach as no expansion', () => {
    expect(previewPageStarts([-1, 0])).toEqual([0, 1])
  })
})
