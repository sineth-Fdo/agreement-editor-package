/**
 * Import boundary: re-open a saved template JSON, or convert a plain HTML
 * document into a starter template (best effort — headings, paragraphs,
 * lists, tables, images and rules are recognised and stacked vertically;
 * arbitrary CSS layout is NOT reproduced).
 */
import { v4 as uuid } from 'uuid'

import { migrateTemplate } from './persistence'
import { createEmptyTemplate, getContentSize } from './templateUtils'
import { createElement } from '../models/elementFactory'
import { AgreementElement, AgreementTemplate } from '../types/template.types'

/** Parses + validates + migrates a template JSON file. Null when invalid. */
export const importTemplateJson = (text: string): AgreementTemplate | null => {
  try {
    const parsed = JSON.parse(text) as AgreementTemplate
    if (parsed.schemaVersion !== 1 || !Array.isArray(parsed.pages)) return null
    return migrateTemplate(parsed)
  } catch {
    return null
  }
}

const BLOCK_SPACING = 12

/** Rough px height for a text block given its length and width. */
const estimateTextHeight = (
  text: string,
  width: number,
  fontSize: number
): number => {
  const charsPerLine = Math.max(20, Math.floor(width / (fontSize * 0.55)))
  const lines = Math.max(
    1,
    Math.ceil(text.length / charsPerLine) + (text.match(/\n/g) || []).length
  )
  return Math.ceil(lines * fontSize * 1.5) + 8
}

/** Converts ONE parsed DOM node to an element (or null to skip it). */
const nodeToElement = (
  node: Element,
  width: number,
  y: number
): AgreementElement | null => {
  const tag = node.tagName.toLowerCase()
  const text = (node.textContent || '').trim()

  if (/^h[1-6]$/.test(tag) && text) {
    const el = createElement('heading')
    if (el.type === 'heading') {
      const level = parseInt(tag[1], 10)
      el.content.runs = [{ text }]
      el.style.fontSize = Math.max(16, 30 - level * 2)
      el.size = {
        width,
        height: estimateTextHeight(text, width, el.style.fontSize || 24)
      }
      el.position = { x: 0, y }
    }
    return el
  }

  if ((tag === 'p' || tag === 'div' || tag === 'span') && text) {
    const el = createElement('paragraph')
    if (el.type === 'paragraph') {
      el.content.runs = [{ text }]
      el.size = { width, height: estimateTextHeight(text, width, 14) }
      el.position = { x: 0, y }
    }
    return el
  }

  if ((tag === 'ul' || tag === 'ol') && text) {
    // Lists aren't a supported element — import as a paragraph, one line per item.
    const el = createElement('paragraph')
    if (el.type === 'paragraph') {
      const lines = Array.from(node.querySelectorAll('li'))
        .map((li) => (li.textContent || '').trim())
        .filter((t) => t.length > 0)
        .map((t) => `• ${t}`)
        .join('\n')
      el.content.runs = [{ text: lines }]
      el.size = { width, height: estimateTextHeight(lines, width, 14) }
      el.position = { x: 0, y }
    }
    return el
  }

  if (tag === 'table') {
    const el = createElement('table')
    if (el.type === 'table') {
      const domRows = Array.from(node.querySelectorAll('tr'))
      const rows = domRows.map((tr) => ({
        id: uuid(),
        height: 32,
        cells: Array.from(tr.querySelectorAll('td,th')).map((cell) => ({
          id: uuid(),
          runs: [{ text: (cell.textContent || '').trim() }]
        }))
      }))
      const cols = rows.reduce((max, r) => Math.max(max, r.cells.length), 1)
      // Pad ragged rows so the grid stays rectangular.
      rows.forEach((r) => {
        while (r.cells.length < cols)
          r.cells.push({ id: uuid(), runs: [{ text: '' }] })
      })
      if (rows.length > 0) {
        el.content.rows = rows
        el.content.columnWidths = Array.from({ length: cols }, () => 1 / cols)
        el.content.headerRow = node.querySelector('th') !== null
      }
      el.size = { width, height: el.content.rows.length * 32 + 2 }
      el.position = { x: 0, y }
    }
    return el
  }

  if (tag === 'img') {
    const el = createElement('image')
    if (el.type === 'image') {
      const src = node.getAttribute('src')
      el.content.src = src && !src.startsWith('{{') ? src : null
      el.content.alt = node.getAttribute('alt') || 'Image'
      el.position = { x: 0, y }
    }
    return el
  }

  return null
}

/** Best-effort conversion of an HTML document into a starter template. */
export const importHtmlToTemplate = (html: string): AgreementTemplate => {
  const template = createEmptyTemplate()
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const title = doc.querySelector('title')?.textContent?.trim()
  if (title) template.name = title

  const { width, height } = getContentSize(template.pageSetup)
  let page = template.pages[0]
  let y = 0

  // Walk direct content blocks; fall back to body children.
  const root =
    doc.querySelector('.agreement-body') ||
    doc.querySelector('main,article') ||
    doc.body
  const blocks = Array.from(root.children).length
    ? Array.from(root.children)
    : [root]

  const visit = (node: Element) => {
    const element = nodeToElement(node, width, y)
    if (element) {
      if (y + element.size.height > height && page.elements.length > 0) {
        page = { id: uuid(), elements: [] }
        template.pages.push(page)
        y = 0
        element.position = { x: 0, y }
      }
      page.elements.push(element)
      y += element.size.height + BLOCK_SPACING
      return
    }
    // Containers without own content mapping: recurse into children.
    Array.from(node.children).forEach(visit)
  }
  blocks.forEach(visit)

  return template
}
