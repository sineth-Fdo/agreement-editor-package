/**
 * Paste normalisation.
 *
 * Only the pure half is covered here: the rest of plainTextPaste.ts needs a
 * DOM (DataTransfer, Selection, execCommand) and the suite runs in node with
 * no jsdom installed. Escapes are spelled out rather than pasted as literal
 * characters — the whole point is that these are invisible on screen.
 */
import { describe, expect, it } from 'vitest'

import {
  normalizePastedText,
  pastedTextToHtml
} from '../src/utils/plainTextPaste'

describe('normalizePastedText', () => {
  it('normalises CRLF and CR line endings', () => {
    expect(normalizePastedText('a\r\nb\rc\nd')).toBe('a\nb\nc\nd')
  })

  it('converts Unicode line and paragraph separators to newlines', () => {
    // What a paste out of some word processors and PDFs actually contains.
    expect(normalizePastedText('a\u2028b\u2029c')).toBe('a\nb\nc')
  })

  it('replaces non-breaking spaces with ordinary spaces', () => {
    // Renders identically but wraps differently and compares unequal, so a
    // token typed next to one silently stops matching.
    const pasted = normalizePastedText('Client\u00A0Name')
    expect(pasted).toBe('Client Name')
    expect(pasted).not.toContain('\u00A0')
  })

  it('strips zero-width characters and a BOM', () => {
    const pasted = '\uFEFFa\u200Bb\u200Cc\u200Dd\u2060e'
    expect(normalizePastedText(pasted)).toBe('abcde')
  })

  it('leaves ordinary text, punctuation and emoji untouched', () => {
    const text = 'Section 1.2 - "Term" & payment <= 30 days \u{1F642}'
    expect(normalizePastedText(text)).toBe(text)
  })

  it('preserves variable tokens exactly', () => {
    expect(normalizePastedText('Hi {{client.name}}, see {{R_HIGH_VALUE}}')).toBe(
      'Hi {{client.name}}, see {{R_HIGH_VALUE}}'
    )
  })

  it('preserves interior whitespace and blank lines', () => {
    // Indentation and paragraph spacing are content, not formatting.
    expect(normalizePastedText('  a\n\n\tb  ')).toBe('  a\n\n\tb  ')
  })

  it('handles an empty clipboard', () => {
    expect(normalizePastedText('')).toBe('')
  })
})

describe('pastedTextToHtml', () => {
  it('rebuilds a variable as an atomic chip carrying its path', () => {
    const html = pastedTextToHtml('Hi {{client.name}}, welcome')

    expect(html).toContain('data-token="client.name"')
    expect(html).toContain('contenteditable="false"')
    expect(html).toContain('Hi ')
    expect(html).toContain(', welcome')
  })

  it('rebuilds every variable in the pasted text', () => {
    const html = pastedTextToHtml('{{a.one}} and {{b.two}}')

    expect(html.match(/data-token="/g)).toHaveLength(2)
    expect(html).toContain('data-token="a.one"')
    expect(html).toContain('data-token="b.two"')
  })

  it('emits no inline styles — pasted text inherits the caret formatting', () => {
    // The whole point: nothing from the source may reach the template as marks.
    expect(pastedTextToHtml('Plain {{x.y}} text')).not.toContain('style=')
  })

  it('escapes HTML in pasted text instead of letting it become markup', () => {
    const html = pastedTextToHtml('<b onclick="x()">not bold</b>')

    // The handler exists because pasted markup must never become live markup.
    // "onclick" may appear, but only inside escaped text — never as an
    // attribute, which is what the escaped angle brackets and quotes ensure.
    expect(html).toBe('&lt;b onclick=&quot;x()&quot;&gt;not bold&lt;/b&gt;')
    expect(html).not.toContain('<b')
  })

  it('leaves text with no variables as escaped text', () => {
    expect(pastedTextToHtml('just words')).toBe('just words')
  })
})
