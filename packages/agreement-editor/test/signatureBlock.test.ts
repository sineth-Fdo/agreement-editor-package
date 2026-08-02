/**
 * Signature block: group configuration, grid arithmetic, template registry,
 * export.
 *
 * MIN/MAX, the pair most likely to surprise: `minBlocks` is a FLOOR that
 * renders whether or not there is data behind it — a signing form's blank
 * lines are the point — and `maxBlocks` is a ceiling where 0 means "no limit",
 * matching RepeatConfig.maxCount. A group renders `clamp(items, min, max)`.
 *
 * And the two surfaces differ on purpose: the CANVAS always shows exactly
 * `minBlocks` because it is a design surface, while Preview grows to the
 * collection items that actually carry a value.
 */
import { beforeEach, describe, expect, it } from 'vitest'

import { setCollectionCatalog } from '../src/models/collections'
import { createElement } from '../src/models/elementFactory'
import { getElementDefinitions } from '../src/models/elementRegistry'
import {
  findSignatureTemplate,
  getSignatureTemplates,
  registerSignatureTemplate,
  templateFields
} from '../src/models/signatureTemplates'
import {
  AgreementTemplate,
  SignatureBlockConfig,
  SignatureElement,
  SignatureGroupConfig,
  SignatureTemplateDefinition
} from '../src/types/template.types'
import { exportTemplateToHtml } from '../src/utils/htmlExport'
import {
  defaultSignatureConfig,
  defaultSignatureGroup,
  MAX_SIGNATURE_COLUMNS,
  normalizeSignatureConfig,
  signatureBlockCount,
  signatureBlockWidth,
  signatureGroupCount,
  signatureGroupPlans,
  signatureRowCount
} from '../src/utils/signatureLayout'
import { signatureDataItems } from '../src/utils/signatureRows'
import { createEmptyPage, createEmptyTemplate } from '../src/utils/templateUtils'

/**
 * The package ships NO layouts, so every test that needs one registers it —
 * the same thing a host application does. These two stand in for the stock
 * forms the package used to carry.
 */
const STANDARD: SignatureTemplateDefinition = {
  id: 'standard',
  name: 'Standard',
  description: 'Signature rule with name, role and date beneath.',
  rows: [
    { kind: 'spacer', height: 22 },
    { kind: 'rule' },
    { kind: 'field', field: 'name' },
    { kind: 'field', field: 'role' },
    { kind: 'inline', label: 'Date', field: 'date' }
  ],
  defaults: { align: 'left', captionScale: 0.85, ruleWidth: 1 }
}

const APPROVAL: SignatureTemplateDefinition = {
  id: 'approval',
  name: 'Approval',
  description: 'Headed block with a heavier rule, for approvers.',
  rows: [
    { kind: 'heading', text: 'APPROVED BY' },
    { kind: 'rule' },
    { kind: 'field', field: 'name' },
    { kind: 'field', field: 'role' },
    { kind: 'inline', label: 'Date', field: 'date' }
  ],
  defaults: { align: 'center', captionScale: 0.85, ruleWidth: 2 }
}

/** A one-group config, patched at the GROUP level — the common shape. */
const config = (patch: Partial<SignatureGroupConfig> = {}) =>
  normalizeSignatureConfig({
    ...defaultSignatureConfig(),
    groups: [{ ...defaultSignatureGroup(), templateId: 'standard', ...patch }]
  })

/** The single group of such a config. */
const only = (patch: Partial<SignatureGroupConfig> = {}) => config(patch).groups[0]

/** Blocks that one group renders for `items` records. */
const countFor = (patch: Partial<SignatureGroupConfig>, items: number) =>
  signatureGroupCount(only(patch), items)

beforeEach(() => {
  registerSignatureTemplate(STANDARD)
  registerSignatureTemplate(APPROVAL)
  setCollectionCatalog([
    {
      path: 'signers',
      label: 'Signers',
      sampleCount: 4,
      fields: [
        { path: 'name', label: 'Name', samples: ['A', 'B', 'C', 'D'] },
        { path: 'role', label: 'Role', samples: ['R1', 'R2', 'R3', 'R4'] }
      ]
    }
  ])
})

describe('element creation', () => {
  it('creates a signature element with valid defaults', () => {
    const el = createElement('signature') as SignatureElement

    expect(el.type).toBe('signature')
    expect(el.id).toBeTruthy()
    expect(el.size.width).toBeGreaterThan(0)
    expect(el.size.height).toBeGreaterThan(0)
    expect(el.content.columns).toBeGreaterThanOrEqual(1)
    // One group, ready to configure — and NO layout until the author picks or
    // builds one, since the package ships none.
    expect(el.content.groups).toHaveLength(1)
    expect(el.content.groups[0].templateId).toBe('')
    expect(el.content.groups[0].loop.enabled).toBe(false)
  })

  it('is offered by the element registry, so palette and DnD pick it up', () => {
    const definition = getElementDefinitions().find((d) => d.id === 'signature')

    expect(definition).toBeDefined()
    expect(definition?.label).toBe('Signature Block')
    expect(definition?.create).toBeTypeOf('function')
    expect(definition?.create?.().type).toBe('signature')
  })
})

describe('normalizeSignatureConfig', () => {
  it('rejects zero and negative columns', () => {
    expect(normalizeSignatureConfig({ columns: 0 }).columns).toBe(1)
    expect(normalizeSignatureConfig({ columns: -3 }).columns).toBe(1)
  })

  it('caps columns at the maximum that still fits an A4 width', () => {
    expect(normalizeSignatureConfig({ columns: 99 }).columns).toBe(
      MAX_SIGNATURE_COLUMNS
    )
  })

  it('rejects negative block counts', () => {
    expect(only({ minBlocks: -5 }).minBlocks).toBe(0)
    expect(only({ maxBlocks: -5 }).maxBlocks).toBe(0)
  })

  it('raises a maximum that sits below the minimum', () => {
    // min 4 / max 2 is unsatisfiable; the author's minimum wins.
    expect(only({ minBlocks: 4, maxBlocks: 2 }).maxBlocks).toBe(4)
  })

  it('keeps 0 as "no limit" rather than treating it as below the minimum', () => {
    expect(only({ minBlocks: 4, maxBlocks: 0 }).maxBlocks).toBe(0)
  })

  it('keeps an id nothing answers to yet, rather than reassigning it', () => {
    // A document-scoped layout mid-load, or a host catalog registered after
    // first render. Rewriting the id here would make the absence permanent
    // the first time any other property was edited.
    expect(only({ templateId: 'no-such-template' }).templateId).toBe(
      'no-such-template'
    )
  })

  it('reports no template for such a block, rather than inventing one', () => {
    expect(findSignatureTemplate('no-such-template')).toBeNull()
  })

  it('leaves an unset template unset', () => {
    expect(only({ templateId: '' }).templateId).toBe('')
  })

  it('rounds fractional input from number fields', () => {
    expect(normalizeSignatureConfig({ columns: 2.6 }).columns).toBe(3)
  })

  it('survives a completely empty config', () => {
    const normalized = normalizeSignatureConfig(undefined)
    expect(normalized.columns).toBeGreaterThanOrEqual(1)
    expect(normalized.groups).toEqual([])
  })
})

describe('how many blocks a group renders', () => {
  it('renders exactly the minimum when not looping', () => {
    expect(countFor({ minBlocks: 3 }, 0)).toBe(3)
  })

  it('ignores the collection entirely when looping is off', () => {
    expect(countFor({ minBlocks: 2 }, 99)).toBe(2)
  })

  it('renders one block per record when looping', () => {
    expect(
      countFor({ minBlocks: 0, loop: { enabled: true, collection: 'signers' } }, 4)
    ).toBe(4)
  })

  it('keeps the minimum as blank lines when there is no data', () => {
    // A signing form's blank lines ARE the point: somebody signs them by hand.
    expect(
      countFor({ minBlocks: 2, loop: { enabled: true, collection: 'signers' } }, 0)
    ).toBe(2)
  })

  it('holds the minimum when the data is shorter than it', () => {
    expect(
      countFor({ minBlocks: 4, loop: { enabled: true, collection: 'signers' } }, 1)
    ).toBe(4)
  })

  it('grows past the minimum once the data does', () => {
    expect(
      countFor({ minBlocks: 1, loop: { enabled: true, collection: 'signers' } }, 3)
    ).toBe(3)
  })

  it('caps at the maximum when the collection is longer', () => {
    expect(
      countFor(
        { maxBlocks: 4, loop: { enabled: true, collection: 'signers' } },
        10
      )
    ).toBe(4)
  })

  it('renders everything when the maximum is 0', () => {
    expect(
      countFor(
        { maxBlocks: 0, loop: { enabled: true, collection: 'signers' } },
        10
      )
    ).toBe(10)
  })

  it('handles a collection of exactly the maximum', () => {
    expect(
      countFor(
        { maxBlocks: 4, loop: { enabled: true, collection: 'signers' } },
        4
      )
    ).toBe(4)
  })

  it.each([
    [0, 1],
    [1, 1],
    [2, 2],
    [5, 2]
  ])(
    'min 1 / max 2 renders %i records as %i blocks',
    (items, expected) => {
      // The rule the panel describes: one block always, a second only when
      // there is a second borrower, never a third.
      expect(
        countFor(
          {
            minBlocks: 1,
            maxBlocks: 2,
            loop: { enabled: true, collection: 'signers' }
          },
          items
        )
      ).toBe(expected)
    }
  )

  it('stays a static form while looping is on but unbound', () => {
    // Half-configured, not broken: the author has ticked the toggle and not
    // yet chosen a collection. Blanking the block would make it look deleted,
    // and the export treats an unbound loop as static too, so the editor and
    // the exported document agree.
    expect(
      countFor({ minBlocks: 2, loop: { enabled: true, collection: '' } }, 5)
    ).toBe(2)
  })

  it('renders nothing for a hidden group', () => {
    expect(countFor({ minBlocks: 3, hidden: true }, 9)).toBe(0)
  })
})

describe('several groups in one grid', () => {
  const twoGroups = (
    first: Partial<SignatureGroupConfig>,
    second: Partial<SignatureGroupConfig>
  ) =>
    normalizeSignatureConfig({
      columns: 3,
      gap: 24,
      groups: [
        { ...defaultSignatureGroup('BORROWER'), templateId: 'standard', ...first },
        {
          ...defaultSignatureGroup('COBORROWER'),
          templateId: 'standard',
          ...second
        }
      ]
    })

  const plansOf = (config: ReturnType<typeof twoGroups>, items: number) =>
    signatureGroupPlans(config, () => items)

  it('starts the second group where the first one ended', () => {
    const plans = plansOf(twoGroups({ minBlocks: 2 }, { minBlocks: 2 }), 0)

    expect(plans.map((p) => p.offset)).toEqual([0, 2])
    // Three columns: BORROWER 1-2 leave one free cell and COBORROWER 1 takes
    // it, rather than starting a fresh row.
    expect(signatureBlockCount(plans)).toBe(4)
    expect(signatureRowCount(signatureBlockCount(plans), 3)).toBe(2)
  })

  it('gives each group its own min and max', () => {
    const plans = plansOf(
      twoGroups(
        {
          minBlocks: 1,
          maxBlocks: 2,
          loop: { enabled: true, collection: 'signers' }
        },
        {
          minBlocks: 1,
          maxBlocks: 3,
          loop: { enabled: true, collection: 'signers' }
        }
      ),
      4
    )

    expect(plans.map((p) => p.count)).toEqual([2, 3])
    expect(plans.map((p) => p.offset)).toEqual([0, 2])
  })

  it('reports how many blocks of each group have data behind them', () => {
    const plans = plansOf(
      twoGroups(
        {
          minBlocks: 3,
          loop: { enabled: true, collection: 'signers' }
        },
        { minBlocks: 1 }
      ),
      1
    )

    // Three blocks, only the first of which is a real signatory.
    expect(plans[0].count).toBe(3)
    expect(plans[0].dataItems).toBe(1)
    // An unbound group has no data at all — every block is a blank line.
    expect(plans[1].dataItems).toBe(0)
  })

  it('closes the gap left by a hidden group', () => {
    const plans = plansOf(
      twoGroups({ minBlocks: 2, hidden: true }, { minBlocks: 2 }),
      0
    )

    expect(plans).toHaveLength(1)
    expect(plans[0].group.label).toBe('COBORROWER')
    expect(plans[0].offset).toBe(0)
  })

  it('keeps the groups in the author\'s order', () => {
    const plans = plansOf(twoGroups({ minBlocks: 1 }, { minBlocks: 1 }), 0)

    expect(plans.map((p) => p.group.label)).toEqual(['BORROWER', 'COBORROWER'])
  })

  it('gives every group a distinct id, so the panel can address them', () => {
    const config = twoGroups({}, {})

    expect(config.groups[0].id).not.toBe(config.groups[1].id)
  })
})

describe('migrating a pre-groups document', () => {
  it('turns the old flat config into a single group', () => {
    const migrated = normalizeSignatureConfig({
      columns: 3,
      gap: 20,
      templateId: 'standard',
      minBlocks: 2,
      maxBlocks: 5,
      loop: { enabled: true, collection: 'signers' },
      fields: { name: 'name' }
    } as never)

    expect(migrated.columns).toBe(3)
    expect(migrated.groups).toHaveLength(1)
    expect(migrated.groups[0].templateId).toBe('standard')
    expect(migrated.groups[0].minBlocks).toBe(2)
    expect(migrated.groups[0].maxBlocks).toBe(5)
    expect(migrated.groups[0].loop).toEqual({
      enabled: true,
      collection: 'signers'
    })
    expect(migrated.groups[0].fields).toEqual({ name: 'name' })
  })

  it('leaves a config that has no signature settings at all with no groups', () => {
    expect(normalizeSignatureConfig({ columns: 2 }).groups).toEqual([])
  })

  it('is idempotent, so re-reading a migrated config does not re-migrate it', () => {
    const once = normalizeSignatureConfig({
      templateId: 'standard',
      minBlocks: 2
    } as never)

    expect(normalizeSignatureConfig(once).groups).toHaveLength(1)
    expect(normalizeSignatureConfig(once).groups[0].id).toBe(once.groups[0].id)
  })
})

describe('editor shows the minimum, Preview grows on data', () => {
  const bound = (patch: Partial<SignatureGroupConfig> = {}) =>
    normalizeSignatureConfig({
      groups: [
        {
          ...defaultSignatureGroup('BORROWER'),
          templateId: 'standard',
          loop: { enabled: true, collection: 'signers' },
          fields: { name: 'name' },
          ...patch
        }
      ]
    })

  /** What the canvas passes: no growth, whatever the data says. */
  const inEditor = (config: ReturnType<typeof bound>) =>
    signatureGroupPlans(config, () => 0)

  /** What Preview passes: items that actually carry a value. */
  const inPreview = (config: ReturnType<typeof bound>) =>
    signatureGroupPlans(config, (group) =>
      signatureDataItems(group, Object.values(group.fields).filter(Boolean) as string[])
    )

  it('renders exactly the minimum on the canvas, never the maximum', () => {
    // The collection has 4 samples and the cap is 3 — the canvas still shows
    // the one block the author designed.
    const config = bound({ minBlocks: 1, maxBlocks: 3 })

    expect(inEditor(config)[0].count).toBe(1)
  })

  it('grows in Preview to the items that have a value', () => {
    const config = bound({ minBlocks: 1, maxBlocks: 3 })

    expect(inPreview(config)[0].count).toBe(3)
  })

  it('caps Preview growth at the maximum', () => {
    const config = bound({ minBlocks: 1, maxBlocks: 2 })

    expect(inPreview(config)[0].count).toBe(2)
  })

  it('stays at the minimum in Preview when nothing is bound', () => {
    // "Bind a variable and the extra blocks appear" — so no binding, no
    // growth, even though the collection has samples.
    const config = bound({ minBlocks: 1, fields: {} })

    expect(inPreview(config)[0].count).toBe(1)
  })

  it('leaves a static group identical in both', () => {
    const config = normalizeSignatureConfig({
      groups: [
        {
          ...defaultSignatureGroup('WITNESS'),
          templateId: 'standard',
          minBlocks: 2
        }
      ]
    })

    expect(inEditor(config)[0].count).toBe(2)
    expect(inPreview(config)[0].count).toBe(2)
  })

  it('reports no data behind the canvas blocks, so they render blank', () => {
    expect(inEditor(bound({ minBlocks: 2 }))[0].dataItems).toBe(0)
  })
})

describe('signatureDataItems', () => {
  const group = (patch: Partial<SignatureGroupConfig> = {}) =>
    normalizeSignatureConfig({
      groups: [
        {
          ...defaultSignatureGroup('BORROWER'),
          loop: { enabled: true, collection: 'signers' },
          fields: { name: 'name' },
          ...patch
        }
      ]
    }).groups[0]

  it('counts the items that carry a value', () => {
    expect(signatureDataItems(group(), ['name'])).toBe(4)
  })

  it('is zero when the group does not loop', () => {
    expect(
      signatureDataItems(group({ loop: { enabled: false, collection: '' } }), [
        'name'
      ])
    ).toBe(0)
  })

  it('is zero when looping is on but unbound', () => {
    expect(
      signatureDataItems(
        group({ loop: { enabled: true, collection: '' } }),
        ['name']
      )
    ).toBe(0)
  })

  it('is zero when no path names a field of the collection', () => {
    // Nothing is being read, so there is no value to grow on.
    expect(signatureDataItems(group(), ['customer.name'])).toBe(0)
  })

  it('is zero for a collection that is not in the catalog', () => {
    expect(
      signatureDataItems(
        group({ loop: { enabled: true, collection: 'nope' } }),
        ['name']
      )
    ).toBe(0)
  })

  it('stops at the first item with nothing in it', () => {
    setCollectionCatalog([
      {
        path: 'signers',
        label: 'Signers',
        sampleCount: 4,
        fields: [{ path: 'name', label: 'Name', samples: ['A', 'B', '', 'D'] }]
      }
    ])

    // Counting the non-empty ones instead would slide "D" into the third
    // signatory's slot.
    expect(signatureDataItems(group(), ['name'])).toBe(2)
  })

  it('grows on any one of the paths the group reads', () => {
    setCollectionCatalog([
      {
        path: 'signers',
        label: 'Signers',
        sampleCount: 2,
        fields: [
          { path: 'name', label: 'Name', samples: ['', ''] },
          { path: 'role', label: 'Role', samples: ['R1', 'R2'] }
        ]
      }
    ])

    expect(signatureDataItems(group(), ['name', 'role'])).toBe(2)
  })
})

describe('grid layout', () => {
  it('fills one row when the count matches the columns', () => {
    expect(signatureRowCount(3, 3)).toBe(1)
  })

  it('wraps to a second row at column count + 1', () => {
    expect(signatureRowCount(4, 3)).toBe(2)
  })

  it.each([
    [1, 6],
    [2, 3],
    [3, 2],
    [4, 2]
  ])('lays %i columns of 6 blocks into %i rows', (columns, rows) => {
    expect(signatureRowCount(6, columns)).toBe(rows)
  })

  it('needs no rows for no blocks', () => {
    expect(signatureRowCount(0, 3)).toBe(0)
  })

  it('gives a single column the full width', () => {
    expect(signatureBlockWidth(1, 24)).toBe('100%')
  })

  it('subtracts the gaps between columns so blocks stay inside the box', () => {
    // 3 columns have 2 gaps between them, not 3.
    expect(signatureBlockWidth(3, 24)).toBe('calc((100% - 48px) / 3)')
  })
})

describe('template registry', () => {
  it('lists exactly what has been registered — the package ships none', () => {
    const templates = getSignatureTemplates()
    expect(templates.map((t) => t.id).sort()).toEqual(['approval', 'standard'])
    templates.forEach((t) => {
      expect(t.id).toBeTruthy()
      expect(t.name).toBeTruthy()
      expect(t.rows.length).toBeGreaterThan(0)
    })
  })

  it('resolves nothing for an unset or unknown id', () => {
    expect(findSignatureTemplate(undefined)).toBeNull()
    expect(findSignatureTemplate('')).toBeNull()
    expect(findSignatureTemplate('gone')).toBeNull()
  })

  it('reports the fields a template actually renders', () => {
    const fields = templateFields(STANDARD)
    expect(fields).toContain('name')
    expect(fields).toContain('role')
  })

  it('accepts a host-registered template', () => {
    registerSignatureTemplate({
      id: 'test-custom',
      name: 'Custom',
      description: 'Added by a host',
      rows: [{ kind: 'rule' }, { kind: 'field', field: 'name' }]
    })

    expect(getSignatureTemplates().some((t) => t.id === 'test-custom')).toBe(true)
    expect(findSignatureTemplate('test-custom')?.name).toBe('Custom')
  })

  it('all templates consume the same logical inputs', () => {
    // The data model stays constant; only the arrangement differs.
    const allowed = ['name', 'role', 'title', 'date', 'signature']
    getSignatureTemplates().forEach((t) => {
      templateFields(t).forEach((f) => expect(allowed).toContain(f))
    })
  })
})

describe('changing template preserves configuration', () => {
  it('keeps grid, counts, loop binding and field bindings', () => {
    const before = normalizeSignatureConfig({
      columns: 3,
      gap: 30,
      groups: [
        {
          ...defaultSignatureGroup('BORROWER'),
          templateId: 'standard',
          minBlocks: 2,
          maxBlocks: 5,
          loop: { enabled: true, collection: 'signers' },
          fields: { name: 'name', role: 'role' }
        }
      ]
    })

    // What the panel does on a template change: only that group's templateId
    // is rewritten.
    const after = normalizeSignatureConfig({
      ...before,
      groups: [{ ...before.groups[0], templateId: 'approval' }]
    })

    expect(after.groups[0].templateId).toBe('approval')
    expect(after.columns).toBe(3)
    expect(after.gap).toBe(30)
    expect(after.groups[0].id).toBe(before.groups[0].id)
    expect(after.groups[0].label).toBe('BORROWER')
    expect(after.groups[0].minBlocks).toBe(2)
    expect(after.groups[0].maxBlocks).toBe(5)
    expect(after.groups[0].loop).toEqual({
      enabled: true,
      collection: 'signers'
    })
    expect(after.groups[0].fields).toEqual({ name: 'name', role: 'role' })
  })

  it('leaves the OTHER groups untouched', () => {
    const before = normalizeSignatureConfig({
      columns: 3,
      groups: [
        { ...defaultSignatureGroup('BORROWER'), templateId: 'standard' },
        { ...defaultSignatureGroup('COBORROWER'), templateId: 'approval' }
      ]
    })

    const after = normalizeSignatureConfig({
      ...before,
      groups: [{ ...before.groups[0], templateId: 'approval' }, before.groups[1]]
    })

    expect(after.groups[1]).toEqual(before.groups[1])
  })
})

describe('persistence', () => {
  it('survives a JSON round trip', () => {
    const el = createElement('signature') as SignatureElement
    el.content = normalizeSignatureConfig({
      columns: 3,
      groups: [
        {
          ...defaultSignatureGroup('BORROWER'),
          templateId: 'approval',
          minBlocks: 1,
          maxBlocks: 6,
          loop: { enabled: true, collection: 'signers' },
          fields: { name: 'name' }
        },
        { ...defaultSignatureGroup('COBORROWER'), templateId: 'standard' }
      ]
    })

    const restored = JSON.parse(JSON.stringify(el)) as SignatureElement
    expect(restored.content).toEqual(el.content)
    expect(normalizeSignatureConfig(restored.content)).toEqual(el.content)
  })
})

describe('export', () => {
  const templateWith = (el: SignatureElement): AgreementTemplate => {
    const template = createEmptyTemplate()
    template.pages = [{ ...createEmptyPage(), elements: [el] }]
    return template
  }

  const signatureElement = (content: SignatureBlockConfig): SignatureElement => {
    const el = createElement('signature') as SignatureElement
    el.content = content
    return el
  }

  it('exports a static block inline, with no variable paths in the HTML', () => {
    const { html } = exportTemplateToHtml(
      templateWith(
        signatureElement(
          config({ minBlocks: 2, fields: { name: 'customer.name' } })
        )
      )
    )

    expect(html).toContain('data-element-type="signature"')
    // The whole point of the placeholder architecture.
    expect(html).not.toContain('customer.name')
  })

  it('exports a looping block as one token defined in the manifest', () => {
    const { html, manifest } = exportTemplateToHtml(
      templateWith(
        signatureElement(
          normalizeSignatureConfig({
            columns: 3,
            groups: [
              {
                ...defaultSignatureGroup('BORROWER'),
                templateId: 'approval',
                maxBlocks: 4,
                loop: { enabled: true, collection: 'signers' },
                fields: { name: 'name', role: 'role' }
              }
            ]
          })
        )
      )
    )

    const entry = Object.entries(manifest.elements).find(
      ([, value]) => value.kind === 'signatureBlock'
    )
    expect(entry).toBeDefined()

    const [token, definition] = entry as [string, (typeof manifest.elements)[string]]
    expect(html).toContain(`{{${token}}}`)
    // Configuration the backend needs to expand it with real signatories.
    expect(definition.config.templateId).toBe('approval')
    expect(definition.config.collection).toBe('signers')
    expect(definition.config.columns).toBe(3)
    expect(definition.config.maxBlocks).toBe(4)
    expect(definition.config.itemHtml).toBeTruthy()
    expect(definition.config.fields).toEqual(['name', 'role'])
  })

  it('exports every group into ONE grid container', () => {
    const { html } = exportTemplateToHtml(
      templateWith(
        signatureElement(
          normalizeSignatureConfig({
            columns: 3,
            groups: [
              {
                ...defaultSignatureGroup('BORROWER'),
                templateId: 'standard',
                minBlocks: 2
              },
              {
                ...defaultSignatureGroup('COBORROWER'),
                templateId: 'standard',
                minBlocks: 2
              }
            ]
          })
        )
      )
    )

    // Four sibling blocks in one flex container: with three columns the
    // co-borrower carries on into the free cell rather than starting a row.
    expect(html.match(/class="signature-block"/g)).toHaveLength(4)
    expect(html.match(/flex-wrap:wrap/g)).toHaveLength(1)
  })

  it('gives each looping group its own manifest entry', () => {
    const { manifest } = exportTemplateToHtml(
      templateWith(
        signatureElement(
          normalizeSignatureConfig({
            columns: 3,
            groups: [
              {
                ...defaultSignatureGroup('BORROWER'),
                templateId: 'standard',
                minBlocks: 1,
                maxBlocks: 2,
                loop: { enabled: true, collection: 'signers' },
                fields: { name: 'name' }
              },
              {
                ...defaultSignatureGroup('COBORROWER'),
                templateId: 'standard',
                minBlocks: 1,
                maxBlocks: 3,
                loop: { enabled: true, collection: 'signers' },
                fields: { name: 'name' }
              }
            ]
          })
        )
      )
    )

    const entries = Object.values(manifest.elements).filter(
      (e) => e.kind === 'signatureBlock'
    )

    expect(entries).toHaveLength(2)
    expect(entries.map((e) => e.config.label)).toEqual([
      'BORROWER',
      'COBORROWER'
    ])
    // Each carries ITS OWN bounds — the backend expands them independently.
    expect(entries.map((e) => e.config.maxBlocks)).toEqual([2, 3])
    // Both belong to the same element, and therefore the same grid.
    expect(new Set(entries.map((e) => e.elementId)).size).toBe(1)
  })

  it('mixes a static group and a looping one in the same grid', () => {
    const { html, manifest } = exportTemplateToHtml(
      templateWith(
        signatureElement(
          normalizeSignatureConfig({
            columns: 2,
            groups: [
              {
                ...defaultSignatureGroup('BORROWER'),
                templateId: 'standard',
                minBlocks: 2
              },
              {
                ...defaultSignatureGroup('WITNESS'),
                templateId: 'standard',
                loop: { enabled: true, collection: 'signers' },
                fields: { name: 'name' }
              }
            ]
          })
        )
      )
    )

    const entries = Object.values(manifest.elements).filter(
      (e) => e.kind === 'signatureBlock'
    )

    // The static group is inline HTML; only the bound one needs a token.
    expect(entries).toHaveLength(1)
    expect(entries[0].config.label).toBe('WITNESS')
    expect(html.match(/class="signature-block"/g)).toHaveLength(2)
  })

  it('resolves the group label into the exported blocks', () => {
    registerSignatureTemplate({
      id: 'titled',
      name: 'Titled',
      description: '',
      rows: [
        { kind: 'text', runs: [{ text: '{{label}} {{index}}' }] },
        { kind: 'rule' }
      ]
    })

    const { html } = exportTemplateToHtml(
      templateWith(
        signatureElement(
          normalizeSignatureConfig({
            columns: 2,
            groups: [
              {
                ...defaultSignatureGroup('BORROWER'),
                templateId: 'titled',
                minBlocks: 2
              }
            ]
          })
        )
      )
    )

    expect(html).toContain('BORROWER 1')
    expect(html).toContain('BORROWER 2')
  })

  it('omits a hidden group entirely', () => {
    const { html } = exportTemplateToHtml(
      templateWith(
        signatureElement(
          normalizeSignatureConfig({
            columns: 2,
            groups: [
              {
                ...defaultSignatureGroup('BORROWER'),
                templateId: 'standard',
                minBlocks: 2,
                hidden: true
              },
              {
                ...defaultSignatureGroup('COBORROWER'),
                templateId: 'standard',
                minBlocks: 1
              }
            ]
          })
        )
      )
    )

    expect(html.match(/class="signature-block"/g)).toHaveLength(1)
  })

  it('keeps every HTML token defined in the manifest', () => {
    // The export engine's standing contract, restated for this element.
    const { html, manifest } = exportTemplateToHtml(
      templateWith(
        signatureElement(
          config({
            minBlocks: 2,
            fields: { name: 'customer.name', date: 'agreement.date' }
          })
        )
      )
    )

    const tokens = [...html.matchAll(/\{\{([A-Z0-9_]+)\}\}/g)].map((m) => m[1])
    tokens.forEach((token) => {
      const defined =
        manifest.variables[token] ||
        manifest.elements[token] ||
        manifest.rules[token]
      expect(defined, `token ${token} has no manifest definition`).toBeTruthy()
    })
  })
})
