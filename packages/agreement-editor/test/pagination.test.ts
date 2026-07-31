/**
 * Reflow contract.
 *
 * `reflowTemplate` is pure and mutates the template in place, so it is
 * testable without a DOM. These cover the "start on a new page" flag
 * (`pageBreakBefore`) and its interaction with the existing cascade.
 */
import { describe, expect, it } from 'vitest'

import { AgreementElement, AgreementTemplate } from '../src/types/template.types'
import { reflowTemplate } from '../src/utils/pagination'
import { createEmptyPage, createEmptyTemplate, getContentSize } from '../src/utils/templateUtils'

/** A minimal text element — only the fields reflow actually reads. */
const el = (
  id: string,
  y: number,
  height = 50,
  extra: Partial<AgreementElement> = {}
): AgreementElement =>
  ({
    id,
    type: 'text',
    position: { x: 0, y },
    size: { width: 400, height },
    style: {},
    visibility: {},
    content: { runs: [{ text: id }] },
    ...extra
  }) as AgreementElement

const templateWith = (pages: AgreementElement[][]): AgreementTemplate => {
  const template = createEmptyTemplate()
  template.pages = pages.map((elements) => ({
    ...createEmptyPage(),
    elements
  }))
  return template
}

/** Element ids per page, top to bottom — the shape assertions care about. */
const layout = (template: AgreementTemplate): string[][] =>
  template.pages.map((page) =>
    [...page.elements]
      .sort((a, b) => a.position.y - b.position.y)
      .map((e) => e.id)
  )

const find = (template: AgreementTemplate, id: string): AgreementElement => {
  for (const page of template.pages) {
    const found = page.elements.find((e) => e.id === id)
    if (found) return found
  }
  throw new Error(`no element ${id}`)
}

const contentHeight = getContentSize(createEmptyTemplate().pageSetup).height

describe('reflowTemplate — pageBreakBefore', () => {
  it('moves a flagged element to the next page when content sits above it', () => {
    const template = templateWith([
      [el('intro', 0), el('terms', 200, 50, { pageBreakBefore: true })]
    ])

    reflowTemplate(template)

    expect(layout(template)).toEqual([['intro'], ['terms']])
    expect(find(template, 'terms').position.y).toBe(0)
  })

  it('snaps to the top of the current page when nothing is above it', () => {
    // Pushing it forward would strand a blank page, and blank pages are never
    // auto-deleted.
    const template = templateWith([[el('terms', 300, 50, { pageBreakBefore: true })]])

    reflowTemplate(template)

    expect(template.pages).toHaveLength(1)
    expect(find(template, 'terms').position.y).toBe(0)
  })

  it('carries the elements below it along, preserving relative spacing', () => {
    // Leaving them behind would put content that reads AFTER the flagged
    // element on an EARLIER page.
    const template = templateWith([
      [
        el('intro', 0),
        el('terms', 200, 50, { pageBreakBefore: true }),
        el('signature', 320)
      ]
    ])

    reflowTemplate(template)

    expect(layout(template)).toEqual([['intro'], ['terms', 'signature']])
    expect(find(template, 'terms').position.y).toBe(0)
    // 320 - 200: the gap between them is unchanged.
    expect(find(template, 'signature').position.y).toBe(120)
  })

  it('handles two flagged elements on one page, giving each its own page', () => {
    const template = templateWith([
      [
        el('intro', 0),
        el('terms', 200, 50, { pageBreakBefore: true }),
        el('annex', 400, 50, { pageBreakBefore: true })
      ]
    ])

    reflowTemplate(template)

    expect(layout(template)).toEqual([['intro'], ['terms'], ['annex']])
    expect(find(template, 'annex').position.y).toBe(0)
  })

  it('leaves an already-satisfied element untouched and creates no page', () => {
    const template = templateWith([[el('intro', 0)], [el('terms', 0, 50, { pageBreakBefore: true })]])

    reflowTemplate(template)

    expect(layout(template)).toEqual([['intro'], ['terms']])
    expect(template.pages).toHaveLength(2)
  })

  it('appends a page when the flagged element is on the last one', () => {
    const template = templateWith([
      [el('intro', 0)],
      [el('body', 0), el('annex', 200, 50, { pageBreakBefore: true })]
    ])

    reflowTemplate(template)

    expect(template.pages).toHaveLength(3)
    expect(layout(template)).toEqual([['intro'], ['body'], ['annex']])
  })

  it('still cascades a flagged element that overflows its new page', () => {
    // Pass 1.5 runs before the overflow push precisely so this settles.
    const tall = contentHeight - 20
    const template = templateWith([
      [el('intro', 0), el('terms', 200, tall, { pageBreakBefore: true }), el('tail', 200 + tall)]
    ])

    reflowTemplate(template)

    expect(find(template, 'terms').position.y).toBe(0)
    // 'tail' started exactly at the breaker's bottom, so it overflows page 2
    // and cascades to page 3 rather than being clipped.
    expect(layout(template)).toEqual([['intro'], ['terms'], ['tail']])
  })

  it('is a no-op for templates that use no page breaks', () => {
    const template = templateWith([[el('a', 0), el('b', 100)]])

    reflowTemplate(template)

    expect(layout(template)).toEqual([['a', 'b']])
    expect(template.pages).toHaveLength(1)
  })

  it('terminates and stays stable when run repeatedly', () => {
    const template = templateWith([
      [el('intro', 0), el('terms', 200, 50, { pageBreakBefore: true })]
    ])

    reflowTemplate(template)
    const once = JSON.stringify(layout(template))
    reflowTemplate(template)
    reflowTemplate(template)

    expect(JSON.stringify(layout(template))).toBe(once)
  })
})
