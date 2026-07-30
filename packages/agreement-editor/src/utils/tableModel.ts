/**
 * Pure table helpers shared by the editor view and the HTML export, so both
 * render identically:
 *  - flattenRows: the row tree (with nested `children`) → a flat list with each
 *    row's nesting level and hierarchical number path (header excluded);
 *  - markerFor: a number path + style → the printed marker ("1.1", "a", "iv", "•");
 *  - buildRenderMatrix: resolves colSpan/rowSpan into positioned render cells so
 *    covered cells are simply omitted;
 *  - border helpers + tiny factories.
 */
import { v4 as uuid } from 'uuid'

import {
  ElementStyle,
  TableBorderPreset,
  TableCell,
  TableMarkerStyle,
  TableRow
} from '../types/template.types'

/* ------------------------------------------------------------------ */
/* Flattening + numbering                                              */
/* ------------------------------------------------------------------ */

export interface FlatRow {
  row: TableRow
  /** Nesting depth (0 = top level). */
  level: number
  /** 1-based number path among numbered rows, e.g. [1,2] → "1.2". Empty for the header. */
  path: number[]
  isHeader: boolean
}

/** Depth-first flatten; the first top-level row is the header when `headerRow`. */
export const flattenRows = (
  rows: TableRow[],
  headerRow: boolean
): FlatRow[] => {
  const out: FlatRow[] = []
  const walk = (list: TableRow[], level: number, parentPath: number[]) => {
    let n = 0
    list.forEach((row, i) => {
      const isHeader = level === 0 && headerRow && i === 0
      let path: number[] = []
      if (!isHeader) {
        n += 1
        path = parentPath.concat(n)
      }
      out.push({ row, level, path, isHeader })
      if (row.children && row.children.length)
        walk(row.children, level + 1, path)
    })
  }
  walk(rows, 0, [])
  return out
}

const toAlpha = (n: number): string => {
  let s = ''
  let x = n
  while (x > 0) {
    const r = (x - 1) % 26
    s = String.fromCharCode(97 + r) + s
    x = Math.floor((x - 1) / 26)
  }
  return s || 'a'
}

const ROMAN: [number, string][] = [
  [1000, 'm'],
  [900, 'cm'],
  [500, 'd'],
  [400, 'cd'],
  [100, 'c'],
  [90, 'xc'],
  [50, 'l'],
  [40, 'xl'],
  [10, 'x'],
  [9, 'ix'],
  [5, 'v'],
  [4, 'iv'],
  [1, 'i']
]

const toRoman = (n: number): string => {
  let x = n
  let s = ''
  ROMAN.forEach(([v, sym]) => {
    while (x >= v) {
      s += sym
      x -= v
    }
  })
  return s || 'i'
}

/** Printed marker for a numbered row. Empty string when there's nothing to show. */
export const markerFor = (
  path: number[],
  style: TableMarkerStyle,
  startAt = 1
): string => {
  if (style === 'none' || path.length === 0) return ''
  if (style === 'bullet') return '•'
  if (style === 'dash') return '–'
  const last = path[path.length - 1]
  switch (style) {
    case 'lower-alpha':
      return toAlpha(last)
    case 'upper-alpha':
      return toAlpha(last).toUpperCase()
    case 'lower-roman':
      return toRoman(last)
    case 'upper-roman':
      return toRoman(last).toUpperCase()
    case 'decimal':
    default:
      return path.map((p, i) => (i === 0 ? p + startAt - 1 : p)).join('.')
  }
}

/* ------------------------------------------------------------------ */
/* Merge resolution                                                    */
/* ------------------------------------------------------------------ */

export interface RenderCell {
  cell: TableCell
  /** Zero-based column the cell starts at (after skipping covered columns). */
  col: number
  colSpan: number
  rowSpan: number
}

/**
 * Positions each row's cells into a grid, honouring colSpan/rowSpan. Cells
 * covered by a neighbour's span are omitted from the result. `flatRows` order
 * defines vertical adjacency, so rowSpan spans consecutive rendered rows.
 */
export const buildRenderMatrix = (
  flatRows: FlatRow[],
  colCount: number
): RenderCell[][] => {
  const covered: boolean[][] = flatRows.map(() =>
    new Array<boolean>(colCount).fill(false)
  )
  return flatRows.map((fr, r) => {
    const renderCells: RenderCell[] = []
    let c = 0
    fr.row.cells.forEach((cell) => {
      while (c < colCount && covered[r][c]) c += 1
      if (c >= colCount) return
      const colSpan = Math.min(Math.max(1, cell.colSpan || 1), colCount - c)
      const rowSpan = Math.min(
        Math.max(1, cell.rowSpan || 1),
        flatRows.length - r
      )
      renderCells.push({ cell, col: c, colSpan, rowSpan })
      for (let dr = 0; dr < rowSpan; dr += 1)
        for (let dc = 0; dc < colSpan; dc += 1) covered[r + dr][c + dc] = true
      c += colSpan
    })
    return renderCells
  })
}

/* ------------------------------------------------------------------ */
/* Alignment + borders                                                 */
/* ------------------------------------------------------------------ */

export const columnCountOf = (columnWidths: number[]): number =>
  columnWidths.length

type BorderStyleBits = Pick<
  ElementStyle,
  'borderWidth' | 'borderStyle' | 'borderColor'
>

const borderRule = (style: BorderStyleBits): string => {
  const w = Math.max(1, style.borderWidth || 1)
  const s =
    style.borderStyle === 'none' ? 'solid' : style.borderStyle || 'solid'
  return `${w}px ${s} ${style.borderColor || '#9ca3af'}`
}

/** CSS border declarations for one cell under a preset. */
export const cellBorderCss = (
  preset: TableBorderPreset | undefined,
  style: BorderStyleBits
): string => {
  const rule = borderRule(style)
  switch (preset) {
    case 'none':
    case 'outer':
      return ''
    case 'rows':
      return `border-top:${rule};border-bottom:${rule}`
    case 'all':
    default:
      return `border:${rule}`
  }
}

/** CSS border declarations for the whole table under a preset. */
export const tableBorderCss = (
  preset: TableBorderPreset | undefined,
  style: BorderStyleBits
): string => (preset === 'outer' ? `border:${borderRule(style)}` : '')

/* ------------------------------------------------------------------ */
/* Factories                                                           */
/* ------------------------------------------------------------------ */

export const makeCell = (text = ''): TableCell => ({
  id: uuid(),
  runs: [{ text }]
})

export const makeRow = (colCount: number, height = 32): TableRow => ({
  id: uuid(),
  height,
  cells: Array.from({ length: colCount }, () => makeCell())
})

/** Depth-first visit of the row tree (top-level + nested). */
export const eachRow = (rows: TableRow[], fn: (r: TableRow) => void): void => {
  rows.forEach((r) => {
    fn(r)
    if (r.children) eachRow(r.children, fn)
  })
}

/** Sum of every row's height (top-level + nested). */
export const tableHeight = (rows: TableRow[]): number => {
  let total = 0
  eachRow(rows, (r) => {
    total += r.height
  })
  return total
}
