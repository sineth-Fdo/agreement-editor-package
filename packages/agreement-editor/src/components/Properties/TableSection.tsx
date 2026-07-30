/**
 * Table properties — the dedicated editor shown in the right panel when a
 * table element is selected. Cell TEXT is still edited inline on the canvas;
 * this panel owns structure (rows/columns), auto-numbering, alignment, styling
 * (header fill / zebra / borders) and header-repeat. All writes go through one
 * deepClone-mutate helper so each change is a single undo step.
 */
import React from 'react'

import {
  MdFormatAlignCenter,
  MdFormatAlignJustify,
  MdFormatAlignLeft,
  MdFormatAlignRight
} from 'react-icons/md'

import {
  ColorField,
  FieldRow,
  NumberField,
  SelectField,
  ToggleField
} from './fields'
import Section from './Section'
import { useEditorStore } from '../../store/editorStore'
import {
  TableElement,
  TableMarkerStyle,
  TextAlign,
  VerticalAlign
} from '../../types/template.types'
import { deepClone } from '../../utils/deepClone'
import { eachRow, makeCell, makeRow, tableHeight } from '../../utils/tableModel'

const NUMBER_OPTIONS: { value: TableMarkerStyle; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'decimal', label: '1, 2, 3' },
  { value: 'lower-alpha', label: 'a, b, c' },
  { value: 'upper-alpha', label: 'A, B, C' },
  { value: 'lower-roman', label: 'i, ii, iii' },
  { value: 'upper-roman', label: 'I, II, III' },
  { value: 'bullet', label: '• bullet' },
  { value: 'dash', label: '– dash' }
]

const ALIGN_ICONS: { value: TextAlign; Icon: typeof MdFormatAlignLeft }[] = [
  { value: 'left', Icon: MdFormatAlignLeft },
  { value: 'center', Icon: MdFormatAlignCenter },
  { value: 'right', Icon: MdFormatAlignRight },
  { value: 'justify', Icon: MdFormatAlignJustify }
]

/** Compact L/C/R/justify toggle group. `value` undefined = inherited/default. */
function AlignButtons({
  value,
  onChange
}: {
  value?: TextAlign
  onChange: (a: TextAlign) => void
}) {
  return (
    <div className="flex gap-0.5">
      {ALIGN_ICONS.map(({ value: a, Icon }) => (
        <button
          key={a}
          type="button"
          aria-label={`Align ${a}`}
          onClick={() => onChange(a)}
          className={
            value === a
              ? 'rounded bg-blue-100 p-1 text-blue-700'
              : 'rounded p-1 text-gray-500 hover:bg-gray-100'
          }
        >
          <Icon size={14} />
        </button>
      ))}
    </div>
  )
}

function Stepper({
  label,
  onAdd,
  onRemove,
  removeDisabled
}: {
  label: string
  onAdd: () => void
  onRemove: () => void
  removeDisabled: boolean
}) {
  return (
    <FieldRow label={label}>
      <div className="flex gap-1">
        <button
          type="button"
          className="h-6 w-6 rounded border border-gray-200 text-xs hover:bg-gray-100"
          onClick={onAdd}
        >
          +
        </button>
        <button
          type="button"
          disabled={removeDisabled}
          className="h-6 w-6 rounded border border-gray-200 text-xs hover:bg-gray-100 disabled:opacity-30"
          onClick={onRemove}
        >
          −
        </button>
      </div>
    </FieldRow>
  )
}

function TableSection({ element }: { element: TableElement }) {
  const { content } = element
  const colCount = content.columnWidths.length
  const rowCount = content.rows.length
  const numberStyle: TableMarkerStyle = content.numbering
    ? content.numbering.style
    : 'none'
  const columnAligns = content.columnAligns || []
  const headerAligns = content.headerAligns || []

  const patch = (fn: (el: TableElement) => void, reflow = false): void =>
    useEditorStore.getState().updateElement(
      element.id,
      (el) => {
        const next = deepClone(el)
        if (next.type === 'table') fn(next)
        return next
      },
      { reflow }
    )

  const setColumnAlign = (col: number, align: TextAlign) =>
    patch((el) => {
      const arr = (el.content.columnAligns || []).slice()
      arr[col] = align
      el.content.columnAligns = arr
    })

  const setHeaderAlign = (col: number, align: TextAlign) =>
    patch((el) => {
      const arr = (el.content.headerAligns || []).slice()
      arr[col] = align
      el.content.headerAligns = arr
    })

  return (
    <>
      <Section title="Table">
        <Stepper
          label={`Columns (${colCount})`}
          removeDisabled={colCount <= 1}
          onAdd={() =>
            patch((el) => {
              const n = el.content.columnWidths.length
              el.content.columnWidths = el.content.columnWidths
                .map((w) => (w * n) / (n + 1))
                .concat(1 / (n + 1))
              eachRow(el.content.rows, (row) => row.cells.push(makeCell()))
              if (el.content.columnAligns) el.content.columnAligns.push('left')
              if (el.content.headerAligns) el.content.headerAligns.push('left')
            })
          }
          onRemove={() =>
            patch((el) => {
              if (el.content.columnWidths.length <= 1) return
              el.content.columnWidths.pop()
              const total = el.content.columnWidths.reduce((s, w) => s + w, 0)
              el.content.columnWidths = el.content.columnWidths.map(
                (w) => w / total
              )
              eachRow(el.content.rows, (row) => row.cells.pop())
              if (el.content.columnAligns) el.content.columnAligns.pop()
              if (el.content.headerAligns) el.content.headerAligns.pop()
            })
          }
        />
        <Stepper
          label={`Rows (${rowCount})`}
          removeDisabled={rowCount <= 1}
          onAdd={() =>
            patch((el) => {
              el.content.rows.push(makeRow(el.content.columnWidths.length))
              el.size.height = tableHeight(el.content.rows) + 2
            }, true)
          }
          onRemove={() =>
            patch((el) => {
              if (el.content.rows.length <= 1) return
              el.content.rows.pop()
              el.size.height = tableHeight(el.content.rows) + 2
            }, true)
          }
        />
        <ToggleField
          label="Header row"
          checked={content.headerRow}
          onChange={(v) =>
            patch((el) => {
              el.content.headerRow = v
            })
          }
        />
        <ToggleField
          label="Repeat header"
          checked={!!content.headerRepeat}
          onChange={(v) =>
            patch((el) => {
              el.content.headerRepeat = v
            })
          }
        />
      </Section>

      <Section title="Numbering">
        <SelectField
          label="Marker"
          value={numberStyle}
          onChange={(v) =>
            patch((el) => {
              const style = v as TableMarkerStyle
              el.content.numbering =
                style === 'none'
                  ? undefined
                  : {
                      style,
                      startAt: el.content.numbering
                        ? el.content.numbering.startAt
                        : 1
                    }
            })
          }
          options={NUMBER_OPTIONS}
        />
        {numberStyle !== 'none' && (
          <NumberField
            label="Start at"
            value={
              content.numbering && content.numbering.startAt
                ? content.numbering.startAt
                : 1
            }
            min={0}
            onChange={(n) =>
              patch((el) => {
                if (el.content.numbering) el.content.numbering.startAt = n
              })
            }
          />
        )}
      </Section>

      <Section title="Alignment">
        {content.headerRow && (
          <FieldRow label="Header">
            <div className="text-[10px] text-gray-400">per column below</div>
          </FieldRow>
        )}
        {content.columnWidths.map((_w, col) => (
          // eslint-disable-next-line react/no-array-index-key
          <FieldRow key={col} label={`Col ${col + 1}`}>
            <div className="flex flex-1 items-center justify-between">
              <AlignButtons
                value={columnAligns[col]}
                onChange={(a) => setColumnAlign(col, a)}
              />
              {content.headerRow && (
                <div className="flex items-center gap-1">
                  <span className="text-[9px] uppercase text-gray-300">
                    hdr
                  </span>
                  <AlignButtons
                    value={headerAligns[col]}
                    onChange={(a) => setHeaderAlign(col, a)}
                  />
                </div>
              )}
            </div>
          </FieldRow>
        ))}
        <SelectField
          label="Vertical"
          value={content.verticalAlign || 'top'}
          onChange={(v) =>
            patch((el) => {
              el.content.verticalAlign = v as VerticalAlign
            })
          }
          options={[
            { value: 'top', label: 'Top' },
            { value: 'middle', label: 'Middle' },
            { value: 'bottom', label: 'Bottom' }
          ]}
        />
      </Section>

      <Section title="Table style">
        <SelectField
          label="Borders"
          value={content.borderPreset || 'all'}
          onChange={(v) =>
            patch((el) => {
              el.content.borderPreset =
                v as TableElement['content']['borderPreset']
            })
          }
          options={[
            { value: 'all', label: 'All' },
            { value: 'outer', label: 'Outer only' },
            { value: 'rows', label: 'Rows only' },
            { value: 'none', label: 'None' }
          ]}
        />
        <ColorField
          label="Header fill"
          value={content.headerFill}
          allowNone
          onChange={(c) =>
            patch((el) => {
              el.content.headerFill = c
            })
          }
        />
        <ToggleField
          label="Zebra rows"
          checked={!!content.zebra}
          onChange={(v) =>
            patch((el) => {
              el.content.zebra = v
            })
          }
        />
      </Section>
    </>
  )
}

export default TableSection
