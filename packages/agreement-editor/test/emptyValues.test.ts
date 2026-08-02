/**
 * Two rules that keep a rendered agreement honest.
 *
 * 1. A LOOP VARIABLE IS READ AT ITS ITERATION. A Sequence variable exists to
 *    say something different on every repetition; resolving it once and
 *    reusing the first value made it look broken wherever it was used.
 * 2. A MISSING VALUE PRINTS WHAT THE AUTHOR CHOSE. "Not Applicable" is a
 *    document decision, so it lives in the template and applies to every
 *    surface — paragraph, table, loop, signature — and to the export, so the
 *    backend prints what Preview showed.
 *
 * The exception both rules bow to: blocks past the data in a signature area
 * are the blank lines somebody signs by hand, and stay blank.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { v4 as uuid } from 'uuid'

import {
  resolveRepeatToken,
  setCollectionCatalog
} from '../src/models/collections'
import { setCustomVariables } from '../src/models/customVariables'
import { setEmptyValuePolicy } from '../src/models/emptyValues'
import { createElement } from '../src/models/elementFactory'
import { registerSignatureTemplate } from '../src/models/signatureTemplates'
import { sampleValue, setVariableCatalog } from '../src/models/variables'
import {
  AgreementTemplate,
  CustomVariable,
  EmptyValuePolicy,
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
  signatureFieldValue,
  signatureTokenValue
} from '../src/utils/signatureRows'
import { createEmptyTemplate } from '../src/utils/templateUtils'
import { usedVariables } from '../src/utils/usedVariables'

const PART_LABELS = ['THIRD PART', 'FOURTH PART', 'FIFTH PART']

const sequenceVar: CustomVariable = {
  id: uuid(),
  name: 'partLabel',
  label: 'Part label',
  kind: 'sequence',
  scope: 'loop',
  values: PART_LABELS
}

const repeat: RepeatConfig = {
  enabled: true,
  collection: 'guarantors',
  minCount: 0,
  maxCount: 0,
  separator: '\n',
  sequences: []
}

beforeEach(() => {
  setCollectionCatalog([
    {
      path: 'guarantors',
      label: 'Guarantors',
      sampleCount: 3,
      fields: [
        { path: 'name', label: 'Name', samples: ['Sunil', 'Chandra', 'Dinesh'] },
        // Chandra has no email — a value the runtime data simply lacks.
        { path: 'email', label: 'Email', samples: ['s@x.lk', '', 'd@x.lk'] }
      ]
    }
  ])
  setVariableCatalog([
    {
      name: 'Customer',
      variables: [
        { path: 'customer.name', label: 'Customer Name', sample: 'Nimal' },
        { path: 'customer.nic', label: 'NIC', sample: '' }
      ]
    }
  ])
  setCustomVariables([sequenceVar])
  setEmptyValuePolicy(undefined)
})

describe('a sequence variable advances with the loop', () => {
  it('gives each repetition its own value', () => {
    expect(resolveRepeatToken(repeat, 'partLabel', 0)).toBe('THIRD PART')
    expect(resolveRepeatToken(repeat, 'partLabel', 1)).toBe('FOURTH PART')
    expect(resolveRepeatToken(repeat, 'partLabel', 2)).toBe('FIFTH PART')
  })

  it('runs out rather than wrapping round to the first value', () => {
    expect(resolveRepeatToken(repeat, 'partLabel', 3)).toBe('')
  })

  it('advances per signature block too', () => {
    const group: SignatureGroupConfig = {
      ...defaultSignatureGroup('GUARANTOR'),
      templateId: 'standard',
      minBlocks: 3,
      loop: { enabled: true, collection: 'guarantors' }
    }
    const value = (index: number): string =>
      signatureTokenValue('partLabel', {
        group,
        index,
        dataItems: 3,
        mode: 'preview'
      })
    expect([value(0), value(1), value(2)]).toEqual(PART_LABELS)
  })

  it('still reads as one value outside a loop', () => {
    expect(sampleValue('partLabel')).toBe('THIRD PART')
  })
})

describe('empty-value policy', () => {
  const policy = (
    p: Partial<EmptyValuePolicy> & Pick<EmptyValuePolicy, 'default'>
  ): void => setEmptyValuePolicy(p as EmptyValuePolicy)

  it('leaves every surface alone until the author configures one', () => {
    // A blank catalogued sample stays blank; an unknown path stays visible.
    expect(sampleValue('customer.nic')).toBe('')
    expect(sampleValue('customer.photo')).toBe('{{customer.photo}}')
    expect(resolveRepeatToken(repeat, 'email', 1)).toBe('')
  })

  it('prints the default text for a blank value', () => {
    policy({ default: { mode: 'text', text: 'Not Applicable' } })
    expect(sampleValue('customer.nic')).toBe('Not Applicable')
    // A path the data does not carry at all is just as missing.
    expect(sampleValue('customer.photo')).toBe('Not Applicable')
    // …and inside a loop, for the one item that lacks the value.
    expect(resolveRepeatToken(repeat, 'email', 0)).toBe('s@x.lk')
    expect(resolveRepeatToken(repeat, 'email', 1)).toBe('Not Applicable')
  })

  it('never replaces a value that is present', () => {
    policy({ default: { mode: 'text', text: 'N/A' } })
    expect(sampleValue('customer.name')).toBe('Nimal')
    expect(resolveRepeatToken(repeat, 'name', 2)).toBe('Dinesh')
  })

  it('takes a per-variable override over the default', () => {
    policy({
      default: { mode: 'text', text: 'Not Applicable' },
      byPath: { 'customer.nic': { mode: 'empty' } }
    })
    expect(sampleValue('customer.nic')).toBe('')
    expect(sampleValue('customer.photo')).toBe('Not Applicable')
  })

  it('can keep the raw token visible', () => {
    policy({ default: { mode: 'token' } })
    expect(sampleValue('customer.nic')).toBe('{{customer.nic}}')
  })

  it('keeps blank signature blocks blank', () => {
    policy({ default: { mode: 'text', text: 'Not Applicable' } })
    const group: SignatureGroupConfig = {
      ...defaultSignatureGroup('GUARANTOR'),
      templateId: 'standard',
      minBlocks: 4,
      loop: { enabled: true, collection: 'guarantors' },
      fields: { name: 'name', role: 'email' }
    }
    const ctx = (index: number) =>
      ({ group, index, dataItems: 2, mode: 'preview' }) as const

    // An item that exists but lacks the value gets the author's text…
    expect(signatureFieldValue('role', ctx(1))).toBe('Not Applicable')
    // …while a block past the data is a line to sign, not a missing value.
    expect(signatureFieldValue('name', ctx(3))).toBe('')
    expect(signatureFieldValue('role', ctx(3))).toBe('')
    expect(signatureTokenValue('partLabel', ctx(3))).toBe('')
  })
})

describe('export carries the policy', () => {
  const templateWith = (element: TextElement | SignatureElement): AgreementTemplate => {
    const template = createEmptyTemplate()
    template.pages[0].elements.push(element)
    template.variables = [sequenceVar]
    return template
  }

  it('gives each scalar occurrence its effective rule', () => {
    setEmptyValuePolicy({
      default: { mode: 'text', text: 'Not Applicable' },
      byPath: { 'customer.name': { mode: 'empty' } }
    })
    const paragraph = createElement('paragraph') as TextElement
    paragraph.content.runs = [{ text: '{{customer.name}} / {{customer.nic}}' }]

    const { manifest } = exportTemplateToHtml(templateWith(paragraph))
    const byPath = Object.fromEntries(
      Object.values(manifest.variables).map((v) => [v.path, v.whenEmpty])
    )
    expect(byPath['customer.name']).toEqual({ mode: 'empty' })
    expect(byPath['customer.nic']).toEqual({
      mode: 'text',
      text: 'Not Applicable'
    })
    expect(manifest.emptyValues?.default).toEqual({
      mode: 'text',
      text: 'Not Applicable'
    })
  })

  it('keys a loop rule by the token the backend will see', () => {
    setEmptyValuePolicy({
      default: { mode: 'empty' },
      byPath: { 'guarantor.email': { mode: 'text', text: 'No email' } }
    })
    const paragraph = createElement('paragraph') as TextElement
    // Written qualified; exported item-relative.
    paragraph.content.runs = [{ text: '{{name}} — {{guarantor.email}}' }]
    paragraph.repeat = { ...repeat }

    const { manifest } = exportTemplateToHtml(templateWith(paragraph))
    const config = Object.values(manifest.elements).find(
      (e) => e.kind === 'repeatText'
    )?.config as { whenEmpty: Record<string, unknown> }

    expect(config.whenEmpty.email).toEqual({ mode: 'text', text: 'No email' })
    expect(config.whenEmpty.name).toEqual({ mode: 'empty' })
  })

  it('keeps a loop variable loop-local, not an opaque scalar', () => {
    // Exporting it as a scalar is the same bug as reading values[0] in
    // Preview: the backend would print "THIRD PART" against every item.
    const paragraph = createElement('paragraph') as TextElement
    paragraph.content.runs = [{ text: '{{name}} of the {{partLabel}}' }]
    paragraph.repeat = { ...repeat }

    const { manifest } = exportTemplateToHtml(templateWith(paragraph))
    const config = Object.values(manifest.elements).find(
      (e) => e.kind === 'repeatText'
    )?.config as { itemHtml: string; fields: string[]; loopVariables: string[] }

    expect(config.itemHtml).toContain('{{partLabel}}')
    // It is not a field of the collection — its values come from the manifest.
    expect(config.fields).toEqual(['name'])
    expect(config.loopVariables).toEqual(['partLabel'])
    expect(manifest.customVariables.partLabel.values).toEqual(PART_LABELS)
  })

  it('keeps a loop variable loop-local in a signature group too', () => {
    registerSignatureTemplate({
      id: 'parted',
      name: 'Parted',
      description: '',
      rows: [
        { kind: 'rule' },
        { kind: 'field', field: 'name' },
        { kind: 'text', runs: [{ text: 'of the {{partLabel}}' }] }
      ]
    })
    const element = createElement('signature') as SignatureElement
    element.content = normalizeSignatureConfig({
      columns: 2,
      groups: [
        {
          ...defaultSignatureGroup('GUARANTOR'),
          templateId: 'parted',
          loop: { enabled: true, collection: 'guarantors' },
          fields: { name: 'name' }
        }
      ]
    })

    const { manifest } = exportTemplateToHtml(templateWith(element))
    const config = Object.values(manifest.elements).find(
      (e) => e.kind === 'signatureBlock'
    )?.config as { itemHtml: string; fields: string[]; loopVariables: string[] }

    expect(config.itemHtml).toContain('{{partLabel}}')
    expect(config.fields).toEqual(['name'])
    expect(config.loopVariables).toEqual(['partLabel'])
  })

  it('ships nothing when no policy was configured', () => {
    setEmptyValuePolicy(undefined)
    const paragraph = createElement('paragraph') as TextElement
    paragraph.content.runs = [{ text: '{{customer.nic}}' }]

    const { manifest } = exportTemplateToHtml(templateWith(paragraph))
    expect(manifest.emptyValues).toBeUndefined()
    expect(Object.values(manifest.variables)[0].whenEmpty).toBeUndefined()
  })
})

describe('usedVariables', () => {
  it('lists what the document references, marking loop usage', () => {
    registerSignatureTemplate({
      id: 'named',
      name: 'Named',
      description: '',
      rows: [{ kind: 'field', field: 'name' }, { kind: 'rule' }]
    })

    const template = createEmptyTemplate()
    const paragraph = createElement('paragraph') as TextElement
    paragraph.content.runs = [{ text: 'Hello {{customer.name}}' }]

    const loop = createElement('paragraph') as TextElement
    loop.content.runs = [{ text: '{{guarantor.email}} {{partLabel}}' }]
    loop.repeat = { ...repeat }

    const signature = createElement('signature') as SignatureElement
    signature.content = normalizeSignatureConfig({
      columns: 2,
      groups: [
        {
          ...defaultSignatureGroup('GUARANTOR'),
          templateId: 'named',
          loop: { enabled: true, collection: 'guarantors' },
          fields: { name: 'guarantor.name' }
        }
      ]
    })
    template.pages[0].elements.push(paragraph, loop, signature)

    const used = usedVariables(template)
    const paths = used.map((u) => u.path)
    expect(paths).toEqual([
      'customer.name',
      'guarantor.email',
      'partLabel',
      'guarantor.name'
    ])
    expect(used.find((u) => u.path === 'customer.name')?.inLoop).toBe(false)
    expect(used.find((u) => u.path === 'partLabel')?.inLoop).toBe(true)
    expect(used.find((u) => u.path === 'guarantor.name')?.inLoop).toBe(true)
  })
})
