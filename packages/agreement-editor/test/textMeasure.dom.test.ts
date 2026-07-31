// @vitest-environment jsdom
/**
 * DOM helpers behind page flow.
 *
 * SCOPE, deliberately: jsdom has no layout engine — every rect is 0×0 — so
 * the split POINT cannot be verified here, only in a real browser. What is
 * verified is everything around it that is pure DOM manipulation and does not
 * need layout: caret arithmetic, and the measuring mirror's contract.
 */
import { afterEach, describe, expect, it } from 'vitest'

import { caretAtEndOf, findRunsSplitOffset, placeCaretAt } from '../src/utils/textMeasure'

const mount = (html: string): HTMLElement => {
  const host = document.createElement('div')
  host.innerHTML = html
  document.body.appendChild(host)
  return host
}

const caretOffset = (root: HTMLElement): number => {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return -1
  const range = selection.getRangeAt(0)
  const measure = document.createRange()
  measure.setStart(root, 0)
  measure.setEnd(range.startContainer, range.startOffset)
  return measure.toString().length
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('placeCaretAt', () => {
  it('puts the caret at the requested offset', () => {
    const root = mount('Hello world')
    placeCaretAt(root, 5)
    expect(caretOffset(root)).toBe(5)
  })

  it('counts through several text nodes', () => {
    const root = mount('Hello <b>brave</b> world')
    placeCaretAt(root, 8)
    expect(caretOffset(root)).toBe(8)
  })

  it('clamps past-the-end to the end — how "resume typing" is expressed', () => {
    const root = mount('Hello')
    placeCaretAt(root, Number.MAX_SAFE_INTEGER)
    expect(caretOffset(root)).toBe(5)
  })

  it('survives an empty element', () => {
    const root = mount('')
    expect(() => placeCaretAt(root, 0)).not.toThrow()
  })

  it('places at 0 for the start of the text', () => {
    const root = mount('Hello')
    placeCaretAt(root, 0)
    expect(caretOffset(root)).toBe(0)
  })
})

describe('caretAtEndOf', () => {
  it('is true with the caret after the last character', () => {
    const root = mount('Hello')
    placeCaretAt(root, 5)
    expect(caretAtEndOf(root)).toBe(true)
  })

  it('is false with the caret in the middle', () => {
    const root = mount('Hello world')
    placeCaretAt(root, 4)
    expect(caretAtEndOf(root)).toBe(false)
  })

  it('still counts as the end when only whitespace follows', () => {
    // Typing at the end of a paragraph usually leaves a trailing space or a
    // stray newline behind the caret; the user is still typing at the end.
    const root = mount('Hello   ')
    placeCaretAt(root, 5)
    expect(caretAtEndOf(root)).toBe(true)
  })

  it('is false when the caret is outside the element', () => {
    const root = mount('Hello')
    const other = mount('Other')
    placeCaretAt(other, 2)
    expect(caretAtEndOf(root)).toBe(false)
  })
})

describe('findRunsSplitOffset', () => {
  it('always removes its measuring mirror', () => {
    // A leaked mirror would accumulate one hidden node per keystroke and
    // corrupt the next measurement's parent.
    const parent = mount('<div id="live">text</div>')
    const live = parent.querySelector('#live') as HTMLElement
    const before = parent.childNodes.length

    findRunsSplitOffset(live, 'some text to measure', 100)

    expect(parent.childNodes.length).toBe(before)
    expect(parent.querySelectorAll('div').length).toBe(1)
  })

  it('degrades to "no split" where Range geometry is unavailable', () => {
    // jsdom has no layout engine. Reporting a fit is the safe answer —
    // throwing would take down the render, and the whole-element cascade
    // still stops anything being clipped.
    const parent = mount('<div id="live">text</div>')
    const live = parent.querySelector('#live') as HTMLElement

    expect(findRunsSplitOffset(live, 'a'.repeat(5000), 10)).toBeNull()
  })

  it('removes the mirror even when measurement throws', () => {
    const parent = mount('<div id="live">text</div>')
    const live = parent.querySelector('#live') as HTMLElement
    const before = parent.childNodes.length

    // getBoundingClientRect is what the measurement calls; make it explode.
    const original = Range.prototype.getBoundingClientRect
    Range.prototype.getBoundingClientRect = () => {
      throw new Error('boom')
    }
    try {
      expect(() => findRunsSplitOffset(live, 'text', 100)).toThrow('boom')
    } finally {
      Range.prototype.getBoundingClientRect = original
    }

    expect(parent.childNodes.length).toBe(before)
  })

  it('returns null when the element is detached', () => {
    const orphan = document.createElement('div')
    expect(findRunsSplitOffset(orphan, 'text', 100)).toBeNull()
  })
})
