/**
 * Backend-contract tests for the export engine:
 *  - agreement.html contains ONLY opaque placeholder tokens
 *  - every token has a matching definition in the agreement.json manifest
 *  - element CSS is class-based (styles section), not inlined per token
 */
import { v4 as uuid } from 'uuid'

import { createElement } from '../src/models/elementFactory'
import { AgreementElement, AgreementTemplate } from '../src/types/template.types'
import { exportTemplateToHtml } from '../src/utils/htmlExport'
import { createEmptyTemplate } from '../src/utils/templateUtils'

const TOKEN_REGEX = /\{\{([A-Za-z0-9_.]+)\}\}/g

const allTokens = (html: string): string[] => {
  const tokens: string[] = []
  let match = TOKEN_REGEX.exec(html)
  while (match) {
    tokens.push(match[1])
    match = TOKEN_REGEX.exec(html)
  }
  return tokens
}

const addToFirstPage = (
  template: AgreementTemplate,
  element: AgreementElement
): void => {
  template.pages[0].elements.push(element)
}

describe('exportTemplateToHtml (backend contract)', () => {
  const buildTemplate = (): AgreementTemplate => {
    const template = createEmptyTemplate()

    const paragraph = createElement('paragraph')
    if (paragraph.type === 'paragraph') {
      paragraph.content.runs = [
        { text: 'Borrower {{customer.name}} (NIC {{customer.nic}}).' }
      ]
    }
    addToFirstPage(template, paragraph)

    const variable = createElement('variable')
    addToFirstPage(template, variable)

    const table = createElement('table')
    if (table.type === 'table') {
      table.content.rows[1].cells[0].runs = [
        { text: 'Amount: {{loan.amount}}' }
      ]
    }
    addToFirstPage(template, table)

    const image = createElement('image')
    if (image.type === 'image') {
      image.content.sourceType = 'dynamic'
      image.content.path = 'customer.photo'
    }
    addToFirstPage(template, image)

    const repeated = createElement('paragraph')
    if (repeated.type === 'paragraph') {
      repeated.name = 'Guarantor Clause'
      repeated.content.runs = [
        {
          text: '{{name}} (NIC {{nic}}) of {{address}}, the “{{ordinal}} GUARANTOR” of the {{partLabel}}'
        }
      ]
      repeated.repeat = {
        enabled: true,
        collection: 'guarantors',
        minCount: 0,
        maxCount: 0,
        separator: '\n\n',
        sequences: [
          {
            id: uuid(),
            name: 'partLabel',
            values: ['THIRD PART', 'FOURTH PART', 'FIFTH PART']
          }
        ]
      }
    }
    addToFirstPage(template, repeated)

    const conditional = createElement('text')
    conditional.name = 'High Value Note'
    conditional.customCss = 'letter-spacing:1px'
    conditional.rules = [
      {
        id: uuid(),
        name: 'High Value',
        enabled: true,
        type: 'conditionalText',
        when: {
          combinator: 'and',
          conditions: [
            {
              id: uuid(),
              variable: 'loan.amount',
              operator: 'gt',
              value: '50000'
            }
          ]
        },
        thenText: 'ABC',
        elseText: 'XYZ'
      },
      {
        id: uuid(),
        name: 'Frequency Map',
        enabled: true,
        type: 'mapping',
        variable: 'loan.repaymentFrequency',
        cases: [{ id: uuid(), when: 'MONTH', then: 'Monthly' }],
        defaultValue: 'Unknown'
      }
    ]
    addToFirstPage(template, conditional)

    return template
  }

  it('gives every HTML placeholder a manifest definition', () => {
    const { html, manifest } = exportTemplateToHtml(buildTemplate())
    const tokens = allTokens(html)
    expect(tokens.length).toBeGreaterThan(0)
    tokens.forEach((token) => {
      const defined =
        token in manifest.variables ||
        token in manifest.elements ||
        token in manifest.rules
      expect(`${token}:${defined}`).toBe(`${token}:true`)
    })
  })

  it('never leaks variable paths into the HTML', () => {
    const { html } = exportTemplateToHtml(buildTemplate())
    expect(html).not.toContain('{{customer.name}}')
    expect(html).not.toContain('{{customer.nic}}')
    expect(html).not.toContain('{{loan.amount}}')
    allTokens(html).forEach((token) => {
      expect(token).not.toContain('.')
    })
  })

  it('exports repeated text as ONE EL_ token; item template stays in the manifest', () => {
    const { html, manifest } = exportTemplateToHtml(buildTemplate())
    const token = Object.keys(manifest.elements).find(
      (t) => manifest.elements[t].kind === 'repeatText'
    )
    expect(token).toMatch(/^EL_GUARANTOR_CLAUSE/)
    expect(html).toContain(`{{${token}}}`)
    // Item-relative and sequence tokens live in the manifest, NOT the HTML.
    expect(html).not.toContain('{{name}}')
    expect(html).not.toContain('{{partLabel}}')
    const { config } = manifest.elements[token as string]
    expect(config.collection).toBe('guarantors')
    expect(config.itemHtml).toContain('{{name}}')
    expect(config.itemHtml).toContain('{{partLabel}}')
    expect(config.itemHtml).toContain('{{ordinal}}')
    expect((config.sequences as Record<string, string[]>).partLabel).toEqual([
      'THIRD PART',
      'FOURTH PART',
      'FIFTH PART'
    ])
  })

  it('exports dynamic images as IMG_ tokens with config', () => {
    const { html, manifest } = exportTemplateToHtml(buildTemplate())
    const imgToken = Object.keys(manifest.elements).find(
      (t) => manifest.elements[t].kind === 'dynamicImage'
    )
    expect(imgToken).toMatch(/^IMG_\d+$/)
    expect(html).toContain(`src="{{${imgToken}}}"`)
    expect(manifest.elements[imgToken as string].config.path).toBe(
      'customer.photo'
    )
  })

  it('exports rules as R_ tokens; conditional text replaces element content', () => {
    const { html, manifest } = exportTemplateToHtml(buildTemplate())
    const ruleTokens = Object.keys(manifest.rules)
    const conditionalToken = ruleTokens.find(
      (t) => manifest.rules[t].type === 'conditionalText'
    )
    expect(conditionalToken).toMatch(/^R_HIGH_VALUE/)
    expect(html).toContain(`{{${conditionalToken}}}`)
    expect(manifest.rules[conditionalToken as string].config.thenText).toBe(
      'ABC'
    )

    const mappingToken = ruleTokens.find(
      (t) => manifest.rules[t].type === 'mapping'
    )
    expect(mappingToken).toMatch(/^R_FREQUENCY_MAP/)
    expect(html).toContain(`data-rules=`)
  })

  it('keeps element styles class-based and mirrors them in the manifest', () => {
    const { html, manifest } = exportTemplateToHtml(buildTemplate())
    const classes = Object.keys(manifest.styles.elements)
    expect(classes.length).toBeGreaterThan(0)
    classes.forEach((cls) => {
      expect(html).toContain(`class="ag-el ${cls}"`)
      expect(html).toContain(`.${cls}{`)
    })
    // Custom CSS lands in the class of its element, not inline.
    const customClass = classes.find((cls) =>
      manifest.styles.elements[cls].includes('letter-spacing:1px')
    )
    expect(customClass).toBeTruthy()
  })

  it('carries code, version and metadata', () => {
    const template = buildTemplate()
    const { manifest } = exportTemplateToHtml(template)
    expect(manifest.code).toBe(template.code)
    expect(manifest.version).toBe(template.version)
    expect(manifest.metadata.pageCount).toBe(template.pages.length)
    expect(manifest.metadata.pageSize).toBe('A4')
  })

  it('assigns scalar variables opaque 10-char hex ids', () => {
    const { manifest } = exportTemplateToHtml(buildTemplate())
    const varTokens = Object.keys(manifest.variables)
    expect(varTokens.length).toBeGreaterThan(0)
    varTokens.forEach((token) => {
      expect(token).toMatch(/^[0-9A-F]{10}$/)
    })
  })
})
