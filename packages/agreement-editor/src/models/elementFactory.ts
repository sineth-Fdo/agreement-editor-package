/**
 * Factory producing fully-formed elements with sensible print defaults.
 * Centralising defaults here keeps the palette, toolbar inserts and
 * drag-and-drop all creating identical elements.
 */
import { v4 as uuid } from 'uuid'

import { findVariable } from './variables'
import { defaultSignatureConfig } from '../utils/signatureLayout'
import {
  AgreementElement,
  ElementStyle,
  ElementType,
  ElementVisibility,
  TableCell,
  TableRow
} from '../types/template.types'

const baseStyle: ElementStyle = {
  fontFamily: 'Arial',
  fontSize: 14,
  fontWeight: 'normal',
  fontStyle: 'normal',
  textDecoration: 'none',
  color: '#111827',
  textAlign: 'left',
  lineHeight: 1.4,
  padding: 0,
  borderStyle: 'none',
  borderWidth: 0,
  borderColor: '#111827',
  opacity: 1
}

const visible: ElementVisibility = { hidden: false }

const cell = (text = ''): TableCell => ({ id: uuid(), runs: [{ text }] })
const tableRow = (cells: TableCell[], height = 32): TableRow => ({
  id: uuid(),
  height,
  cells
})

/** Default width/height per type — tuned for an A4 content width of 650px. */
export const createElement = (type: ElementType): AgreementElement => {
  const common = {
    id: uuid(),
    position: { x: 0, y: 0 },
    visibility: { ...visible }
  }

  switch (type) {
    case 'heading':
      return {
        ...common,
        type,
        size: { width: 420, height: 44 },
        style: { ...baseStyle, fontSize: 26, fontWeight: 'bold' },
        content: { runs: [{ text: 'Heading' }] }
      }
    case 'text':
      return {
        ...common,
        type,
        size: { width: 220, height: 28 },
        style: { ...baseStyle },
        content: { runs: [{ text: 'Text' }] }
      }
    case 'paragraph':
      return {
        ...common,
        type,
        size: { width: 480, height: 88 },
        style: { ...baseStyle, textAlign: 'justify' },
        content: {
          runs: [
            {
              text: 'Paragraph text. Double-click to edit. You can also type variables inline, e.g. {{customer.name}}.'
            }
          ]
        }
      }
    case 'variable':
      return {
        ...common,
        type,
        size: { width: 180, height: 28 },
        style: { ...baseStyle },
        content: { path: 'customer.name', label: 'Customer Name' }
      }
    case 'image':
      return {
        ...common,
        type,
        size: { width: 200, height: 120 },
        style: { ...baseStyle },
        content: { src: null, alt: 'Image', objectFit: 'contain' }
      }
    case 'table':
      return {
        ...common,
        type,
        size: { width: 480, height: 132 },
        style: {
          ...baseStyle,
          borderStyle: 'solid',
          borderWidth: 1,
          borderColor: '#9ca3af'
        },
        content: {
          rows: [
            tableRow([cell('Header 1'), cell('Header 2'), cell('Header 3')]),
            tableRow([cell(), cell(), cell()]),
            tableRow([cell(), cell(), cell()])
          ],
          columnWidths: [1 / 3, 1 / 3, 1 / 3],
          headerRow: true,
          borderPreset: 'all'
        }
      }
    case 'signature':
      return {
        ...common,
        type,
        // Two blocks side by side at the default column count, with room for
        // the tallest built-in template.
        size: { width: 480, height: 150 },
        style: { ...baseStyle },
        content: defaultSignatureConfig()
      }
    default: {
      // Exhaustiveness guard: a new ElementType without a factory branch fails to compile.
      const never: never = type
      throw new Error(`Unknown element type: ${never}`)
    }
  }
}

export const createVariableElement = (path: string): AgreementElement => {
  const def = findVariable(path)
  const el = createElement('variable')
  if (el.type === 'variable') {
    el.content = { path, label: def ? def.label : path }
  }
  return el
}
