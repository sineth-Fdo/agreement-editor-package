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
import { AgreementTemplate } from '../types/template.types'

/** Dragging less than this far above the page top snaps back instead of jumping a page. */
const MOVE_UP_THRESHOLD = 12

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

  // Pass 2 — push overflowing elements down, page by page (cascades).
  let i = 0
  while (i < template.pages.length) {
    const page = template.pages[i]
    const overflowing = page.elements.filter(
      // y > 0 guard: an element taller than the page itself must not loop forever.
      (el) => el.position.y + el.size.height > contentH && el.position.y > 0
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
