/**
 * Custom signature templates: the model the Template Builder edits, the
 * registry it saves into, and what the rest of the editor then does with it.
 *
 * The builder's React shell is not covered here (no DOM testing library in
 * this package). What IS covered is everything the shell delegates to: every
 * structural edit, validation, the three registry tiers, value resolution in
 * and out of a loop, persistence and the exported HTML. Those are the parts
 * that can silently corrupt a document.
 */
import { beforeEach, describe, expect, it } from 'vitest'

import { setCollectionCatalog } from '../src/models/collections'
import { setCustomVariables } from '../src/models/customVariables'
import { createElement } from '../src/models/elementFactory'
import {
  createSignatureTemplateDraft,
  duplicateSignatureTemplate,
  findSignatureTemplate,
  flattenSignatureRows,
  getSignatureTemplates,
  normalizeSignatureTemplate,
  registerSignatureTemplate,
  registerSignatureTemplates,
  setDocumentSignatureTemplates,
  signatureTemplateSource,
  signatureTemplateTokens,
  templateFields,
  uniqueSignatureTemplateId,
  validateSignatureTemplate
} from '../src/models/signatureTemplates'
import { setVariableCatalog } from '../src/models/variables'
import { useEditorStore } from '../src/store/editorStore'
import {
  AgreementTemplate,
  SignatureElement,
  SignatureGroupConfig,
  SignatureRow,
  SignatureTemplateDefinition
} from '../src/types/template.types'
import { canGrowInPreview } from '../src/hooks/usePreviewFlow'
import { exportTemplateToHtml } from '../src/utils/htmlExport'
import { migrateTemplate } from '../src/utils/persistence'
import {
  duplicateRow,
  insertIntoColumn,
  insertRow,
  moveRow,
  newColumnsRow,
  newDividerRow,
  newSpacerRow,
  newTextRow,
  newVariableRow,
  patchRow,
  removeRow,
  reorderRow,
  rowAt,
  rowLabel,
  samePath
} from '../src/utils/signatureBuilder'
import {
  cssText,
  dividerCss,
  resolveSignatureRunText,
  signatureTokenValue,
  textRowCss
} from '../src/utils/signatureRows'
import {
  defaultSignatureGroup,
  normalizeSignatureConfig
} from '../src/utils/signatureLayout'
import {
  isDuplicateShortcut,
  isRedoShortcut,
  isUndoShortcut,
  isVariablePickerShortcut
} from '../src/utils/variableShortcut'
import { createEmptyPage, createEmptyTemplate } from '../src/utils/templateUtils'

/* ------------------------------------------------------------------ */
/* Fixtures                                                             */
/* ------------------------------------------------------------------ */

const custom = (
  patch: Partial<SignatureTemplateDefinition> = {}
): SignatureTemplateDefinition =>
  normalizeSignatureTemplate({
    id: 'director-signature',
    name: 'Director Signature',
    description: 'Signature layout for directors',
    rows: [
      { kind: 'divider', line: 'solid', thickness: 1 },
      { kind: 'text', runs: [{ text: '{{signer.name}}' }] },
      { kind: 'text', runs: [{ text: 'Role: ' }, { text: '{{signer.role}}' }] }
    ],
    ...patch
  })

/** A signature element with ONE group, patched at the group level. */
const signatureElement = (
  patch: Partial<SignatureGroupConfig> = {}
): SignatureElement => {
  const el = createElement('signature') as SignatureElement
  el.content = normalizeSignatureConfig({
    ...el.content,
    groups: [{ ...defaultSignatureGroup('SIGNATORY'), ...patch }]
  })
  return el
}

/** That group's layout id, after whatever the store did to it. */
const templateIdOf = (el: SignatureElement): string =>
  el.content.groups[0].templateId

const templateWith = (elements: SignatureElement[]): AgreementTemplate => {
  const template = createEmptyTemplate()
  template.pages = [{ ...createEmptyPage(), elements }]
  return template
}

beforeEach(() => {
  setDocumentSignatureTemplates([])
  setCustomVariables([])
  setCollectionCatalog([
    {
      path: 'signers',
      label: 'Signers',
      sampleCount: 3,
      fields: [
        { path: 'name', label: 'Name', samples: ['John', 'Jane', 'Michael'] },
        {
          path: 'role',
          label: 'Role',
          samples: ['Director', 'Manager', 'Witness']
        }
      ]
    }
  ])
  setVariableCatalog([
    {
      name: 'Signer',
      variables: [
        { path: 'signer.name', label: 'Signer Name', sample: 'Ada Lovelace' },
        { path: 'signer.role', label: 'Signer Role', sample: 'Director' }
      ]
    }
  ])
})

/* ------------------------------------------------------------------ */

describe('template creation', () => {
  it('starts a draft with no id, so saving assigns one', () => {
    const draft = createSignatureTemplateDraft()

    expect(draft.id).toBe('')
    expect(draft.rows.length).toBeGreaterThan(0)
  })

  it('creates a template out of text lines', () => {
    const rows = insertRow(
      insertRow([], null, newTextRow('Authorized Signature')).rows,
      [0],
      newTextRow('Signed By')
    ).rows

    expect(rows).toHaveLength(2)
    expect(rowLabel(rows[0])).toBe('Authorized Signature')
    expect(rowLabel(rows[1])).toBe('Signed By')
  })

  it('derives a readable id from the name', () => {
    expect(uniqueSignatureTemplateId('Director Signature', [])).toBe(
      'director-signature'
    )
  })

  it('never collides with an existing id', () => {
    const taken = ['director-signature', 'director-signature-2']

    expect(uniqueSignatureTemplateId('Director Signature', taken)).toBe(
      'director-signature-3'
    )
  })

  it('falls back to a usable id when the name has no letters', () => {
    expect(uniqueSignatureTemplateId('!!!', [])).toBe('signature-template')
  })
})

describe('variables inside a template', () => {
  it('inserts a variable as a structured token, not loose text', () => {
    const row = newVariableRow('signer.name')

    expect(row.kind).toBe('text')
    expect(row.runs[0].text).toBe('{{signer.name}}')
  })

  it('keeps the token atomic through a JSON round trip', () => {
    const definition = custom()
    const restored = normalizeSignatureTemplate(
      JSON.parse(JSON.stringify(definition))
    )

    expect(signatureTemplateTokens(restored)).toEqual([
      'signer.name',
      'signer.role'
    ])
  })

  it('reports referenced paths in first-use order, without duplicates', () => {
    const definition = custom({
      rows: [
        { kind: 'text', runs: [{ text: '{{b}} {{a}}' }] },
        { kind: 'text', runs: [{ text: '{{a}}' }] }
      ]
    })

    expect(signatureTemplateTokens(definition)).toEqual(['b', 'a'])
  })

  it('finds tokens inside a columns row too', () => {
    const definition = custom({
      rows: [
        {
          kind: 'row',
          columns: [[newVariableRow('left.name')], [newVariableRow('right.name')]]
        }
      ]
    })

    expect(signatureTemplateTokens(definition)).toEqual([
      'left.name',
      'right.name'
    ])
  })

  it('offers no bindable slots for a token-based template', () => {
    // Slots and inline tokens are alternative ways to reference data; a
    // builder template uses tokens, so the panel shows no binding rows.
    expect(templateFields(custom())).toEqual([])
  })
})

describe('variable picker shortcut', () => {
  it('opens on Ctrl+/', () => {
    expect(isVariablePickerShortcut({ key: '/', ctrlKey: true })).toBe(true)
  })

  it('opens on Cmd+/ for macOS', () => {
    expect(isVariablePickerShortcut({ key: '/', metaKey: true })).toBe(true)
  })

  it('ignores a bare slash, which types a character', () => {
    expect(isVariablePickerShortcut({ key: '/' })).toBe(false)
  })

  it('ignores other modified keys', () => {
    expect(isVariablePickerShortcut({ key: 'k', ctrlKey: true })).toBe(false)
  })

  it('recognises duplicate and history chords', () => {
    expect(isDuplicateShortcut({ key: 'd', metaKey: true })).toBe(true)
    expect(isUndoShortcut({ key: 'z', ctrlKey: true })).toBe(true)
    expect(isUndoShortcut({ key: 'z', ctrlKey: true, shiftKey: true })).toBe(
      false
    )
    expect(isRedoShortcut({ key: 'z', ctrlKey: true, shiftKey: true })).toBe(
      true
    )
    expect(isRedoShortcut({ key: 'y', ctrlKey: true })).toBe(true)
  })
})

describe('dividers', () => {
  it('defaults to a solid full-width line', () => {
    const row = newDividerRow()

    expect(row.line).toBe('solid')
    expect(row.width).toBe(100)
  })

  it.each(['solid', 'dashed', 'dotted', 'double'] as const)(
    'renders a %s line',
    (line) => {
      const css = dividerCss({ kind: 'divider', line })

      expect(css.borderBottomStyle).toBe(line)
    }
  )

  it('falls back to solid for an unknown line style', () => {
    const definition = normalizeSignatureTemplate({
      id: 'x',
      name: 'x',
      description: '',
      rows: [{ kind: 'divider', line: 'squiggly' } as unknown as SignatureRow]
    })
    const row = definition.rows[0]

    expect(row.kind === 'divider' && row.line).toBe('solid')
  })

  it('applies thickness, colour and width', () => {
    const css = dividerCss({
      kind: 'divider',
      line: 'dotted',
      thickness: 2,
      color: '#ff0000',
      width: 60
    })

    expect(css.borderBottomWidth).toBe('2px')
    expect(css.borderBottomColor).toBe('#ff0000')
    expect(css.width).toBe('60%')
  })

  it('centres by pushing both margins', () => {
    const css = dividerCss({ kind: 'divider', align: 'center' })

    expect(css.marginLeft).toBe('auto')
    expect(css.marginRight).toBe('auto')
  })

  it('serialises to the same declarations for the exported HTML', () => {
    const row: SignatureRow = { kind: 'divider', line: 'dashed', thickness: 3 }

    expect(cssText(dividerCss(row))).toContain('border-bottom-style:dashed')
    expect(cssText(dividerCss(row))).toContain('border-bottom-width:3px')
  })

  it('keeps several independent lines', () => {
    let rows: SignatureRow[] = []
    rows = insertRow(rows, null, newDividerRow()).rows
    rows = insertRow(rows, [0], newDividerRow()).rows
    rows = patchRow(rows, [1], { line: 'dotted' })

    expect(rows).toHaveLength(2)
    expect(rows[0].kind === 'divider' && rows[0].line).toBe('solid')
    expect(rows[1].kind === 'divider' && rows[1].line).toBe('dotted')
  })
})

describe('block operations', () => {
  const base = (): SignatureRow[] => [
    newTextRow('Name'),
    newTextRow('Role'),
    newDividerRow(),
    newTextRow('Date')
  ]

  it('appends when nothing is selected', () => {
    const result = insertRow(base(), null, newSpacerRow())

    expect(result.rows).toHaveLength(5)
    expect(result.path).toEqual([4])
  })

  it('inserts directly after the selection', () => {
    const result = insertRow(base(), [1], newSpacerRow())

    expect(result.rows[2].kind).toBe('spacer')
    expect(result.path).toEqual([2])
  })

  it('moves a row down and follows it with the selection', () => {
    const result = moveRow(base(), [3], -1)

    expect(result.rows.map(rowLabel)).toEqual([
      'Name',
      'Role',
      'Date',
      'solid line'
    ])
    expect(result.path).toEqual([2])
  })

  it('refuses to move past the start', () => {
    const result = moveRow(base(), [0], -1)

    expect(result.rows.map(rowLabel)).toEqual(base().map(rowLabel))
  })

  it('drops a dragged row at the target index', () => {
    const result = reorderRow(base(), [3], 1)

    expect(result.rows.map(rowLabel)).toEqual([
      'Name',
      'Date',
      'Role',
      'solid line'
    ])
    expect(result.path).toEqual([1])
  })

  it('duplicates a row right after itself', () => {
    const result = duplicateRow(base(), [0])

    expect(result.rows).toHaveLength(5)
    expect(rowLabel(result.rows[1])).toBe('Name')
    expect(result.path).toEqual([1])
  })

  it('duplicates deeply, so editing the copy leaves the original alone', () => {
    const result = duplicateRow(base(), [0])
    const patched = patchRow(result.rows, [1], { style: { bold: true } })
    const first = patched[0]
    const second = patched[1]

    expect(first.kind === 'text' && first.style?.bold).toBeUndefined()
    expect(second.kind === 'text' && second.style?.bold).toBe(true)
  })

  it('removes a row and selects the next one', () => {
    const result = removeRow(base(), [1])

    expect(result.rows.map(rowLabel)).toEqual(['Name', 'solid line', 'Date'])
    expect(result.path).toEqual([1])
  })

  it('selects the previous row when the last one is removed', () => {
    const result = removeRow(base(), [3])

    expect(result.path).toEqual([2])
  })

  it('clears the selection when the last row goes', () => {
    const result = removeRow([newTextRow('only')], [0])

    expect(result.rows).toHaveLength(0)
    expect(result.path).toBeNull()
  })

  it('leaves the list untouched for an out-of-range path', () => {
    const rows = base()

    expect(removeRow(rows, [9]).rows).toBe(rows)
  })
})

describe('columns', () => {
  it('creates two columns with content in each', () => {
    const row = newColumnsRow()

    expect(row.kind === 'row' && row.columns).toHaveLength(2)
  })

  it('addresses a line inside a column by path', () => {
    const rows = [newColumnsRow()]
    const inner = rowAt(rows, [0, 1, 0])

    expect(inner && rowLabel(inner)).toBe('Right')
  })

  it('adds a line into one column only', () => {
    const result = insertIntoColumn([newColumnsRow()], 0, 0, newDividerRow())
    const parent = result.rows[0]

    expect(parent.kind === 'row' && parent.columns[0]).toHaveLength(2)
    expect(parent.kind === 'row' && parent.columns[1]).toHaveLength(1)
    expect(result.path).toEqual([0, 0, 1])
  })

  it('reorders within a column without touching its sibling', () => {
    const rows = insertIntoColumn(
      [newColumnsRow()],
      0,
      0,
      newTextRow('Second')
    ).rows
    const result = moveRow(rows, [0, 0, 1], -1)
    const parent = result.rows[0]

    expect(
      parent.kind === 'row' && parent.columns[0].map(rowLabel)
    ).toEqual(['Second', 'Left'])
    expect(
      parent.kind === 'row' && parent.columns[1].map(rowLabel)
    ).toEqual(['Right'])
  })

  it('flattens nested rows for introspection', () => {
    expect(flattenSignatureRows([newColumnsRow()]).length).toBeGreaterThan(1)
  })

  it('drops a grid nested inside a grid rather than rendering it wrong', () => {
    const definition = normalizeSignatureTemplate({
      id: 'x',
      name: 'x',
      description: '',
      rows: [
        {
          kind: 'row',
          columns: [[newColumnsRow(), newTextRow('kept')]]
        } as SignatureRow
      ]
    })
    const parent = definition.rows[0]

    expect(parent.kind === 'row' && parent.columns[0].map(rowLabel)).toEqual([
      'kept'
    ])
  })
})

describe('styling', () => {
  it('applies bold, size and colour to a line', () => {
    const rows = patchRow([newTextRow('Name')], [0], {
      style: { bold: true, fontSize: 18, color: '#112233' }
    })
    const row = rows[0]
    const css = textRowCss(row.kind === 'text' ? row.style : undefined)

    expect(css.fontWeight).toBe('700')
    expect(css.fontSize).toBe('18px')
    expect(css.color).toBe('#112233')
  })

  it('leaves unset properties out, so the element style shows through', () => {
    expect(cssText(textRowCss({ bold: true }))).toBe('font-weight:700')
  })

  it('supports alignment, line height, letter spacing and spacing', () => {
    const css = textRowCss({
      align: 'center',
      lineHeight: 1.6,
      letterSpacing: 2,
      spaceAbove: 6,
      spaceBelow: 10
    })

    expect(css.textAlign).toBe('center')
    expect(css.lineHeight).toBe('1.6')
    expect(css.letterSpacing).toBe('2px')
    expect(css.marginTop).toBe('6px')
    expect(css.marginBottom).toBe('10px')
  })

  it.each(['uppercase', 'lowercase', 'capitalize'] as const)(
    'prints the line as %s without touching the data',
    (textTransform) => {
      const rows = patchRow([newVariableRow('signer.name')], [0], {
        style: { textTransform }
      })
      const row = rows[0]

      expect(textRowCss(row.kind === 'text' ? row.style : undefined)
        .textTransform).toBe(textTransform)
      // The token itself is untouched — case is presentation, so the manifest
      // and the backend still see the real value.
      expect(row.kind === 'text' && row.runs[0].text).toBe('{{signer.name}}')
    }
  )

  it('carries the case into the exported declarations', () => {
    expect(cssText(textRowCss({ textTransform: 'uppercase' }))).toBe(
      'text-transform:uppercase'
    )
  })

  it('ignores a case value it does not recognise', () => {
    const definition = normalizeSignatureTemplate({
      id: 'x',
      name: 'x',
      description: '',
      rows: [
        {
          kind: 'text',
          runs: [{ text: 'a' }],
          style: { textTransform: 'shout' }
        } as unknown as SignatureRow
      ]
    })
    const row = definition.rows[0]

    expect(row.kind === 'text' && row.style?.textTransform).toBeUndefined()
  })

  it('refuses a style value that could break out of the CSS attribute', () => {
    // These definitions round-trip through the HOST's storage, so a colour
    // arriving from there is untrusted and ends up inside style="…".
    const definition = normalizeSignatureTemplate({
      id: 'x',
      name: 'x',
      description: '',
      rows: [
        {
          kind: 'text',
          runs: [{ text: 'a' }],
          style: { color: 'red;background:url(http://x)' }
        } as unknown as SignatureRow,
        {
          kind: 'divider',
          color: 'blue" onload="x'
        } as unknown as SignatureRow
      ]
    })
    const text = definition.rows[0]
    const divider = definition.rows[1]

    expect(text.kind === 'text' && text.style?.color).toBeUndefined()
    expect(divider.kind === 'divider' && divider.color).toBeUndefined()
  })

  it('styles a variable line exactly like a text line', () => {
    const rows = patchRow([newVariableRow('signer.name')], [0], {
      style: { bold: true }
    })
    const row = rows[0]

    expect(row.kind === 'text' && row.style?.bold).toBe(true)
    expect(row.kind === 'text' && row.runs[0].text).toBe('{{signer.name}}')
  })
})

describe('validation', () => {
  it('refuses an unnamed template', () => {
    // Not built through `custom()`: the normaliser substitutes a placeholder
    // name when REPAIRING stored data, and the builder deliberately keeps the
    // raw name so validation can still see that it is empty.
    const result = validateSignatureTemplate({ ...custom(), name: '  ' })

    expect(result.errors).toContain('Give the template a name.')
  })

  it('refuses a template with no lines', () => {
    const result = validateSignatureTemplate(custom({ rows: [] }))

    expect(result.errors.length).toBeGreaterThan(0)
  })

  it('refuses a duplicate name', () => {
    const result = validateSignatureTemplate(custom(), {
      takenNames: ['director signature']
    })

    expect(result.errors.length).toBe(1)
  })

  it('accepts a valid template', () => {
    expect(validateSignatureTemplate(custom()).errors).toEqual([])
  })

  it('warns about an unknown variable without blocking the save', () => {
    const result = validateSignatureTemplate(
      custom({ rows: [newVariableRow('nope.missing')] }),
      { knownPaths: ['signer.name'] }
    )

    expect(result.errors).toEqual([])
    expect(result.warnings.length).toBe(1)
  })

  it('says nothing about variables when no catalog is installed', () => {
    const result = validateSignatureTemplate(
      custom({ rows: [newVariableRow('anything')] }),
      { knownPaths: [] }
    )

    expect(result.warnings).toEqual([])
  })

  it('warns when the template would render only blank space', () => {
    const result = validateSignatureTemplate(custom({ rows: [newSpacerRow()] }))

    expect(result.warnings.length).toBe(1)
  })
})

describe('malformed templates', () => {
  it('survives a definition with no rows at all', () => {
    const definition = normalizeSignatureTemplate(
      undefined as unknown as SignatureTemplateDefinition
    )

    expect(definition.rows).toEqual([])
    expect(definition.name).toBeTruthy()
  })

  it('drops an unknown row kind instead of failing', () => {
    const definition = normalizeSignatureTemplate({
      id: 'x',
      name: 'x',
      description: '',
      rows: [
        { kind: 'hologram' } as unknown as SignatureRow,
        newTextRow('kept')
      ]
    })

    expect(definition.rows.map(rowLabel)).toEqual(['kept'])
  })

  it('drops a field row naming a slot that does not exist', () => {
    const definition = normalizeSignatureTemplate({
      id: 'x',
      name: 'x',
      description: '',
      rows: [{ kind: 'field', field: 'fingerprint' } as unknown as SignatureRow]
    })

    expect(definition.rows).toEqual([])
  })

  it('repairs a text row whose runs were lost', () => {
    const definition = normalizeSignatureTemplate({
      id: 'x',
      name: 'x',
      description: '',
      rows: [{ kind: 'text' } as unknown as SignatureRow]
    })
    const row = definition.rows[0]

    expect(row.kind === 'text' && row.runs).toEqual([{ text: '' }])
  })

  it('clamps a nonsensical divider width', () => {
    const definition = normalizeSignatureTemplate({
      id: 'x',
      name: 'x',
      description: '',
      rows: [{ kind: 'divider', width: 4000 } as SignatureRow]
    })
    const row = definition.rows[0]

    expect(row.kind === 'divider' && row.width).toBe(100)
  })

  it('resolves nothing for an unknown id, rather than inventing a layout', () => {
    // Substituting some other form would put wording nobody chose into a
    // document that gets signed; the renderers draw a "no template" state.
    expect(findSignatureTemplate('does-not-exist')).toBeNull()
  })
})

describe('registry tiers', () => {
  it('lists a document template alongside host registrations', () => {
    registerSignatureTemplate({
      id: 'from-the-host',
      name: 'Host',
      description: '',
      rows: [newTextRow('h')]
    })
    setDocumentSignatureTemplates([custom()])
    const ids = getSignatureTemplates().map((t) => t.id)

    expect(ids).toContain('from-the-host')
    expect(ids).toContain('director-signature')
  })

  it('lists nothing at all until something is registered', () => {
    // The package ships no layouts, exactly as it ships no variables and no
    // collections.
    setDocumentSignatureTemplates([])

    expect(getSignatureTemplates().every((t) => t.id !== 'standard')).toBe(true)
  })

  it('reports which tier a template came from', () => {
    setDocumentSignatureTemplates([custom()])
    registerSignatureTemplates([
      { id: 'host-one', name: 'Host', description: '', rows: [newTextRow('h')] }
    ])

    expect(signatureTemplateSource('host-one')).toBe('host')
    expect(signatureTemplateSource('director-signature')).toBe('document')
    expect(signatureTemplateSource('nothing')).toBeNull()
  })

  it('lets a document template override a host id', () => {
    registerSignatureTemplate({
      id: 'shared',
      name: 'From the host',
      description: '',
      rows: [newTextRow('host')]
    })
    setDocumentSignatureTemplates([custom({ id: 'shared', name: 'Mine' })])

    expect(findSignatureTemplate('shared')?.name).toBe('Mine')
    // …and still lists it once.
    expect(
      getSignatureTemplates().filter((t) => t.id === 'shared')
    ).toHaveLength(1)
  })

  it('clears document templates when the document changes', () => {
    setDocumentSignatureTemplates([custom()])
    setDocumentSignatureTemplates(undefined)

    expect(signatureTemplateSource('director-signature')).toBeNull()
  })

  it('normalises whatever a host registers', () => {
    registerSignatureTemplate({
      id: 'host-two',
      name: 'Host Two',
      description: '',
      rows: [{ kind: 'nope' } as unknown as SignatureRow, newTextRow('ok')]
    })

    expect(findSignatureTemplate('host-two')?.rows.map(rowLabel)).toEqual([
      'ok'
    ])
  })

  it('duplicates a host template as a starting point under a new id', () => {
    const source = custom({ id: 'from-host', name: 'From host' })
    registerSignatureTemplate(source)

    const copy = duplicateSignatureTemplate(
      source,
      'From host copy',
      getSignatureTemplates().map((t) => t.id)
    )

    expect(copy.id).toBe('from-host-copy')
    expect(copy.rows).toEqual(source.rows)
    expect(copy.version).toBe(1)
  })
})

describe('saving through the store', () => {
  const load = (elements: SignatureElement[]) =>
    useEditorStore.getState().loadTemplate(templateWith(elements))

  it('adds the template to the document and makes it available', () => {
    load([])
    useEditorStore.getState().saveSignatureTemplate(custom())
    const stored = useEditorStore.getState().template.signatureTemplates

    expect(stored).toHaveLength(1)
    expect(stored?.[0].id).toBe('director-signature')
  })

  it('is one undo step for the whole build', () => {
    load([])
    const before = useEditorStore.getState().past.length
    useEditorStore.getState().saveSignatureTemplate(custom())

    expect(useEditorStore.getState().past.length).toBe(before + 1)

    useEditorStore.getState().undo()

    expect(
      useEditorStore.getState().template.signatureTemplates ?? []
    ).toHaveLength(0)
  })

  it('keeps the id and bumps the version when edited', () => {
    load([])
    useEditorStore.getState().saveSignatureTemplate(custom())
    useEditorStore
      .getState()
      .saveSignatureTemplate(custom({ name: 'Renamed' }))
    const stored = useEditorStore.getState().template.signatureTemplates ?? []

    expect(stored).toHaveLength(1)
    expect(stored[0].id).toBe('director-signature')
    expect(stored[0].name).toBe('Renamed')
    expect(stored[0].version).toBe(2)
  })

  it('is reusable by more than one signature block', () => {
    const a = signatureElement({ templateId: 'director-signature' })
    const b = signatureElement({ templateId: 'director-signature' })
    load([a, b])
    useEditorStore.getState().saveSignatureTemplate(custom())
    setDocumentSignatureTemplates(
      useEditorStore.getState().template.signatureTemplates
    )

    const elements = useEditorStore.getState().template.pages[0]
      .elements as SignatureElement[]

    expect(elements.map(templateIdOf)).toEqual([
      'director-signature',
      'director-signature'
    ])
    expect(findSignatureTemplate('director-signature')?.name).toBe(
      'Director Signature'
    )
  })

  it('edits follow every block that uses the template', () => {
    load([signatureElement({ templateId: 'director-signature' })])
    useEditorStore.getState().saveSignatureTemplate(custom())
    useEditorStore
      .getState()
      .saveSignatureTemplate(custom({ rows: [newTextRow('Changed')] }))
    setDocumentSignatureTemplates(
      useEditorStore.getState().template.signatureTemplates
    )

    expect(
      findSignatureTemplate('director-signature')?.rows.map(rowLabel)
    ).toEqual(['Changed'])
  })
})

describe('deleting a custom template', () => {
  const load = (elements: SignatureElement[]) =>
    useEditorStore.getState().loadTemplate(templateWith(elements))

  it('removes it from the document', () => {
    load([])
    useEditorStore.getState().saveSignatureTemplate(custom())
    useEditorStore.getState().removeSignatureTemplate('director-signature')

    expect(
      useEditorStore.getState().template.signatureTemplates ?? []
    ).toHaveLength(0)
  })

  it('leaves no block pointing at a template that is gone', () => {
    load([
      signatureElement({ templateId: 'director-signature' }),
      signatureElement({ templateId: 'director-signature' })
    ])
    useEditorStore.getState().saveSignatureTemplate(custom())
    useEditorStore.getState().removeSignatureTemplate('director-signature')

    const elements = useEditorStore.getState().template.pages[0]
      .elements as SignatureElement[]

    // Cleared, not swapped for another layout: a signature area must never
    // silently start printing wording nobody chose.
    expect(elements.every((el) => templateIdOf(el) === '')).toBe(true)
  })

  it('can reassign to a chosen template instead of the default', () => {
    load([signatureElement({ templateId: 'director-signature' })])
    useEditorStore.getState().saveSignatureTemplate(custom())
    useEditorStore
      .getState()
      .removeSignatureTemplate('director-signature', 'compact')

    const el = useEditorStore.getState().template.pages[0]
      .elements[0] as SignatureElement

    expect(templateIdOf(el)).toBe('compact')
  })

  it('leaves blocks on other templates alone', () => {
    load([signatureElement({ templateId: 'witness' })])
    useEditorStore.getState().saveSignatureTemplate(custom())
    useEditorStore.getState().removeSignatureTemplate('director-signature')

    const el = useEditorStore.getState().template.pages[0]
      .elements[0] as SignatureElement

    expect(templateIdOf(el)).toBe('witness')
  })
})

describe('value resolution', () => {
  const group = (patch: Partial<SignatureGroupConfig> = {}) =>
    normalizeSignatureConfig({
      groups: [{ ...defaultSignatureGroup('BORROWER'), ...patch }]
    }).groups[0]

  const bound = (patch: Partial<SignatureGroupConfig> = {}) =>
    group({ loop: { enabled: true, collection: 'signers' }, ...patch })

  it('shows the catalog label at design time', () => {
    expect(
      signatureTokenValue('signer.name', {
        group: group(),
        index: 0,
        dataItems: 0,
        mode: 'edit'
      })
    ).toBe('Signer Name')
  })

  it('shows the sample value in preview', () => {
    expect(
      signatureTokenValue('signer.name', {
        group: group(),
        index: 0,
        dataItems: 0,
        mode: 'preview'
      })
    ).toBe('Ada Lovelace')
  })

  it('resolves a token against the bound collection item', () => {
    expect(
      signatureTokenValue('name', {
        group: bound(),
        index: 1,
        dataItems: 3,
        mode: 'preview'
      })
    ).toBe('Jane')
  })

  it('gives each block of a loop its own signatory', () => {
    const names = [0, 1, 2].map((index) =>
      signatureTokenValue('name', {
        group: bound(),
        index,
        dataItems: 3,
        mode: 'preview'
      })
    )

    expect(names).toEqual(['John', 'Jane', 'Michael'])
  })

  it('leaves blocks past the data BLANK instead of repeating a signatory', () => {
    // The group's minimum keeps blank lines to sign by hand; wrapping round
    // would print one person's name on a line meant for another.
    expect(
      signatureTokenValue('name', {
        group: bound({ minBlocks: 5 }),
        index: 3,
        dataItems: 2,
        mode: 'preview'
      })
    ).toBe('')
  })

  it('resolves the group label, so one template titles every party', () => {
    expect(
      signatureTokenValue('label', {
        group: group(),
        index: 0,
        dataItems: 0,
        mode: 'preview'
      })
    ).toBe('BORROWER')
  })

  it('numbers blocks within their own group', () => {
    expect(
      resolveSignatureRunText('{{label}} {{index}}', {
        group: group(),
        index: 1,
        dataItems: 0,
        mode: 'preview'
      })
    ).toBe('BORROWER 2')
  })

  it('numbers a static group too, not just a looping one', () => {
    expect(
      signatureTokenValue('ordinal', {
        group: group(),
        index: 0,
        dataItems: 0,
        mode: 'edit'
      })
    ).toBe('1st')
  })

  it('falls back to the global catalog for a non-item token in a loop', () => {
    expect(
      signatureTokenValue('signer.role', {
        group: bound(),
        index: 0,
        dataItems: 3,
        mode: 'preview'
      })
    ).toBe('Director')
  })

  it('keeps surrounding text when resolving a line', () => {
    expect(
      resolveSignatureRunText('Signed by {{name}}, {{role}}', {
        group: bound(),
        index: 0,
        dataItems: 3,
        mode: 'preview'
      })
    ).toBe('Signed by John, Director')
  })

  it('leaves an unknown path visible rather than blank', () => {
    expect(
      signatureTokenValue('mystery.path', {
        group: group(),
        index: 0,
        dataItems: 0,
        mode: 'preview'
      })
    ).toBe('{{mystery.path}}')
  })
})

describe('pagination and preview flow', () => {
  it('lets a loop-bound block grow across pages, custom template or not', () => {
    setDocumentSignatureTemplates([custom()])
    const el = signatureElement({
      templateId: 'director-signature',
      loop: { enabled: true, collection: 'signers' }
    })

    expect(canGrowInPreview(el)).toBe(true)
  })

  it('does not grow a static block', () => {
    setDocumentSignatureTemplates([custom()])

    expect(
      canGrowInPreview(signatureElement({ templateId: 'director-signature' }))
    ).toBe(false)
  })
})

describe('persistence', () => {
  it('survives a JSON round trip inside the document', () => {
    const template = templateWith([
      signatureElement({ templateId: 'director-signature' })
    ])
    template.signatureTemplates = [custom()]

    const restored = JSON.parse(
      JSON.stringify(template)
    ) as AgreementTemplate

    expect(restored.signatureTemplates?.[0]).toEqual(custom())
  })

  it('keeps signature elements when a stored template is loaded', () => {
    // Regression: `migrateTemplate` filters unsupported element types, and
    // signature blocks were being dropped on every reload.
    const template = templateWith([signatureElement()])
    const restored = migrateTemplate(
      JSON.parse(JSON.stringify(template)) as AgreementTemplate
    )

    expect(restored.pages[0].elements).toHaveLength(1)
  })

  it('repairs a stored custom template on load', () => {
    const template = templateWith([])
    template.signatureTemplates = [
      {
        id: 'x',
        name: 'X',
        description: '',
        rows: [{ kind: 'unknown' } as unknown as SignatureRow, newTextRow('ok')]
      }
    ]

    const restored = migrateTemplate(
      JSON.parse(JSON.stringify(template)) as AgreementTemplate
    )

    expect(restored.signatureTemplates?.[0].rows.map(rowLabel)).toEqual(['ok'])
  })

  it('leaves a document without custom templates alone', () => {
    const restored = migrateTemplate(createEmptyTemplate())

    expect(restored.signatureTemplates).toBeUndefined()
  })
})

describe('export', () => {
  const exported = (template: AgreementTemplate) =>
    exportTemplateToHtml(template)

  it('exports a custom template with opaque tokens only', () => {
    setDocumentSignatureTemplates([custom()])
    const template = templateWith([
      signatureElement({ templateId: 'director-signature', minBlocks: 1 })
    ])
    template.signatureTemplates = [custom()]

    const { html, manifest } = exported(template)

    expect(html).not.toContain('signer.name')
    expect(html).not.toContain('signer.role')
    expect(Object.values(manifest.variables).map((v) => v.path)).toContain(
      'signer.name'
    )
  })

  it('renders the divider inline, from the same declarations as the canvas', () => {
    setDocumentSignatureTemplates([custom()])
    const template = templateWith([
      signatureElement({ templateId: 'director-signature', minBlocks: 1 })
    ])
    template.signatureTemplates = [custom()]

    expect(exported(template).html).toContain('border-bottom-style:solid')
  })

  it('exports a looping custom template as one manifest entry', () => {
    setDocumentSignatureTemplates([custom()])
    const template = templateWith([
      signatureElement({
        templateId: 'director-signature',
        loop: { enabled: true, collection: 'signers' }
      })
    ])
    template.signatureTemplates = [custom()]

    const { manifest } = exported(template)
    const entry = Object.values(manifest.elements).find(
      (e) => e.kind === 'signatureBlock'
    )

    expect(entry).toBeTruthy()
    expect(entry?.config?.collection).toBe('signers')
    // Loop-local paths ARE meaningful to the backend — they name item fields,
    // not the host's global variables. `{{signer.name}}` in a loop over
    // `signers` is THIS signer, so it is exported relative to the item: the
    // backend re-resolves it per block instead of substituting one scalar
    // against every signatory.
    expect(entry?.config?.fields).toEqual(['name', 'role'])
    expect(String(entry?.config?.itemHtml)).toContain('{{name}}')
    expect(String(entry?.config?.itemHtml)).not.toContain('{{signer.name}}')
  })

  it('exports an empty area when no layout is chosen', () => {
    setDocumentSignatureTemplates([])
    const template = templateWith([signatureElement({ templateId: '' })])
    const { html } = exported(template)

    expect(html).toContain('data-element-type="signature"')
    // Nothing invented: no rule, no caption, no wording nobody picked.
    expect(html).not.toContain('signature-block')
  })

  it('exports an empty area when the chosen layout is gone', () => {
    setDocumentSignatureTemplates([])
    const template = templateWith([
      signatureElement({ templateId: 'deleted-one', minBlocks: 2 })
    ])

    expect(exported(template).html).not.toContain('signature-block')
  })

  it('carries the line case into the exported HTML', () => {
    const shouty = custom({
      rows: [
        {
          kind: 'text',
          runs: [{ text: '{{signer.name}}' }],
          style: { textTransform: 'uppercase' }
        }
      ]
    })
    setDocumentSignatureTemplates([shouty])
    const template = templateWith([
      signatureElement({ templateId: 'director-signature', minBlocks: 1 })
    ])
    template.signatureTemplates = [shouty]

    expect(exported(template).html).toContain('text-transform:uppercase')
  })

  it('escapes authored text rather than trusting it as markup', () => {
    const risky = custom({
      rows: [{ kind: 'text', runs: [{ text: '<script>x</script>' }] }]
    })
    setDocumentSignatureTemplates([risky])
    const template = templateWith([
      signatureElement({ templateId: 'director-signature', minBlocks: 1 })
    ])
    template.signatureTemplates = [risky]

    expect(exported(template).html).not.toContain('<script>')
    expect(exported(template).html).toContain('&lt;script&gt;')
  })

  it('carries run marks into the exported HTML', () => {
    const bold = custom({
      rows: [
        { kind: 'text', runs: [{ text: 'Signed', marks: { bold: true } }] }
      ]
    })
    setDocumentSignatureTemplates([bold])
    const template = templateWith([
      signatureElement({ templateId: 'director-signature', minBlocks: 1 })
    ])
    template.signatureTemplates = [bold]

    expect(exported(template).html).toContain('font-weight:700')
  })

  it('exports columns as a flex row', () => {
    const columns = custom({ rows: [newColumnsRow()] })
    setDocumentSignatureTemplates([columns])
    const template = templateWith([
      signatureElement({ templateId: 'director-signature', minBlocks: 1 })
    ])
    template.signatureTemplates = [columns]
    const { html } = exported(template)

    expect(html).toContain('display:flex')
    expect(html).toContain('Left')
    expect(html).toContain('Right')
  })

  it('keeps every HTML token defined in the manifest', () => {
    setDocumentSignatureTemplates([custom()])
    const template = templateWith([
      signatureElement({ templateId: 'director-signature', minBlocks: 2 })
    ])
    template.signatureTemplates = [custom()]
    const { html, manifest } = exported(template)

    const tokens = (html.match(/\{\{([A-Z0-9_]+)\}\}/g) ?? []).map((t) =>
      t.slice(2, -2)
    )
    tokens.forEach((token) => {
      expect(
        manifest.variables[token] ??
          manifest.elements[token] ??
          manifest.rules[token]
      ).toBeTruthy()
    })
  })
})

describe('path helpers', () => {
  it('compares paths by value', () => {
    expect(samePath([0, 1, 2], [0, 1, 2])).toBe(true)
    expect(samePath([0, 1], [0, 1, 2])).toBe(false)
    expect(samePath(null, [0])).toBe(false)
  })

  it('returns nothing for a path that addresses no row', () => {
    expect(rowAt([newTextRow('a')], [4])).toBeNull()
    expect(rowAt([newTextRow('a')], null)).toBeNull()
  })
})
