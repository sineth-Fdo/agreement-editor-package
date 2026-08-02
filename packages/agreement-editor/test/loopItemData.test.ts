/**
 * Loop tokens must address the CURRENT ITEM, however the author wrote them.
 *
 * Authors do not type item-relative tokens — they pick "Guarantor Name" out of
 * the catalog they already know and get `{{guarantor.name}}`. Resolved as a
 * global scalar that prints the same name in every repetition, which reads as
 * "the loop is broken". These tests pin the rule that fixes it, on all three
 * surfaces that must agree: repeating text, signature groups, and the export
 * the backend runs.
 */
import { beforeEach, describe, expect, it } from 'vitest'

import {
  itemFieldPath,
  resolveRepeatToken,
  setCollectionCatalog
} from '../src/models/collections'
import { createElement } from '../src/models/elementFactory'
import { registerSignatureTemplate } from '../src/models/signatureTemplates'
import { setVariableCatalog } from '../src/models/variables'
import {
  AgreementTemplate,
  RepeatConfig,
  SignatureElement,
  SignatureGroupConfig,
  TextElement
} from '../src/types/template.types'
import { exportTemplateToHtml } from '../src/utils/htmlExport'
import {
  defaultSignatureGroup,
  normalizeSignatureConfig
} from '../src/utils/signatureLayout'
import {
  signatureDataItems,
  signatureFieldValue,
  signatureTokenValue
} from '../src/utils/signatureRows'
import { createEmptyTemplate } from '../src/utils/templateUtils'

const GUARANTORS = {
  path: 'guarantors',
  label: 'Guarantors',
  sampleCount: 3,
  fields: [
    {
      path: 'name',
      label: 'Name',
      samples: ['K. G. Sunil Silva', 'M. P. Chandra Kumari', 'R. A. Dinesh Bandara']
    },
    { path: 'nic', label: 'NIC', samples: ['851234567V', '780456123V', '901122334V'] }
  ]
}

const CLAUSES = {
  path: 'clauses',
  label: 'Clauses',
  itemAlias: 'clause',
  sampleCount: 2,
  fields: [{ path: 'title', label: 'Title', samples: ['Repayment', 'Interest'] }]
}

const installCatalogs = (): void => {
  setCollectionCatalog([GUARANTORS, CLAUSES])
  setVariableCatalog([
    {
      name: 'Guarantor',
      variables: [
        // The PRIMARY guarantor — the scalar an author picks from the catalog.
        { path: 'guarantor.name', label: 'Guarantor Name', sample: 'K. G. Sunil Silva' }
      ]
    },
    {
      name: 'Company',
      variables: [
        { path: 'company.name', label: 'Company Name', sample: 'Evoke Finance PLC' }
      ]
    }
  ])
}

beforeEach(installCatalogs)

describe('itemFieldPath', () => {
  it('takes a bare field as item-relative', () => {
    expect(itemFieldPath('guarantors', 'name')).toBe('name')
  })

  it('takes a token qualified by the collection path', () => {
    expect(itemFieldPath('guarantors', 'guarantors.name')).toBe('name')
  })

  it('takes a token qualified by the singular of the collection', () => {
    expect(itemFieldPath('guarantors', 'guarantor.name')).toBe('name')
  })

  it('takes the collection\'s own itemAlias', () => {
    // "clauses" singularises to both "clause" and "claus"; the alias settles it.
    expect(itemFieldPath('clauses', 'clause.title')).toBe('title')
  })

  it('leaves an unrelated entity alone', () => {
    // A document-wide scalar that happens to sit inside a loop.
    expect(itemFieldPath('guarantors', 'company.name')).toBeUndefined()
  })

  it('leaves a qualified path that is not a field alone', () => {
    expect(itemFieldPath('guarantors', 'guarantor.photo')).toBeUndefined()
  })

  it('accepts a qualified token for an uncatalogued collection', () => {
    // The host supplies the array at runtime; the prefix is still unambiguous.
    expect(itemFieldPath('lessees', 'lessee.name')).toBe('name')
    expect(itemFieldPath('lessees', 'company.name')).toBeUndefined()
  })
})

describe('repeating text', () => {
  const repeat: RepeatConfig = {
    enabled: true,
    collection: 'guarantors',
    minCount: 0,
    maxCount: 0,
    separator: '\n',
    sequences: []
  }

  it('resolves a catalog-qualified token per iteration', () => {
    expect(resolveRepeatToken(repeat, 'guarantor.name', 0)).toBe('K. G. Sunil Silva')
    expect(resolveRepeatToken(repeat, 'guarantor.name', 1)).toBe('M. P. Chandra Kumari')
    expect(resolveRepeatToken(repeat, 'guarantor.name', 2)).toBe('R. A. Dinesh Bandara')
  })

  it('keeps a foreign scalar constant across iterations', () => {
    expect(resolveRepeatToken(repeat, 'company.name', 0)).toBeUndefined()
    expect(resolveRepeatToken(repeat, 'company.name', 1)).toBeUndefined()
  })
})

describe('signature groups', () => {
  const bound = (
    overrides: Partial<SignatureGroupConfig> = {}
  ): SignatureGroupConfig => ({
    ...defaultSignatureGroup('GUARANTOR'),
    templateId: 'standard',
    minBlocks: 4,
    loop: { enabled: true, collection: 'guarantors' },
    ...overrides
  })

  it('resolves a qualified binding to a different signatory per block', () => {
    const group = bound({ fields: { name: 'guarantor.name' } })
    const dataItems = 3
    const value = (index: number): string =>
      signatureFieldValue('name', { group, index, dataItems, mode: 'preview' })

    expect(value(0)).toBe('K. G. Sunil Silva')
    expect(value(1)).toBe('M. P. Chandra Kumari')
    expect(value(2)).toBe('R. A. Dinesh Bandara')
    // Past the data: a blank line to sign, never a repeat of an earlier name.
    expect(value(3)).toBe('')
  })

  it('resolves a qualified token written into a layout line', () => {
    const group = bound()
    const value = (index: number): string =>
      signatureTokenValue('guarantors.nic', {
        group,
        index,
        dataItems: 3,
        mode: 'preview'
      })

    expect(value(0)).toBe('851234567V')
    expect(value(1)).toBe('780456123V')
  })

  it('keeps a document-wide scalar on every block, blank ones included', () => {
    const group = bound()
    const value = (index: number): string =>
      signatureTokenValue('company.name', {
        group,
        index,
        dataItems: 1,
        mode: 'preview'
      })

    expect(value(0)).toBe('Evoke Finance PLC')
    expect(value(3)).toBe('Evoke Finance PLC')
  })

  it('grows the block count on a qualified binding', () => {
    // "bind a variable and the extra blocks appear" — the binding names the
    // item however the author wrote it.
    expect(signatureDataItems(bound(), ['guarantor.name'])).toBe(3)
    expect(signatureDataItems(bound(), ['company.name'])).toBe(0)
  })
})

describe('export', () => {
  const templateWith = (element: TextElement | SignatureElement): AgreementTemplate => {
    const template = createEmptyTemplate()
    template.pages[0].elements.push(element)
    return template
  }

  it('exports a qualified loop token item-relative, not as a scalar', () => {
    const paragraph = createElement('paragraph') as TextElement
    paragraph.content.runs = [
      { text: '{{guarantor.name}} of {{company.name}}, guarantor {{index}}.' }
    ]
    paragraph.repeat = {
      enabled: true,
      collection: 'guarantors',
      minCount: 0,
      maxCount: 0,
      separator: '\n',
      sequences: []
    }

    const { html, manifest } = exportTemplateToHtml(templateWith(paragraph))
    const entry = Object.values(manifest.elements).find(
      (e) => e.kind === 'repeatText'
    )
    const config = entry?.config as {
      itemHtml: string
      fields: string[]
      variables: string[]
    }

    // The backend re-resolves {{name}} against each guarantor…
    expect(config.itemHtml).toContain('{{name}}')
    expect(config.fields).toEqual(['name'])
    // …while the company name stays one opaque, once-resolved placeholder.
    expect(config.itemHtml).not.toContain('company.name')
    expect(config.variables).toHaveLength(1)
    expect(manifest.variables[config.variables[0]].path).toBe('company.name')
    expect(html).not.toContain('guarantor.name')
  })

  it('exports a signature group the same way', () => {
    registerSignatureTemplate({
      id: 'guarantor-line',
      name: 'Guarantor line',
      description: '',
      rows: [
        { kind: 'rule' },
        { kind: 'field', field: 'name' },
        { kind: 'text', runs: [{ text: 'Guarantor to {{company.name}}' }] }
      ]
    })

    const element = createElement('signature') as SignatureElement
    element.content = normalizeSignatureConfig({
      columns: 2,
      groups: [
        {
          ...defaultSignatureGroup('GUARANTOR'),
          templateId: 'guarantor-line',
          loop: { enabled: true, collection: 'guarantors' },
          fields: { name: 'guarantor.name' }
        }
      ]
    })

    const { manifest } = exportTemplateToHtml(templateWith(element))
    const entry = Object.values(manifest.elements).find(
      (e) => e.kind === 'signatureBlock'
    )
    const config = entry?.config as {
      itemHtml: string
      fields: string[]
      variables: string[]
    }

    expect(config.fields).toEqual(['name'])
    expect(config.itemHtml).toContain('{{name}}')
    expect(config.itemHtml).not.toContain('guarantor.name')
    expect(config.variables).toHaveLength(1)
    expect(manifest.variables[config.variables[0]].path).toBe('company.name')
  })
})
