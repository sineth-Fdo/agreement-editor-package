/**
 * Table element.
 *  - Cell content is a row TREE of rich cells (runs). The view flattens it and
 *    resolves colSpan/rowSpan (utils/tableModel) so the same code renders flat
 *    grids, merged cells and nested sub-rows.
 *  - An optional leading numbering column prints auto markers (1, a, i, •…).
 *  - Alignment (per column / header / vertical), header fill, zebra striping and
 *    border presets are read from content; a single element style still supplies
 *    font/colour defaults.
 *  - Cell text: uncontrolled contentEditable per cell while the table is
 *    selected; blur commits one undo step. (Phase 2 upgrades this to the rich
 *    run editor with the inline variable picker.)
 *  - Column widths are fractions; dragging a divider rebalances the pair. Row
 *    dividers adjust each row's `height` and keep the element height in sync.
 */
import React, { useEffect, useRef } from 'react'

import { useEditorStore } from '../../store/editorStore'
import { RenderMode } from '../../types/editor.types'
import {
  TableElement,
  TableRow,
  TextAlign,
  VerticalAlign
} from '../../types/template.types'
import { deepClone } from '../../utils/deepClone'
import { handlePlainTextPaste } from '../../utils/plainTextPaste'
import { plainTextToRuns, runsToPlainText } from '../../utils/richText'
import {
  buildRenderMatrix,
  cellBorderCss,
  flattenRows,
  markerFor,
  tableBorderCss
} from '../../utils/tableModel'
import { resolveTextWithSamples } from '../../utils/variableUtils'

const MIN_COL_PX = 32
const MIN_ROW_PX = 20
const NUMBER_COL_PX = 40
const INDENT_PX = 16

/** Depth-first visit of the row tree (used inside store mutations). */
const walkRows = (rows: TableRow[], fn: (r: TableRow) => void): void => {
  rows.forEach((r) => {
    fn(r)
    if (r.children) walkRows(r.children, fn)
  })
}

/** Border CSS string -> React style object (cellBorderCss emits declarations). */
const cssToStyle = (css: string): React.CSSProperties => {
  const style: Record<string, string> = {}
  css.split(';').forEach((decl) => {
    const idx = decl.indexOf(':')
    if (idx === -1) return
    const prop = decl
      .slice(0, idx)
      .trim()
      .replace(/-([a-z])/g, (_m, c) => c.toUpperCase())
    style[prop] = decl.slice(idx + 1).trim()
  })
  return style as React.CSSProperties
}

interface CellEditorProps {
  elementId: string
  cellId: string
  text: string
}

/** Uncontrolled editable cell: React never re-renders it while typing. */
function CellEditor({ elementId, cellId, text }: CellEditorProps) {
  const ref = useRef<HTMLDivElement>(null)
  const committed = useRef(text)

  const commit = () => {
    const value = ref.current ? ref.current.innerText.replace(/\n$/, '') : text
    if (value === committed.current) return
    committed.current = value
    useEditorStore.getState().updateElement(elementId, (el) => {
      const next = deepClone(el)
      if (next.type === 'table') {
        walkRows(next.content.rows, (row) =>
          row.cells.forEach((c) => {
            if (c.id === cellId) c.runs = plainTextToRuns(value)
          })
        )
      }
      return next
    })
  }

  useEffect(() => {
    if (ref.current) ref.current.innerText = text
    // Commit on unmount too: deselecting the table unmounts the cell editor
    // before its blur can fire, which would otherwise drop the edit.
    return () => commit()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label="Edit cell"
      tabIndex={0}
      className="min-h-[16px] w-full cursor-text outline-none"
      // A cell commits via innerText, so pasted markup would not survive the
      // commit — but it does render styled mid-edit, and pasted block elements
      // shift the cell's line breaks. Same handler, same result.
      onPaste={handlePlainTextPaste}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onBlur={commit}
    />
  )
}

interface TableElementViewProps {
  element: TableElement
  mode: RenderMode
}

function TableElementView({ element, mode }: TableElementViewProps) {
  const selected = useEditorStore((s) => s.selection?.elementId === element.id)
  const { rows, columnWidths, headerRow } = element.content
  const { numbering } = element.content
  const numberStyle = numbering ? numbering.style : 'none'
  const hasNumber = numberStyle !== 'none'
  const vAlign: VerticalAlign = element.content.verticalAlign || 'top'
  const preset = element.content.borderPreset || 'all'
  const zebra = !!element.content.zebra
  const { headerFill } = element.content
  const columnAligns = element.content.columnAligns || []
  const headerAligns = element.content.headerAligns || columnAligns
  const { style } = element

  const flat = flattenRows(rows, headerRow)
  const colCount = columnWidths.length
  const matrix = buildRenderMatrix(flat, colCount)

  const cellBorder = cellBorderCss(preset, style)
  const cellBorderStyle = cssToStyle(cellBorder)

  const editing = mode === 'edit' && selected

  /* ---- column resize (unchanged model; offset by the numbering column) ---- */
  const startColumnDrag = (e: React.PointerEvent, colIndex: number) => {
    e.stopPropagation()
    e.preventDefault()
    const store = useEditorStore.getState()
    const startX = e.clientX
    const startWidths = [...columnWidths]
    const { zoom } = store
    const minFrac = MIN_COL_PX / element.size.width
    store.beginInteraction()

    const onMove = (ev: PointerEvent) => {
      const deltaFrac = (ev.clientX - startX) / zoom / element.size.width
      const pair = startWidths[colIndex] + startWidths[colIndex + 1]
      const clampedLeft = Math.min(
        Math.max(minFrac, startWidths[colIndex] + deltaFrac),
        pair - minFrac
      )
      useEditorStore.getState().updateElement(
        element.id,
        (el) => {
          const next = deepClone(el)
          if (next.type === 'table') {
            next.content.columnWidths[colIndex] = clampedLeft
            next.content.columnWidths[colIndex + 1] = pair - clampedLeft
          }
          return next
        },
        { record: false }
      )
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      useEditorStore.getState().endInteraction()
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const startRowDrag = (e: React.PointerEvent, rowId: string) => {
    e.stopPropagation()
    e.preventDefault()
    const store = useEditorStore.getState()
    const startY = e.clientY
    const flatRow = flat.find((f) => f.row.id === rowId)
    const startHeight = flatRow ? flatRow.row.height : 32
    const { zoom } = store
    store.beginInteraction()

    const onMove = (ev: PointerEvent) => {
      const dy = (ev.clientY - startY) / zoom
      const height = Math.max(MIN_ROW_PX, Math.round(startHeight + dy))
      useEditorStore.getState().updateElement(
        element.id,
        (el) => {
          const next = deepClone(el)
          if (next.type === 'table') {
            walkRows(next.content.rows, (row) => {
              if (row.id === rowId) row.height = height
            })
            let total = 0
            walkRows(next.content.rows, (row) => {
              total += row.height
            })
            next.size.height = total + (style.borderWidth || 1) * 2
          }
          return next
        },
        { record: false }
      )
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      useEditorStore.getState().endInteraction({ reflow: true })
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  /* ---- divider hit-area offsets ---- */
  const numberW = hasNumber ? NUMBER_COL_PX : 0
  const gridWidth = element.size.width - numberW
  const colOffsets: number[] = []
  let acc = numberW
  for (let i = 0; i < columnWidths.length - 1; i += 1) {
    acc += columnWidths[i] * gridWidth
    colOffsets.push(acc)
  }
  const rowOffsets: { id: string; top: number }[] = []
  let accY = 0
  flat.forEach((f) => {
    accY += f.row.height
    rowOffsets.push({ id: f.row.id, top: accY })
  })

  const bodyRowIndexes = new Map<number, number>()
  let bodyCounter = 0
  flat.forEach((f, i) => {
    if (!f.isHeader) {
      bodyRowIndexes.set(i, bodyCounter)
      bodyCounter += 1
    }
  })

  const alignFor = (
    col: number,
    isHeader: boolean,
    override?: TextAlign
  ): TextAlign | undefined =>
    override ||
    (isHeader ? headerAligns[col] : columnAligns[col]) ||
    style.textAlign

  return (
    <div className="relative h-full w-full" style={{ opacity: style.opacity }}>
      <table
        className="w-full"
        style={{
          tableLayout: 'fixed',
          borderCollapse: 'collapse',
          fontFamily: style.fontFamily,
          fontSize: style.fontSize,
          color: style.color,
          lineHeight: style.lineHeight,
          ...cssToStyle(tableBorderCss(preset, style))
        }}
      >
        <colgroup>
          {hasNumber && <col style={{ width: NUMBER_COL_PX }} />}
          {columnWidths.map((w, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <col key={i} style={{ width: `${w * 100}%` }} />
          ))}
        </colgroup>
        <tbody>
          {flat.map((f, ri) => {
            const { isHeader } = f
            const zebraRow =
              zebra && !isHeader && (bodyRowIndexes.get(ri) || 0) % 2 === 1
            const rowBg = isHeader
              ? headerFill || '#f3f4f6'
              : zebraRow
                ? '#f9fafb'
                : style.backgroundColor
            return (
              <tr key={f.row.id} style={{ height: f.row.height }}>
                {hasNumber && (
                  <td
                    className="text-center align-top"
                    style={{
                      ...cellBorderStyle,
                      padding: 4,
                      verticalAlign: vAlign,
                      backgroundColor: rowBg,
                      color: '#6b7280',
                      fontWeight: isHeader ? 'bold' : undefined
                    }}
                  >
                    {isHeader
                      ? ''
                      : markerFor(
                          f.path,
                          numberStyle,
                          numbering ? numbering.startAt : 1
                        )}
                  </td>
                )}
                {matrix[ri].map((rc) => {
                  const { cell } = rc
                  const text = runsToPlainText(cell.runs)
                  return (
                    <td
                      key={cell.id}
                      colSpan={rc.colSpan > 1 ? rc.colSpan : undefined}
                      rowSpan={rc.rowSpan > 1 ? rc.rowSpan : undefined}
                      style={{
                        ...cellBorderStyle,
                        padding: 4,
                        paddingLeft:
                          rc.col === 0 && f.level > 0
                            ? 4 + f.level * INDENT_PX
                            : 4,
                        verticalAlign: vAlign,
                        textAlign: alignFor(rc.col, isHeader, cell.align),
                        fontWeight: isHeader ? 'bold' : undefined,
                        backgroundColor: rowBg
                      }}
                    >
                      {editing ? (
                        <CellEditor
                          key={`${cell.id}:${text}`}
                          elementId={element.id}
                          cellId={cell.id}
                          text={text}
                        />
                      ) : (
                        <span className="whitespace-pre-wrap break-words">
                          {mode === 'preview'
                            ? resolveTextWithSamples(text)
                            : text}
                        </span>
                      )}
                    </td>
                  )
                })}
              </tr>
            )
          })}
        </tbody>
      </table>

      {editing && (
        <>
          {colOffsets.map((offset, i) => (
            <div
              // eslint-disable-next-line react/no-array-index-key
              key={`col-${i}`}
              className="absolute top-0 z-10 h-full w-[5px] -translate-x-1/2 cursor-col-resize hover:bg-blue-400/40"
              style={{ left: offset }}
              onPointerDown={(e) => startColumnDrag(e, i)}
            />
          ))}
          {rowOffsets.map((r) => (
            <div
              key={`row-${r.id}`}
              className="absolute left-0 z-10 h-[5px] w-full -translate-y-1/2 cursor-row-resize hover:bg-blue-400/40"
              style={{ top: r.top }}
              onPointerDown={(e) => startRowDrag(e, r.id)}
            />
          ))}
        </>
      )}
    </div>
  )
}

export default TableElementView
