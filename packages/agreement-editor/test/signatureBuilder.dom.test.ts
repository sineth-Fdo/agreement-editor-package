// @vitest-environment jsdom
/**
 * The Template Builder's text editing, at the DOM level.
 *
 * The builder does not implement text editing — it hands the runs to
 * `runsToEditableHtml`, lets the browser own the contentEditable, and reads
 * the result back with `domToRuns`, exactly as a text element does. What
 * matters is that a `{{variable}}` survives that round trip UNBROKEN: the chip
 * shows a human label while editing, and a template that stored
 * `{{signer.name}}` must still store `{{signer.name}}` afterwards, not the
 * label and not a half-token.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { setVariableCatalog } from '../src/models/variables'
import { TextRun } from '../src/types/template.types'
import { domToRuns, runsToEditableHtml } from '../src/utils/richText'
import { newVariableRow } from '../src/utils/signatureBuilder'

const mount = (html: string): HTMLElement => {
  const node = document.createElement('div')
  node.innerHTML = html
  document.body.appendChild(node)
  return node
}

/** What the builder does to one line: render it, then commit it back. */
const roundTrip = (runs: TextRun[]): TextRun[] =>
  domToRuns(mount(runsToEditableHtml(runs)))

beforeEach(() => {
  setVariableCatalog([
    {
      name: 'Signer',
      variables: [
        { path: 'signer.name', label: 'Signer Name', sample: 'Ada' },
        { path: 'signer.role', label: 'Signer Role', sample: 'Director' }
      ]
    }
  ])
})

afterEach(() => {
  document.body.innerHTML = ''
  setVariableCatalog([])
})

describe('variable chips in a template line', () => {
  it('renders a token as one atomic, non-editable chip', () => {
    const node = mount(runsToEditableHtml([{ text: '{{signer.name}}' }]))
    const chip = node.querySelector('.ae-token')

    expect(chip).toBeTruthy()
    expect(chip?.getAttribute('contenteditable')).toBe('false')
    expect(chip?.getAttribute('data-token')).toBe('signer.name')
  })

  it('shows the human label while editing', () => {
    const node = mount(runsToEditableHtml([{ text: '{{signer.name}}' }]))

    expect(node.textContent).toContain('Signer Name')
  })

  it('commits the PATH back, never the label', () => {
    const runs = roundTrip([{ text: '{{signer.name}}' }])

    expect(runs.map((r) => r.text).join('')).toBe('{{signer.name}}')
  })

  it('keeps text either side of a token intact', () => {
    const runs = roundTrip([{ text: 'Signed by {{signer.name}}, Director' }])

    expect(runs.map((r) => r.text).join('')).toBe(
      'Signed by {{signer.name}}, Director'
    )
  })

  it('keeps two tokens on one line distinct', () => {
    const runs = roundTrip([{ text: '{{signer.name}} — {{signer.role}}' }])

    expect(runs.map((r) => r.text).join('')).toBe(
      '{{signer.name}} — {{signer.role}}'
    )
  })

  it('round-trips a variable row the toolbar produced', () => {
    const row = newVariableRow('signer.role')

    expect(roundTrip(row.runs).map((r) => r.text).join('')).toBe(
      '{{signer.role}}'
    )
  })

  it('carries a mark applied to the token', () => {
    const runs = roundTrip([
      { text: '{{signer.name}}', marks: { bold: true, color: 'rgb(1, 2, 3)' } }
    ])

    expect(runs[0].text).toBe('{{signer.name}}')
    expect(runs[0].marks?.bold).toBe(true)
    expect(runs[0].marks?.color).toBe('rgb(1, 2, 3)')
  })

  it('leaves an unknown path readable as its own token', () => {
    const node = mount(runsToEditableHtml([{ text: '{{mystery.path}}' }]))

    expect(node.textContent).toContain('mystery.path')
    expect(domToRuns(node)[0].text).toBe('{{mystery.path}}')
  })

  it('does not let authored text smuggle in markup', () => {
    const runs = roundTrip([{ text: '<b>not bold</b>' }])

    expect(runs.map((r) => r.text).join('')).toBe('<b>not bold</b>')
    expect(runs[0].marks?.bold).toBeUndefined()
  })

  it('survives a line that is only a token', () => {
    // Deleting around a chip is what usually leaves half a token behind; the
    // chip is one node, so there is no half to leave.
    const node = mount(runsToEditableHtml([{ text: '{{signer.name}}' }]))
    node.querySelector('.ae-token')?.remove()

    expect(domToRuns(node)).toEqual([{ text: '' }])
  })
})
