/**
 * Page-flow behaviour at the STORE level.
 *
 * The split point comes from the DOM, but everything the split then does to
 * the template — linking, ordering, page creation, rejoining, text
 * preservation — is plain data and runs fine in node. These are the
 * guarantees a user would notice breaking: text going missing, text appearing
 * twice, or continuations pointing at nothing.
 */
import { beforeEach, describe, expect, it } from 'vitest'

import { useEditorStore } from '../src/store/editorStore'
import {
  AgreementElement,
  AgreementTemplate,
  TextRun
} from '../src/types/template.types'
import { createEmptyPage, createEmptyTemplate } from '../src/utils/templateUtils'

const el = (
  id: string,
  runs: TextRun[],
  y = 0,
  height = 200,
  extra: Partial<AgreementElement> = {}
): AgreementElement =>
  ({
    id,
    type: 'paragraph',
    position: { x: 0, y },
    size: { width: 400, height },
    style: {},
    visibility: {},
    content: { runs },
    ...extra
  }) as AgreementElement

const load = (pages: AgreementElement[][]): void => {
  const template = createEmptyTemplate()
  template.pages = pages.map((elements) => ({ ...createEmptyPage(), elements }))
  useEditorStore.getState().loadTemplate(template)
}

const state = (): AgreementTemplate => useEditorStore.getState().template

const all = (): AgreementElement[] =>
  state().pages.flatMap((page) => page.elements)

const byId = (id: string): AgreementElement => {
  const found = all().find((e) => e.id === id)
  if (!found) throw new Error(`no element ${id}`)
  return found
}

const textOf = (e: AgreementElement): string =>
  'runs' in e.content ? e.content.runs.map((r) => r.text).join('') : ''

/** Walks the continuation chain from a head, concatenating its text. */
const chainText = (headId: string): string => {
  let current: AgreementElement | undefined = byId(headId)
  let out = ''
  const seen = new Set<string>()
  while (current) {
    if (seen.has(current.id)) throw new Error('cycle in continuation chain')
    seen.add(current.id)
    out += textOf(current)
    current = current.continuesTo
      ? all().find((e) => e.id === current!.continuesTo)
      : undefined
  }
  return out
}

const LOREM =
  'The Client shall pay the Provider the agreed fee monthly in arrears. ' +
  'Payment falls due within thirty days of invoice.'

beforeEach(() => {
  load([[el('a', [{ text: LOREM }])]])
})

describe('splitTextFlow', () => {
  it('moves the tail to the next page and links both halves', () => {
    useEditorStore.getState().splitTextFlow('a', 30, 100)

    const head = byId('a')
    expect(head.continuesTo).toBeTruthy()

    const tail = byId(head.continuesTo as string)
    expect(tail.continuedFrom).toBe('a')
    expect(state().pages[1].elements.map((e) => e.id)).toContain(tail.id)
  })

  it('preserves the text exactly — nothing lost, nothing duplicated', () => {
    useEditorStore.getState().splitTextFlow('a', 30, 100)
    expect(chainText('a')).toBe(LOREM)
  })

  it('puts the continuation at the top of the printable area', () => {
    useEditorStore.getState().splitTextFlow('a', 30, 100)
    expect(byId(byId('a').continuesTo as string).position.y).toBe(0)
  })

  it('never gives the continuation pageBreakBefore', () => {
    // Inheriting it would push the continuation forward again on every
    // reflow, forever.
    load([[el('a', [{ text: LOREM }], 0, 200, { pageBreakBefore: true })]])
    useEditorStore.getState().splitTextFlow('a', 30, 100)

    expect(byId(byId('a').continuesTo as string).pageBreakBefore).toBeUndefined()
  })

  it('displaces existing next-page content instead of overlapping it', () => {
    load([[el('a', [{ text: LOREM }])], [el('b', [{ text: 'Already here' }], 0)]])
    useEditorStore.getState().splitTextFlow('a', 30, 100)

    const tail = byId(byId('a').continuesTo as string)
    const moved = byId('b')
    // 'b' has been pushed below the continuation rather than sharing y=0.
    expect(moved.position.y).toBeGreaterThanOrEqual(
      tail.position.y + tail.size.height
    )
  })

  it('creates a page when the head is on the last one', () => {
    expect(state().pages).toHaveLength(1)
    useEditorStore.getState().splitTextFlow('a', 30, 100)
    expect(state().pages).toHaveLength(2)
  })

  it('chains across many pages, and only the last link is open', () => {
    const store = useEditorStore.getState()
    store.splitTextFlow('a', 40, 100)
    const b = byId('a').continuesTo as string
    store.splitTextFlow(b, 30, 100)
    const c = byId(b).continuesTo as string
    store.splitTextFlow(c, 20, 100)

    expect(chainText('a')).toBe(LOREM)
    expect(byId('a').continuesTo).toBe(b)
    expect(byId(b).continuedFrom).toBe('a')
    expect(byId(c).continuedFrom).toBe(b)
    // The end of the chain is the only element with nothing after it.
    const last = byId(byId(c).continuesTo as string)
    expect(last.continuesTo).toBeUndefined()
  })

  it('re-splitting an already split head feeds the existing continuation', () => {
    const store = useEditorStore.getState()
    store.splitTextFlow('a', 60, 100)
    const tailId = byId('a').continuesTo as string

    // A later edit shortens what fits, so more text moves down. The SAME
    // continuation must absorb it — a second one would orphan ids.
    store.splitTextFlow('a', 30, 100)

    expect(byId('a').continuesTo).toBe(tailId)
    expect(all().filter((e) => e.continuedFrom === 'a')).toHaveLength(1)
    expect(chainText('a')).toBe(LOREM)
  })

  it('refuses a split that would move nothing', () => {
    useEditorStore.getState().splitTextFlow('a', LOREM.length, 100)
    expect(byId('a').continuesTo).toBeUndefined()
    expect(state().pages).toHaveLength(1)
  })

  it('does not add a history entry', () => {
    // Fragmentation is a consequence of an edit, not an edit — the user must
    // not have to undo it separately from what they typed.
    const before = useEditorStore.getState().past.length
    useEditorStore.getState().splitTextFlow('a', 30, 100)
    expect(useEditorStore.getState().past).toHaveLength(before)
  })
})

describe('rejoinTextFlow', () => {
  it('merges the halves back and deletes the continuation', () => {
    const store = useEditorStore.getState()
    store.splitTextFlow('a', 30, 100)
    const tailId = byId('a').continuesTo as string

    store.rejoinTextFlow('a')

    expect(textOf(byId('a'))).toBe(LOREM)
    expect(byId('a').continuesTo).toBeUndefined()
    expect(all().find((e) => e.id === tailId)).toBeUndefined()
  })

  it('round-trips the text byte for byte', () => {
    const store = useEditorStore.getState()
    store.splitTextFlow('a', 47, 100)
    store.rejoinTextFlow('a')
    expect(textOf(byId('a'))).toBe(LOREM)
  })

  it('collapses a chain one link at a time without losing the end', () => {
    const store = useEditorStore.getState()
    store.splitTextFlow('a', 40, 100)
    const b = byId('a').continuesTo as string
    store.splitTextFlow(b, 30, 100)
    const c = byId(b).continuesTo as string

    store.rejoinTextFlow('a')

    // 'a' absorbed b and inherited b's continuation.
    expect(byId('a').continuesTo).toBe(c)
    expect(byId(c).continuedFrom).toBe('a')
    expect(chainText('a')).toBe(LOREM)
  })

  it('preserves formatting across split and rejoin', () => {
    const runs: TextRun[] = [
      { text: 'The ' },
      { text: 'Client', marks: { bold: true } },
      { text: ' shall pay ' },
      { text: 'monthly', marks: { italic: true } }
    ]
    load([[el('a', runs)]])

    const store = useEditorStore.getState()
    store.splitTextFlow('a', 6, 100)
    store.rejoinTextFlow('a')

    const rejoined = byId('a')
    expect('runs' in rejoined.content ? rejoined.content.runs : []).toEqual(runs)
  })

  it('does nothing for an element with no continuation', () => {
    useEditorStore.getState().rejoinTextFlow('a')
    expect(textOf(byId('a'))).toBe(LOREM)
  })

  it('does not add a history entry', () => {
    const store = useEditorStore.getState()
    store.splitTextFlow('a', 30, 100)
    const before = useEditorStore.getState().past.length
    store.rejoinTextFlow('a')
    expect(useEditorStore.getState().past).toHaveLength(before)
  })
})

describe('fitTextHeight', () => {
  it('resizes the element and pushes what is below it down', () => {
    load([[el('a', [{ text: 'x' }], 0, 100), el('b', [{ text: 'y' }], 100, 50)]])

    useEditorStore.getState().fitTextHeight('a', 160)

    expect(byId('a').size.height).toBe(160)
    expect(byId('b').position.y).toBe(160)
  })

  it('leaves elements beside it alone', () => {
    // Same top edge — a two-column layout, not content that follows.
    load([[el('a', [{ text: 'x' }], 0, 100), el('b', [{ text: 'y' }], 0, 50)]])

    useEditorStore.getState().fitTextHeight('a', 160)

    expect(byId('b').position.y).toBe(0)
  })

  it('is a no-op when the height already matches', () => {
    load([[el('a', [{ text: 'x' }], 0, 100), el('b', [{ text: 'y' }], 100, 50)]])
    useEditorStore.getState().fitTextHeight('a', 100)
    expect(byId('b').position.y).toBe(100)
  })
})
