/**
 * Run arithmetic for page-boundary text flow.
 *
 * The DOM decides WHERE to cut; this is everything that happens to the data
 * once it has. The reversibility property is the important one — it is what
 * lets the halves merge back when the author shortens the text.
 */
import { describe, expect, it } from 'vitest'

import { AgreementElement, TextRun } from '../src/types/template.types'
import {
  clampToTokenBoundary,
  isFlowableText,
  joinRuns,
  runsPlainText,
  runsTextLength,
  splitRunsAt,
  trimFlowStart
} from '../src/utils/textFlow'

const text = (runs: TextRun[]): string => runs.map((r) => r.text).join('')

const el = (
  type: string,
  extra: Partial<AgreementElement> = {}
): AgreementElement =>
  ({
    id: 'x',
    type,
    position: { x: 0, y: 0 },
    size: { width: 100, height: 100 },
    style: {},
    visibility: {},
    content: { runs: [{ text: 'hi' }] },
    ...extra
  }) as AgreementElement

describe('splitRunsAt', () => {
  it('cuts inside a run, keeping that run’s marks on both halves', () => {
    const runs: TextRun[] = [{ text: 'Hello world', marks: { bold: true } }]
    const [head, tail] = splitRunsAt(runs, 5)

    expect(text(head)).toBe('Hello')
    expect(text(tail)).toBe(' world')
    expect(head[0].marks).toEqual({ bold: true })
    expect(tail[0].marks).toEqual({ bold: true })
  })

  it('cuts exactly on a run boundary without splitting either run', () => {
    const runs: TextRun[] = [
      { text: 'Bold', marks: { bold: true } },
      { text: 'plain' }
    ]
    const [head, tail] = splitRunsAt(runs, 4)

    expect(head).toHaveLength(1)
    expect(text(head)).toBe('Bold')
    expect(text(tail)).toBe('plain')
    expect(tail[0].marks).toBeUndefined()
  })

  it('divides a multi-run paragraph, preserving every mark', () => {
    const runs: TextRun[] = [
      { text: 'The ' },
      { text: 'Client', marks: { bold: true } },
      { text: ' shall pay ' },
      { text: 'monthly', marks: { italic: true } }
    ]
    const [head, tail] = splitRunsAt(runs, 12)

    expect(text(head)).toBe('The Client s')
    expect(text(tail)).toBe('hall pay monthly')
    expect(head[1].marks).toEqual({ bold: true })
    expect(tail[tail.length - 1].marks).toEqual({ italic: true })
  })

  it('puts everything in the tail at offset 0', () => {
    const [head, tail] = splitRunsAt([{ text: 'abc' }], 0)
    expect(text(head)).toBe('')
    expect(text(tail)).toBe('abc')
  })

  it('puts everything in the head at or past the end', () => {
    const [head, tail] = splitRunsAt([{ text: 'abc' }], 3)
    expect(text(head)).toBe('abc')
    expect(text(tail)).toBe('')

    const [head2, tail2] = splitRunsAt([{ text: 'abc' }], 99)
    expect(text(head2)).toBe('abc')
    expect(text(tail2)).toBe('')
  })

  it('keeps variable tokens intact when the cut misses them', () => {
    const runs: TextRun[] = [{ text: 'Pay {{client.total}} now' }]
    const [head, tail] = splitRunsAt(runs, 4)

    expect(text(head)).toBe('Pay ')
    expect(text(tail)).toBe('{{client.total}} now')
  })
})

describe('joinRuns', () => {
  it('is the exact inverse of splitRunsAt at every offset', () => {
    // The property the rejoin depends on: nothing is lost or reordered, so
    // merging the halves reproduces the paragraph character for character.
    const runs: TextRun[] = [
      { text: 'The ' },
      { text: 'Client', marks: { bold: true } },
      { text: ' shall pay {{amount}} monthly.' }
    ]
    const original = text(runs)

    for (let offset = 0; offset <= original.length; offset += 1) {
      const [head, tail] = splitRunsAt(runs, offset)
      expect(text(joinRuns(head, tail))).toBe(original)
    }
  })

  it('merges neighbouring runs that share formatting', () => {
    const joined = joinRuns([{ text: 'Hel' }], [{ text: 'lo' }])
    expect(joined).toHaveLength(1)
    expect(joined[0].text).toBe('Hello')
  })

  it('keeps differently formatted neighbours separate', () => {
    const joined = joinRuns([{ text: 'a' }], [{ text: 'b', marks: { bold: true } }])
    expect(joined).toHaveLength(2)
  })

  it('drops the empty run a fully one-sided split produces', () => {
    const [head, tail] = splitRunsAt([{ text: 'abc' }], 3)
    expect(text(joinRuns(head, tail))).toBe('abc')
    expect(joinRuns(head, tail)).toHaveLength(1)
  })
})

describe('trimFlowStart', () => {
  it('drops the space a line break left at the head of the next page', () => {
    expect(text(trimFlowStart([{ text: ' continued here' }]))).toBe(
      'continued here'
    )
  })

  it('leaves a newline alone — that is an authored paragraph break', () => {
    expect(text(trimFlowStart([{ text: '\nNew clause' }]))).toBe('\nNew clause')
  })

  it('preserves the first run’s marks', () => {
    const trimmed = trimFlowStart([{ text: '  bold', marks: { bold: true } }])
    expect(trimmed[0].marks).toEqual({ bold: true })
  })
})

describe('clampToTokenBoundary', () => {
  // "Pay {{client.name}} now" — the token spans offsets 4..21.
  const runs: TextRun[] = [{ text: 'Pay {{client.name}} now' }]

  it('pulls an offset inside a token back to the token start', () => {
    // A cut here would produce "{{client." / "name}}" — two broken fragments
    // that resolve to nothing.
    expect(clampToTokenBoundary(runs, 12)).toBe(4)
  })

  it('pulls back from every position strictly inside the token', () => {
    for (let offset = 5; offset <= 18; offset += 1) {
      expect(clampToTokenBoundary(runs, offset)).toBe(4)
    }
  })

  it('leaves the token’s own edges alone — both keep it whole', () => {
    expect(clampToTokenBoundary(runs, 4)).toBe(4)
    expect(clampToTokenBoundary(runs, 19)).toBe(19)
  })

  it('leaves offsets outside any token untouched', () => {
    expect(clampToTokenBoundary(runs, 2)).toBe(2)
    expect(clampToTokenBoundary(runs, 22)).toBe(22)
  })

  it('never splits a token that spans two runs', () => {
    // Formatting applied across part of a token leaves it in pieces.
    const split: TextRun[] = [
      { text: 'Pay {{client', marks: { bold: true } },
      { text: '.name}} now' }
    ]
    expect(clampToTokenBoundary(split, 14)).toBe(4)
  })

  it('handles several tokens, clamping to the one it lands in', () => {
    const many: TextRun[] = [{ text: '{{a.b}} and {{c.d}} end' }]
    expect(clampToTokenBoundary(many, 3)).toBe(0)
    expect(clampToTokenBoundary(many, 15)).toBe(12)
    expect(clampToTokenBoundary(many, 20)).toBe(20)
  })

  it('returns 0 for a token at the very start — the caller’s "no legal split"', () => {
    expect(clampToTokenBoundary([{ text: '{{only.token}}' }], 5)).toBe(0)
  })

  it('ignores unclosed braces rather than clamping wildly', () => {
    expect(clampToTokenBoundary([{ text: 'Pay {{broken now' }], 10)).toBe(10)
  })

  it('keeps the token intact when actually used to split', () => {
    const offset = clampToTokenBoundary(runs, 12)
    const [head, tail] = splitRunsAt(runs, offset)

    expect(runsPlainText(head)).toBe('Pay ')
    expect(runsPlainText(tail)).toBe('{{client.name}} now')
    expect(runsPlainText(tail)).toContain('{{client.name}}')
  })
})

describe('runsTextLength', () => {
  it('counts characters across every run', () => {
    expect(runsTextLength([{ text: 'ab' }, { text: 'cde' }])).toBe(5)
  })

  it('is 0 for an empty paragraph', () => {
    expect(runsTextLength([{ text: '' }])).toBe(0)
  })
})

describe('isFlowableText', () => {
  it('accepts the three text kinds', () => {
    expect(isFlowableText(el('text'))).toBe(true)
    expect(isFlowableText(el('heading'))).toBe(true)
    expect(isFlowableText(el('paragraph'))).toBe(true)
  })

  it('rejects elements that are not text', () => {
    expect(isFlowableText(el('image'))).toBe(false)
    expect(isFlowableText(el('table'))).toBe(false)
  })

  it('rejects a bound repeat — its length comes from sample data, not runs', () => {
    const repeating = el('paragraph', {
      repeat: { enabled: true, collection: 'items', separator: '\n' }
    } as Partial<AgreementElement>)
    expect(isFlowableText(repeating)).toBe(false)
  })

  it('accepts a repeat that is switched off or unbound', () => {
    expect(
      isFlowableText(
        el('paragraph', { repeat: { enabled: false, collection: 'items' } } as Partial<AgreementElement>)
      )
    ).toBe(true)
    expect(
      isFlowableText(
        el('paragraph', { repeat: { enabled: true, collection: '' } } as Partial<AgreementElement>)
      )
    ).toBe(true)
  })
})
