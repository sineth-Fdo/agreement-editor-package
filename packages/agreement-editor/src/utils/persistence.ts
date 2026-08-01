/**
 * Persistence boundary. Today: localStorage draft + JSON file download.
 * PRODUCTION: replace the bodies with API calls (POST /agreement-templates);
 * nothing else in the editor knows or cares where templates are stored.
 */
import { v4 as uuid } from 'uuid'

import { generateTemplateCode } from './placeholderIds'
import { LOCAL_STORAGE_KEY } from '../models/constants'
import { normalizeSignatureTemplate } from '../models/signatureTemplates'
import {
  AgreementElement,
  AgreementTemplate,
  TableRow
} from '../types/template.types'

const TEXT_KINDS = ['text', 'heading', 'paragraph']

/** The only element types this editor supports — see template.types.ts. */
const SUPPORTED_TYPES = [
  'text',
  'heading',
  'paragraph',
  'variable',
  'image',
  'table',
  'signature'
]

/**
 * In-place migrations for templates saved by older editor versions.
 * v1 text elements stored `content.text: string`; rich text moved them to
 * `content.runs: TextRun[]`.
 */
/**
 * Old tables stored `rows: {id,text}[][]` + `rowHeights: number[]` and plain
 * cell text. New tables use a row tree of rich cells: `rows: TableRow[]` where
 * each cell holds `runs`. Convert in place; leave the new optional table
 * fields (numbering, aligns, …) undefined so render-time defaults apply.
 */
const migrateTable = (el: AgreementElement): void => {
  const content = el.content as { rows: unknown; rowHeights?: number[] }
  const { rows } = content
  // Old shape = array of arrays; new shape = array of row objects.
  if (!Array.isArray(rows) || !Array.isArray(rows[0])) return
  const heights = Array.isArray(content.rowHeights) ? content.rowHeights : []
  const migrated: TableRow[] = (rows as { id?: string; text?: string }[][]).map(
    (oldRow, i) => ({
      id: uuid(),
      height: typeof heights[i] === 'number' ? heights[i] : 32,
      cells: oldRow.map((c) => ({
        id: c.id || uuid(),
        runs: [{ text: typeof c.text === 'string' ? c.text : '' }]
      }))
    })
  )
  const next = el.content as { rows: TableRow[]; rowHeights?: number[] }
  next.rows = migrated
  delete next.rowHeights
}

const migrateElement = (el: AgreementElement): void => {
  if (TEXT_KINDS.indexOf(el.type) !== -1) {
    const content = el.content as { text?: unknown; runs?: unknown }
    if (typeof content.text === 'string' && !Array.isArray(content.runs)) {
      el.content = { runs: [{ text: content.text }] }
    }
    return
  }
  if (el.type === 'table') migrateTable(el)
}

/** Drops elements whose type this editor no longer supports (list, date…). */
const keepSupported = (elements: AgreementElement[]): AgreementElement[] =>
  elements.filter((el) => SUPPORTED_TYPES.indexOf(el.type) !== -1)

export const migrateTemplate = (
  template: AgreementTemplate
): AgreementTemplate => {
  // Pre-code templates get a business code on first load.
  if (!template.code) template.code = generateTemplateCode()
  // Author-built signature layouts are document data, so they arrive from
  // whatever the host stored — possibly written by an older or newer editor.
  // Normalising here means an unknown row kind costs one line, not the canvas.
  if (template.signatureTemplates)
    template.signatureTemplates = template.signatureTemplates.map(
      normalizeSignatureTemplate
    )
  template.header.elements = keepSupported(template.header.elements)
  template.footer.elements = keepSupported(template.footer.elements)
  template.pages.forEach((page) => {
    page.elements = keepSupported(page.elements)
  })
  template.header.elements.forEach(migrateElement)
  template.footer.elements.forEach(migrateElement)
  template.pages.forEach((page) => page.elements.forEach(migrateElement))
  return template
}

/** Storage key is injectable so embedding apps can namespace their drafts. */
export const saveDraft = (
  template: AgreementTemplate,
  key: string = LOCAL_STORAGE_KEY
): void => {
  try {
    window.localStorage.setItem(key, JSON.stringify(template))
  } catch {
    // Quota exceeded (large embedded images) — the download below still works.
  }
}

export const loadDraft = (
  key: string = LOCAL_STORAGE_KEY
): AgreementTemplate | null => {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as AgreementTemplate
    return parsed.schemaVersion === 1 && Array.isArray(parsed.pages)
      ? migrateTemplate(parsed)
      : null
  } catch {
    return null
  }
}

export const clearDraft = (key: string = LOCAL_STORAGE_KEY): void => {
  try {
    window.localStorage.removeItem(key)
  } catch {
    /* noop */
  }
}

export const downloadFile = (
  filename: string,
  content: string,
  mime: string
): void => {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export const safeFileName = (name: string): string =>
  name.replace(/[^\w-]+/g, '_') || 'agreement'

export const downloadTemplate = (template: AgreementTemplate): void => {
  downloadFile(
    `${safeFileName(template.name)}.template.json`,
    JSON.stringify(template, null, 2),
    'application/json'
  )
}
