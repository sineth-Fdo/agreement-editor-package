/**
 * Element registry (Registry pattern).
 *
 * One entry per insertable thing: base element types AND presets
 * (Logo = image preset). The Sidebar palette, the slash command palette and
 * drag-and-drop all read THIS list, so adding a new element/preset is one
 * `registerElementDefinition` call — no palette/command/drop code changes.
 */
import { IconType } from 'react-icons'
import {
  MdBrandingWatermark,
  MdImage,
  MdInsertPageBreak,
  MdNotes,
  MdRepeat,
  MdDraw,
  MdShortText,
  MdTableChart,
  MdTitle
} from 'react-icons/md'

import { createElement } from './elementFactory'
import { AgreementElement, ElementType } from '../types/template.types'

export type ElementCategory = 'Basic' | 'Layout'

export interface ElementDefinition {
  /** Unique registry id — also the drag-and-drop preset id. */
  id: string
  label: string
  description: string
  icon: IconType
  category: ElementCategory
  /** Extra search terms for the command palette. */
  keywords: string[]
  /**
   * Creates the element. 'pageBreak' entries have no factory — they are
   * commands handled by the insert site (adds a page).
   */
  create?: () => AgreementElement
  isPageBreak?: boolean
}

const preset = (
  type: ElementType,
  configure: (el: AgreementElement) => void
): (() => AgreementElement) => {
  return () => {
    const el = createElement(type)
    configure(el)
    return el
  }
}

const BUILT_IN: ElementDefinition[] = [
  {
    id: 'text',
    label: 'Text',
    description: 'Single-line label',
    icon: MdShortText,
    category: 'Basic',
    keywords: ['label', 'span'],
    create: () => createElement('text')
  },
  {
    id: 'heading',
    label: 'Heading',
    description: 'Section title',
    icon: MdTitle,
    category: 'Basic',
    keywords: ['title', 'h1', 'h2'],
    create: () => createElement('heading')
  },
  {
    id: 'paragraph',
    label: 'Paragraph',
    description: 'Long-form body text with inline variables',
    icon: MdNotes,
    category: 'Basic',
    keywords: ['body', 'copy', 'rich text'],
    create: () => createElement('paragraph')
  },
  {
    id: 'repeatParagraph',
    label: 'Repeating Paragraph',
    description: 'Write a clause once, repeat it per collection item',
    icon: MdRepeat,
    category: 'Basic',
    keywords: ['loop', 'clause', 'per item', 'collection'],
    create: preset('paragraph', (el) => {
      if (el.type !== 'paragraph') return
      el.name = 'Repeating Paragraph'
      el.size = { width: 650, height: 120 }
      el.content.runs = [
        {
          text: 'Item {{ordinal}}: write the clause once — it repeats per collection item. Bind a collection in the Repeat panel.'
        }
      ]
      // Repeat is on, but no collection is preselected — the author picks one.
      el.repeat = {
        enabled: true,
        collection: '',
        minCount: 0,
        maxCount: 0,
        separator: '\n\n',
        sequences: []
      }
    })
  },
  {
    id: 'image',
    label: 'Image',
    description: 'Static or dynamic image',
    icon: MdImage,
    category: 'Basic',
    keywords: ['photo', 'picture'],
    create: () => createElement('image')
  },
  {
    id: 'logo',
    label: 'Logo',
    description: 'Company logo image',
    icon: MdBrandingWatermark,
    category: 'Basic',
    keywords: ['brand', 'company'],
    create: preset('image', (el) => {
      if (el.type === 'image') {
        el.size = { width: 140, height: 60 }
        el.content.alt = 'Company logo'
        el.name = 'Logo'
      }
    })
  },
  {
    id: 'table',
    label: 'Table',
    description: 'Table with editable cells',
    icon: MdTableChart,
    category: 'Basic',
    keywords: ['grid', 'cells'],
    create: () => createElement('table')
  },
  {
    id: 'signature',
    label: 'Signature Block',
    description: 'Signature areas in a grid, optionally one per signatory',
    icon: MdDraw,
    category: 'Basic',
    keywords: ['sign', 'signatory', 'witness', 'approval', 'execution'],
    create: () => createElement('signature')
  },
  {
    id: 'pageBreak',
    label: 'Page Break',
    description: 'Insert a new page after the current one',
    icon: MdInsertPageBreak,
    category: 'Layout',
    keywords: ['new page'],
    isPageBreak: true
  }
]

const registry = new Map<string, ElementDefinition>(
  BUILT_IN.map((d) => [d.id, d])
)

/** Extension point: add new element types/presets without editing the editor. */
export const registerElementDefinition = (def: ElementDefinition): void => {
  registry.set(def.id, def)
}

export const getElementDefinitions = (): ElementDefinition[] =>
  Array.from(registry.values())

export const findElementDefinition = (
  id: string
): ElementDefinition | undefined => registry.get(id)

/** Case-insensitive search over label/keywords/category for the command palette. */
export const searchElementDefinitions = (
  query: string
): ElementDefinition[] => {
  const q = query.trim().toLowerCase()
  const all = getElementDefinitions()
  if (!q) return all
  return all.filter((d) =>
    [d.label, d.description, d.category, ...d.keywords]
      .join(' ')
      .toLowerCase()
      .includes(q)
  )
}
