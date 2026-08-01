/**
 * The Template Builder's edit operations, as pure functions over a row list.
 *
 * They live here rather than inside the modal because layout arithmetic that
 * hides in a React component cannot be tested — the lesson the page-flow work
 * kept re-learning. The builder component holds state and renders; every
 * structural change is one call into this file.
 *
 * ADDRESSING: a row is identified by its PATH, not an id, so the model stays
 * free of generated ids and a path is always meaningful:
 *   [i]        row i of the template
 *   [i, c, j]  row j of column c of the columns-row at i
 * Three levels is the maximum by design — `SignatureColumnsRow` arranges the
 * inside of one signature block, it is not a page layout.
 */
import { deepClone } from './deepClone'
import {
  SignatureDividerRow,
  SignatureRow,
  SignatureTextRow
} from '../models/signatureTemplates'

export type RowPath = number[]

export const samePath = (a: RowPath | null, b: RowPath | null): boolean =>
  !!a && !!b && a.length === b.length && a.every((n, i) => n === b[i])

/** The list a path addresses into, inside `rows`. */
const containerOf = (
  rows: SignatureRow[],
  path: RowPath
): SignatureRow[] | null => {
  if (path.length === 1) return rows
  if (path.length === 3) {
    const parent = rows[path[0]]
    if (!parent || parent.kind !== 'row') return null
    return parent.columns[path[1]] ?? null
  }
  return null
}

export const rowAt = (
  rows: SignatureRow[],
  path: RowPath | null
): SignatureRow | null => {
  if (!path) return null
  const list = containerOf(rows, path)
  return list ? (list[path[path.length - 1]] ?? null) : null
}

/** Every operation returns the new rows and where the selection should sit. */
export interface RowEdit {
  rows: SignatureRow[]
  path: RowPath | null
}

const edit = (
  rows: SignatureRow[],
  path: RowPath,
  apply: (list: SignatureRow[], index: number) => RowPath | null
): RowEdit => {
  const next = deepClone(rows)
  const list = containerOf(next, path)
  const index = path[path.length - 1]
  if (!list || index < 0 || index >= list.length) return { rows, path }
  return { rows: next, path: apply(list, index) }
}

export const replaceRow = (
  rows: SignatureRow[],
  path: RowPath,
  row: SignatureRow
): SignatureRow[] =>
  edit(rows, path, (list, index) => {
    list[index] = row
    return path
  }).rows

/** Patches one row in place — the inspector's write path. */
export const patchRow = <T extends SignatureRow>(
  rows: SignatureRow[],
  path: RowPath,
  patch: Partial<T>
): SignatureRow[] =>
  edit(rows, path, (list, index) => {
    list[index] = { ...list[index], ...patch } as SignatureRow
    return path
  }).rows

/** Inserts after `path`, or appends when there is no selection. */
export const insertRow = (
  rows: SignatureRow[],
  path: RowPath | null,
  row: SignatureRow
): RowEdit => {
  if (!path) return { rows: [...rows, row], path: [rows.length] }
  const next = deepClone(rows)
  const list = containerOf(next, path)
  if (!list) return { rows: [...rows, row], path: [rows.length] }
  const index = Math.min(path[path.length - 1] + 1, list.length)
  list.splice(index, 0, row)
  return { rows: next, path: [...path.slice(0, -1), index] }
}

/** Appends into one column of a columns-row. */
export const insertIntoColumn = (
  rows: SignatureRow[],
  rowIndex: number,
  columnIndex: number,
  row: SignatureRow
): RowEdit => {
  const next = deepClone(rows)
  const parent = next[rowIndex]
  if (!parent || parent.kind !== 'row') return { rows, path: null }
  const column = parent.columns[columnIndex]
  if (!column) return { rows, path: null }
  column.push(row)
  return { rows: next, path: [rowIndex, columnIndex, column.length - 1] }
}

export const removeRow = (rows: SignatureRow[], path: RowPath): RowEdit =>
  edit(rows, path, (list, index) => {
    list.splice(index, 1)
    // Selection lands on the next row, or the previous one at the end, so the
    // keyboard keeps working after a delete.
    if (list.length === 0) return null
    const at = Math.min(index, list.length - 1)
    return [...path.slice(0, -1), at]
  })

export const duplicateRow = (rows: SignatureRow[], path: RowPath): RowEdit =>
  edit(rows, path, (list, index) => {
    list.splice(index + 1, 0, deepClone(list[index]))
    return [...path.slice(0, -1), index + 1]
  })

/**
 * Moves a row within its own list. Deliberately does NOT hop between columns:
 * dragging out of a column would need a drop target per gap, and up/down
 * within a list is the operation the spec asks for.
 */
export const moveRow = (
  rows: SignatureRow[],
  path: RowPath,
  delta: number
): RowEdit =>
  edit(rows, path, (list, index) => {
    const to = index + delta
    if (to < 0 || to >= list.length) return path
    const [moved] = list.splice(index, 1)
    list.splice(to, 0, moved)
    return [...path.slice(0, -1), to]
  })

/** Drag-and-drop: takes the row at `from` and drops it at index `to`. */
export const reorderRow = (
  rows: SignatureRow[],
  from: RowPath,
  to: number
): RowEdit =>
  edit(rows, from, (list, index) => {
    const target = Math.max(0, Math.min(to, list.length - 1))
    if (target === index) return from
    const [moved] = list.splice(index, 1)
    list.splice(target, 0, moved)
    return [...from.slice(0, -1), target]
  })

/* ------------------------------------------------------------------ */
/* Row factories                                                        */
/* ------------------------------------------------------------------ */

export const newTextRow = (text = 'Text'): SignatureTextRow => ({
  kind: 'text',
  runs: [{ text }],
  style: { fontSize: 13 }
})

/** A variable line is a text line whose run is a single atomic token. */
export const newVariableRow = (path: string): SignatureTextRow => ({
  kind: 'text',
  runs: [{ text: `{{${path}}}` }],
  style: { fontSize: 13 }
})

export const newDividerRow = (): SignatureDividerRow => ({
  kind: 'divider',
  line: 'solid',
  thickness: 1,
  width: 100,
  align: 'left',
  spaceAbove: 0,
  spaceBelow: 4
})

export const newSpacerRow = (): SignatureRow => ({ kind: 'spacer', height: 12 })

export const newColumnsRow = (): SignatureRow => ({
  kind: 'row',
  gap: 16,
  columns: [[newTextRow('Left')], [newTextRow('Right')]]
})

/** Short human label for a row, used by the block list and the inspector. */
export const rowLabel = (row: SignatureRow): string => {
  switch (row.kind) {
    case 'text': {
      const text = row.runs
        .map((r) => r.text)
        .join('')
        .trim()
      return text ? text.slice(0, 40) : 'Empty line'
    }
    case 'divider':
      return `${row.line ?? 'solid'} line`
    case 'spacer':
      return `Space (${row.height}px)`
    case 'row':
      return `${row.columns.length} columns`
    case 'rule':
      return 'Signature rule'
    case 'heading':
      return row.text || 'Heading'
    case 'caption':
      return row.text || 'Caption'
    case 'field':
      return `${row.field} slot`
    case 'inline':
      return `${row.label}: ${row.field}`
    default:
      return 'Line'
  }
}
