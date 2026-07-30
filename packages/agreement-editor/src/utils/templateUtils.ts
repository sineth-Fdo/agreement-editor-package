/**
 * Pure helpers for querying and immutably updating templates.
 * Kept free of React/zustand so they are unit-testable in isolation.
 */
import { v4 as uuid } from 'uuid'

import { generateTemplateCode } from './placeholderIds'
import {
  DEFAULT_FOOTER_HEIGHT,
  DEFAULT_HEADER_HEIGHT,
  DEFAULT_MARGINS,
  PAGE_SIZES
} from '../models/constants'
import { Region } from '../types/editor.types'
import {
  AgreementElement,
  AgreementTemplate,
  PageSetup,
  TemplatePage
} from '../types/template.types'

export const createEmptyPage = (): TemplatePage => ({
  id: uuid(),
  elements: []
})

export const createEmptyTemplate = (): AgreementTemplate => {
  const now = new Date().toISOString()
  return {
    schemaVersion: 1,
    id: uuid(),
    code: generateTemplateCode(),
    name: 'Untitled Agreement',
    version: 1,
    pageSetup: {
      size: 'A4',
      orientation: 'portrait',
      margins: { ...DEFAULT_MARGINS }
    },
    header: { enabled: true, height: DEFAULT_HEADER_HEIGHT, elements: [] },
    footer: { enabled: true, height: DEFAULT_FOOTER_HEIGHT, elements: [] },
    pages: [createEmptyPage()],
    createdAt: now,
    updatedAt: now
  }
}

export const getPageDimensions = (
  setup: PageSetup
): { width: number; height: number } => {
  const base = PAGE_SIZES[setup.size]
  return setup.orientation === 'portrait'
    ? { width: base.width, height: base.height }
    : { width: base.height, height: base.width }
}

/** Printable body area between the margins — the coordinate space of page elements. */
export const getContentSize = (
  setup: PageSetup
): { width: number; height: number } => {
  const dims = getPageDimensions(setup)
  return {
    width: dims.width - setup.margins.left - setup.margins.right,
    height: dims.height - setup.margins.top - setup.margins.bottom
  }
}

/**
 * Returns the (mutable) element array for a region. Only call this on a
 * draft produced by deepClone — never on the live store value.
 */
export const getRegionList = (
  template: AgreementTemplate,
  region: Region,
  pageId: string | null
): AgreementElement[] | null => {
  if (region === 'header') return template.header.elements
  if (region === 'footer') return template.footer.elements
  const page = template.pages.find((p) => p.id === pageId)
  return page ? page.elements : null
}

export interface ElementLocation {
  element: AgreementElement
  region: Region
  pageId: string | null
}

export const findElement = (
  template: AgreementTemplate,
  id: string
): ElementLocation | null => {
  const inHeader = template.header.elements.find((el) => el.id === id)
  if (inHeader) return { element: inHeader, region: 'header', pageId: null }
  const inFooter = template.footer.elements.find((el) => el.id === id)
  if (inFooter) return { element: inFooter, region: 'footer', pageId: null }
  let found: ElementLocation | null = null
  template.pages.some((page) => {
    const el = page.elements.find((e) => e.id === id)
    if (el) found = { element: el, region: 'page', pageId: page.id }
    return !!el
  })
  return found
}

/**
 * Immutably replaces one element, sharing structure for everything else.
 * Used on every mouse-move during drag/resize, so it must stay cheap —
 * a full deepClone here would copy image data-URLs 60x per second.
 */
export const replaceElement = (
  template: AgreementTemplate,
  id: string,
  replacer: (el: AgreementElement) => AgreementElement
): AgreementTemplate | null => {
  const replaceIn = (list: AgreementElement[]): AgreementElement[] | null => {
    const idx = list.findIndex((el) => el.id === id)
    if (idx === -1) return null
    const next = [...list]
    next[idx] = replacer(list[idx])
    return next
  }

  const header = replaceIn(template.header.elements)
  if (header)
    return { ...template, header: { ...template.header, elements: header } }

  const footer = replaceIn(template.footer.elements)
  if (footer)
    return { ...template, footer: { ...template.footer, elements: footer } }

  for (let i = 0; i < template.pages.length; i += 1) {
    const els = replaceIn(template.pages[i].elements)
    if (els) {
      const pages = [...template.pages]
      pages[i] = { ...pages[i], elements: els }
      return { ...template, pages }
    }
  }
  return null
}

/** Y coordinate below the lowest element on a page — used by toolbar "insert" actions. */
export const getNextInsertY = (page: TemplatePage): number =>
  page.elements.reduce(
    (max, el) => Math.max(max, el.position.y + el.size.height + 16),
    0
  )
