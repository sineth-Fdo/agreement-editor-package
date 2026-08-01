// @vitest-environment jsdom
/**
 * The Template Builder, driven as a user drives it.
 *
 * Everything else about the builder is tested through its pure model. This
 * file exists for the one thing that model cannot prove: that the words typed
 * into the contentEditable actually reach the saved template. React never
 * re-renders a contentEditable mid-keystroke, so the text lives only in the
 * DOM until something reads it back — and every path that forgets to do that
 * loses the author's work silently.
 *
 * Rendered with react-dom directly (no testing library in this package).
 */
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import SignatureTemplateBuilder from '../src/components/Properties/SignatureTemplateBuilder'
import { createSignatureTemplateDraft } from '../src/models/signatureTemplates'
import { setVariableCatalog } from '../src/models/variables'
import type { SignatureTemplateDefinition } from '../src/types/template.types'

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

interface Harness {
  container: HTMLElement
  button: (label: string) => HTMLButtonElement
  click: (el: HTMLElement) => Promise<void>
  editable: () => HTMLElement
  type: (text: string) => Promise<void>
  saved: () => SignatureTemplateDefinition | null
}

const setup = async (
  initial = createSignatureTemplateDraft()
): Promise<Harness> => {
  const container = document.createElement('div')
  document.body.appendChild(container)
  let saved: SignatureTemplateDefinition | null = null

  await act(async () => {
    createRoot(container).render(
      React.createElement(SignatureTemplateBuilder, {
        initial,
        existing: [],
        onCancel: () => {},
        onSave: (definition: SignatureTemplateDefinition) => {
          saved = definition
        }
      })
    )
  })

  const click = async (el: HTMLElement) => {
    await act(async () => {
      el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
  }

  const editable = () => {
    const node = container.querySelector('[data-editing-editable]')
    if (!(node instanceof HTMLElement)) throw new Error('no line is being edited')
    return node
  }

  const type = async (text: string) => {
    const node = editable()
    await act(async () => {
      node.innerHTML = text
      node.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  // By visible text, falling back to the accessible name for icon buttons.
  const button = (label: string) => {
    const found = Array.from(container.querySelectorAll('button')).find(
      (b) =>
        (b.textContent || '').includes(label) ||
        b.getAttribute('aria-label') === label
    )
    if (!found) throw new Error(`no button matching “${label}”`)
    return found
  }

  // Every template needs a name, so give one up front.
  const nameInput = container.querySelector(
    'input[placeholder="Director Signature"]'
  ) as HTMLInputElement
  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value'
    )!.set!
    setValue.call(nameInput, 'Director Signature')
    nameInput.dispatchEvent(new Event('input', { bubbles: true }))
  })

  return { container, button, click, editable, type, saved: () => saved }
}

const rowsOf = (definition: SignatureTemplateDefinition | null) =>
  JSON.stringify(definition?.rows ?? [])

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  setVariableCatalog([
    {
      name: 'Signer',
      variables: [
        { path: 'signer.name', label: 'Signer Name', sample: 'Ada' }
      ]
    }
  ])
})

afterEach(() => {
  document.body.innerHTML = ''
  setVariableCatalog([])
})

describe('saving what was typed', () => {
  it('saves text typed into a line that was already there', async () => {
    const h = await setup()
    const page = h.container.querySelector('[data-builder-canvas]') as HTMLElement

    await act(async () => {
      ;(page.children[2] as HTMLElement).dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true })
      )
    })
    await h.type('Authorized Signature')
    await h.click(h.button('Save template'))

    expect(rowsOf(h.saved())).toContain('Authorized Signature')
  })

  it('saves text typed into a line added from the toolbar', async () => {
    const h = await setup()

    await h.click(h.button('Text'))
    await h.type('Signed By')
    await h.click(h.button('Save template'))

    expect(rowsOf(h.saved())).toContain('Signed By')
  })

  it('keeps both lines when a second is added straight after typing', async () => {
    // The trap: adding a line re-renders the editor, and the words typed into
    // the previous one exist only in the DOM at that moment.
    const h = await setup()

    await h.click(h.button('Text'))
    await h.type('First')
    await h.click(h.button('Text'))
    await h.type('Second')
    await h.click(h.button('Save template'))

    expect(rowsOf(h.saved())).toContain('First')
    expect(rowsOf(h.saved())).toContain('Second')
  })

  it('keeps typed text when the line is restyled', async () => {
    const h = await setup()

    await h.click(h.button('Text'))
    await h.type('Bold me')

    const bold = h.container.querySelector(
      'input[type="checkbox"]'
    ) as HTMLInputElement
    await act(async () => {
      bold.click()
    })
    await h.click(h.button('Save template'))

    expect(rowsOf(h.saved())).toContain('Bold me')
    expect(rowsOf(h.saved())).toContain('"bold":true')
  })

  it('keeps typed text when the line is moved', async () => {
    const h = await setup()

    await h.click(h.button('Text'))
    await h.type('Moved line')
    await h.click(h.button('Move up'))
    await h.click(h.button('Save template'))

    expect(rowsOf(h.saved())).toContain('Moved line')
  })

  it('keeps typed text when the empty space around the page is clicked', async () => {
    // Deselecting unmounts the editable, and React handles the click
    // synchronously — so the browser's blur never reaches onBlur and the
    // commit has to happen on the way out of the selection.
    const h = await setup()

    await h.click(h.button('Text'))
    await h.type('Clicked away')

    const canvas = h.container.querySelector(
      '[data-builder-canvas]'
    )!.parentElement as HTMLElement
    await act(async () => {
      canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })

    await h.click(h.button('Save template'))

    expect(rowsOf(h.saved())).toContain('Clicked away')
  })

  it('keeps typed text when Escape clears the selection', async () => {
    const h = await setup()

    await h.click(h.button('Text'))
    await h.type('Escaped')

    const dialog = h.container.querySelector('[data-signature-builder]') as HTMLElement
    await act(async () => {
      dialog.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      )
    })

    await h.click(h.button('Save template'))

    expect(rowsOf(h.saved())).toContain('Escaped')
  })

  it('shows the committed text on the line once it is deselected', async () => {
    const h = await setup()

    await h.click(h.button('Text'))
    await h.type('Now visible')

    const canvas = h.container.querySelector(
      '[data-builder-canvas]'
    )! as HTMLElement
    await act(async () => {
      canvas.parentElement!.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true })
      )
    })

    // Not reverted to the placeholder the line was created with.
    expect(canvas.textContent).toContain('Now visible')
    expect(h.container.querySelector('[data-editing-editable]')).toBeNull()
  })

  it('saves a variable typed as a token', async () => {
    const h = await setup()

    await h.click(h.button('Text'))
    await h.type('{{signer.name}}')
    await h.click(h.button('Save template'))

    expect(rowsOf(h.saved())).toContain('{{signer.name}}')
  })

  it('refuses to save without a name', async () => {
    const h = await setup()
    const nameInput = h.container.querySelector(
      'input[placeholder="Director Signature"]'
    ) as HTMLInputElement
    await act(async () => {
      const setValue = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value'
      )!.set!
      setValue.call(nameInput, '   ')
      nameInput.dispatchEvent(new Event('input', { bubbles: true }))
    })

    await h.click(h.button('Save template'))

    expect(h.saved()).toBeNull()
  })

  it('saves the whole starter layout, not just the line last touched', async () => {
    const h = await setup()

    await h.click(h.button('Save template'))

    expect(h.saved()?.rows.length).toBe(
      createSignatureTemplateDraft().rows.length
    )
  })
})
