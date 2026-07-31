/**
 * Auto page-break engine.
 *
 * After any geometry change the store runs this reflow pass:
 *  - elements whose bottom overflows the printable area cascade DOWN to the
 *    next page (auto-created when needed), keeping their x and the overflow
 *    offset so multi-page pushes settle naturally over successive iterations;
 *  - elements dragged above the top of a page (negative y) flow UP to the
 *    previous page, which is how users move content back to an earlier page.
 *
 * Pages are never auto-deleted: an intentionally blank page (inserted via the
 * "Page Break" palette item) must survive reflow. Users delete pages explicitly.
 */
import { createEmptyPage, getContentSize } from './templateUtils'
import { AgreementElement, AgreementTemplate } from '../types/template.types'

/** Already split across a page boundary, so the flow engine owns its geometry. */
const isPartOfTextFlow = (el: AgreementElement): boolean =>
  !!el.continuesTo || !!el.continuedFrom

/** Dragging less than this far above the page top snaps back instead of jumping a page. */
const MOVE_UP_THRESHOLD = 12

/** Sub-pixel drift must not count as "not at the top of the page". */
const TOP_EPSILON = 0.5

/**
 * Pass 0 — honour `pageBreakBefore` ("start on a new page").
 *
 * An element is satisfied once it sits at the top of its page. Getting there
 * takes one of two moves, and choosing between them is the whole trick:
 *
 *  - something is above it → it moves to the next page, and everything at or
 *    below it moves too, keeping relative spacing. Leaving the followers
 *    behind would put content that reads *after* the element on an *earlier*
 *    page.
 *  - nothing is above it → it just snaps to y=0 on the page it is on. Pushing
 *    it forward instead would strand a blank page above it, and blank pages
 *    are never auto-deleted.
 *
 * Terminates because every move lands the element at y=0, which is satisfied.
 */
const applyPageBreaks = (template: AgreementTemplate): void => {
  let i = 0
  while (i < template.pages.length) {
    const page = template.pages[i]
    // Topmost unsatisfied breaker first: moving it may carry the others along,
    // and re-examining the page on the next pass settles what is left.
    const breaker = page.elements
      .filter((el) => el.pageBreakBefore && el.position.y > TOP_EPSILON)
      .sort((a, b) => a.position.y - b.position.y)[0]

    if (!breaker) {
      i += 1
      continue
    }

    const top = breaker.position.y
    const above = page.elements.some(
      (el) => el !== breaker && el.position.y < top - TOP_EPSILON
    )

    if (!above) {
      // Nothing above it — close the gap instead of burning a page. No i += 1:
      // the page may hold a second breaker, which is now below this one and
      // therefore does need a real page break.
      breaker.position.y = 0
      continue
    }

    const moving = page.elements.filter((el) => el.position.y >= top)
    page.elements = page.elements.filter((el) => moving.indexOf(el) === -1)

    if (i === template.pages.length - 1) template.pages.push(createEmptyPage())
    const next = template.pages[i + 1]
    // Shift the whole group so the breaker lands at 0 and the rest keep their
    // spacing relative to it. Existing content on the next page is left where
    // it is; pass 2 sorts out anything that now overflows.
    moving.forEach((el) => {
      el.position.y -= top
      next.elements.push(el)
    })
    // Re-examine THIS page: a second breaker may have been left behind.
  }
}

export const reflowTemplate = (template: AgreementTemplate): void => {
  const { height: contentH } = getContentSize(template.pageSetup)

  // Pass 1 — pull elements dragged above the page top up to the previous page.
  template.pages.forEach((page, i) => {
    const above = page.elements.filter((el) => el.position.y < 0)
    if (above.length === 0) return
    page.elements = page.elements.filter((el) => el.position.y >= 0)
    above.forEach((el) => {
      if (i === 0 || el.position.y > -MOVE_UP_THRESHOLD) {
        el.position.y = 0
        page.elements.push(el)
      } else {
        el.position.y = Math.max(0, contentH + el.position.y - el.size.height)
        template.pages[i - 1].elements.push(el)
      }
    })
  })

  // Pass 1.5 — "start on a new page". Runs BEFORE the overflow push so that
  // content it moves forward is then cascaded normally if it no longer fits,
  // and AFTER the move-up pass so a negative y is already resolved.
  applyPageBreaks(template)

  // Pass 2 — push overflowing elements down, page by page (cascades).
  let i = 0
  while (i < template.pages.length) {
    const page = template.pages[i]
    const overflowing = page.elements.filter(
      (el) =>
        el.position.y + el.size.height > contentH &&
        // y > 0 guard: an element taller than the page itself must not loop forever.
        el.position.y > 0 &&
        // Flowable text is SPLIT at the boundary by useTextFlow rather than
        // moved whole — moving it would leave the bottom of this page blank.
        // Only text already part of a flow is exempt, so a paragraph the flow
        // engine has not reached yet (or cannot measure, e.g. no DOM) still
        // cascades and is never silently clipped on export.
        !isPartOfTextFlow(el)
    )
    if (overflowing.length > 0) {
      page.elements = page.elements.filter(
        (el) => overflowing.indexOf(el) === -1
      )
      if (i === template.pages.length - 1)
        template.pages.push(createEmptyPage())
      const next = template.pages[i + 1]
      overflowing.forEach((el) => {
        el.position.y = Math.max(0, el.position.y - contentH)
        next.elements.push(el)
      })
    }
    i += 1
  }
}
