/**
 * Right-panel view shown while a text element is being edited AND the user has
 * word(s) selected. It styles JUST the selection (not the whole element).
 *
 * Every control preserves focus (onMouseDown preventDefault) so clicking it
 * never collapses the contentEditable selection — the same trick the toolbar
 * uses. Changes leave inline-styled DOM that commits to runs on blur.
 */
import React, { useEffect, useRef, useState } from 'react'

import {
  MdFormatBold,
  MdFormatItalic,
  MdFormatUnderlined,
  MdFormatColorText,
  MdHighlight,
  MdExpandMore
} from 'react-icons/md'

import { FONT_FAMILIES, FONT_SIZES } from '../../models/constants'
import {
  getVariableCatalog,
  VariableDefinition,
  VariableGroup
} from '../../models/variables'
import {
  changeTokenChip,
  queryToggle,
  selectedTokenChip,
  setSelectionColor,
  setSelectionFontFamily,
  setSelectionFontSize,
  setSelectionHighlight,
  styleChip,
  toggleChipStyle,
  toggleInline
} from '../../utils/selectionFormat'
import ColorPickerButton from '../Toolbar/ColorPickerButton'
import ToolbarButton from '../Toolbar/ToolbarButton'

/** Focus-preserving dropdown — a native <select> would steal focus and drop the selection. */
function PickerDropdown({
  label,
  options,
  onPick
}: {
  label: string
  options: { value: string; label: string }[]
  onPick: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const keep = (e: React.MouseEvent) => e.preventDefault()

  useEffect(() => {
    if (!open) return undefined
    const close = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node))
        setOpen(false)
    }
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])

  return (
    <div ref={rootRef} className="relative flex-1">
      <button
        type="button"
        onMouseDown={keep}
        onClick={() => setOpen((v) => !v)}
        className="flex h-7 w-full items-center justify-between gap-1 rounded border border-gray-200 bg-white px-2 text-xs text-gray-700 hover:border-gray-300"
      >
        <span className="truncate">{label}</span>
        <MdExpandMore size={14} className="shrink-0 text-gray-400" />
      </button>
      {open && (
        <div className="absolute left-0 top-8 z-50 max-h-64 w-full overflow-y-auto rounded border border-gray-200 bg-white py-1 shadow-lg">
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              onMouseDown={keep}
              onClick={() => {
                onPick(o.value)
                setOpen(false)
              }}
              className="block w-full px-2 py-1 text-left text-xs text-gray-700 hover:bg-blue-50"
              style={{ fontFamily: o.value }}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function TextSelectionPanel({
  selectedText,
  tokenPath,
  extraGroups = []
}: {
  selectedText: string
  tokenPath: string | null
  extraGroups?: VariableGroup[]
}) {
  const isVariable = tokenPath !== null
  // Loop-local groups (sequences, item fields…) first, then the host catalog,
  // so a chip pointing at a sequence variable is offered and marked "known".
  const allGroups = extraGroups.concat(getVariableCatalog())
  const allVariables = allGroups.reduce<VariableDefinition[]>(
    (acc, g) => acc.concat(g.variables),
    []
  )
  const findDef = (path: string): VariableDefinition | undefined =>
    allVariables.find((v) => v.path === path)

  const variableOptions = allVariables.map((v) => ({
    value: v.path,
    label: v.label
  }))
  const currentLabel = tokenPath ? (findDef(tokenPath)?.label ?? tokenPath) : ''

  const changeVariable = (path: string) => {
    const chip = selectedTokenChip()
    if (chip) changeTokenChip(chip, path, findDef(path)?.label ?? path)
  }

  // A selected chip is styled directly (inline beats the .ae-token class);
  // plain text selections keep the wrap / execCommand path.
  const bold = () => {
    const chip = selectedTokenChip()
    if (chip) toggleChipStyle(chip, 'fontWeight', 'bold')
    else toggleInline('bold')
  }
  const italic = () => {
    const chip = selectedTokenChip()
    if (chip) toggleChipStyle(chip, 'fontStyle', 'italic')
    else toggleInline('italic')
  }
  const underline = () => {
    const chip = selectedTokenChip()
    if (chip) toggleChipStyle(chip, 'textDecoration', 'underline')
    else toggleInline('underline')
  }
  const color = (c: string | undefined) => {
    if (!c) return
    const chip = selectedTokenChip()
    if (chip) styleChip(chip, { color: c })
    else setSelectionColor(c)
  }
  const highlight = (c: string | undefined) => {
    const chip = selectedTokenChip()
    if (chip) styleChip(chip, { backgroundColor: c || '' })
    else setSelectionHighlight(c)
  }
  const fontFamily = (v: string) => {
    const chip = selectedTokenChip()
    if (chip) styleChip(chip, { fontFamily: v })
    else setSelectionFontFamily(v)
  }
  const fontSize = (v: string) => {
    const chip = selectedTokenChip()
    if (chip) styleChip(chip, { fontSize: `${v}px` })
    else setSelectionFontSize(Number(v))
  }

  // Active toggle state: read the chip's inline style, else query the selection.
  const chipNow = isVariable ? selectedTokenChip() : null
  const isOn = (
    toggle: 'bold' | 'italic' | 'underline',
    prop: 'fontWeight' | 'fontStyle' | 'textDecoration',
    on: string
  ): boolean =>
    chipNow ? chipNow.style[prop].includes(on) : queryToggle(toggle)

  return (
    <div data-selection-panel>
      <div className="border-b border-gray-100 px-3 py-2">
        <div className="text-xs font-medium text-gray-700">
          {isVariable ? 'Variable' : 'Text selection'}
        </div>
        <div className="mt-0.5 truncate font-mono text-[10px] text-indigo-500">
          {isVariable ? `{{${tokenPath}}}` : `“${selectedText}”`}
        </div>
      </div>

      {isVariable && (
        <div className="border-b border-gray-100 px-3 py-3">
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-gray-400">
            Change variable
          </div>
          <PickerDropdown
            label={currentLabel}
            options={variableOptions}
            onPick={changeVariable}
          />
          {tokenPath && !findDef(tokenPath) && (
            <p className="mt-1.5 text-[10px] leading-snug text-amber-600">
              Not in the current catalog — pick a replacement above.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-col gap-3 px-3 py-3">
        <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">
          {isVariable ? 'Variable style' : 'Formatting'}
        </div>
        {/* B / I / U + colours */}
        <div className="flex items-center gap-0.5">
          <ToolbarButton
            icon={MdFormatBold}
            label="Bold"
            preserveFocus
            active={isOn('bold', 'fontWeight', 'bold')}
            onClick={bold}
          />
          <ToolbarButton
            icon={MdFormatItalic}
            label="Italic"
            preserveFocus
            active={isOn('italic', 'fontStyle', 'italic')}
            onClick={italic}
          />
          <ToolbarButton
            icon={MdFormatUnderlined}
            label="Underline"
            preserveFocus
            active={isOn('underline', 'textDecoration', 'underline')}
            onClick={underline}
          />
          <div className="mx-1 h-5 w-px bg-gray-200" />
          <ColorPickerButton
            icon={MdFormatColorText}
            label="Text colour"
            preserveFocus
            value={undefined}
            onChange={color}
          />
          <ColorPickerButton
            icon={MdHighlight}
            label="Highlight"
            allowNone
            preserveFocus
            value={undefined}
            onChange={highlight}
          />
        </div>

        {/* Font family + size */}
        <div className="flex items-center gap-1.5">
          <PickerDropdown
            label="Font"
            options={FONT_FAMILIES.map((f) => ({ value: f, label: f }))}
            onPick={fontFamily}
          />
          <div className="w-16 flex-none">
            <PickerDropdown
              label="Size"
              options={FONT_SIZES.map((s) => ({
                value: String(s),
                label: `${s}`
              }))}
              onPick={fontSize}
            />
          </div>
        </div>

        <p className="text-[10px] leading-snug text-gray-400">
          {isVariable
            ? 'Styling applies to this variable. Click away to keep it.'
            : 'Styling applies to the highlighted text only. Click away to keep it.'}
        </p>
      </div>
    </div>
  )
}

export default TextSelectionPanel
