/**
 * Word-style colour button: icon with a colour bar underneath, opening a
 * dropdown of presets plus a native colour input for arbitrary values.
 */
import React, { useEffect, useRef, useState } from 'react'

import clsx from 'clsx'
import { IconType } from 'react-icons'

import { COLOR_PRESETS } from '../../models/constants'

interface ColorPickerButtonProps {
  icon: IconType
  label: string
  value: string | undefined
  onChange: (color: string | undefined) => void
  /** Show a "None" option (used for highlight / background). */
  allowNone?: boolean
  disabled?: boolean
  /**
   * Keep the text selection alive while picking (see ToolbarButton): the
   * trigger and the swatches preventDefault on mousedown so a selection in
   * a contentEditable survives until the colour command is applied.
   */
  preserveFocus?: boolean
}

function ColorPickerButton({
  icon: Icon,
  label,
  value,
  onChange,
  allowNone,
  disabled,
  preserveFocus
}: ColorPickerButtonProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const keepSelection = preserveFocus
    ? (e: React.MouseEvent) => e.preventDefault()
    : undefined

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
    <div ref={rootRef} className="relative">
      <button
        type="button"
        title={label}
        aria-label={label}
        disabled={disabled}
        onMouseDown={keepSelection}
        onClick={() => setOpen((v) => !v)}
        className={clsx(
          'flex h-7 w-7 flex-col items-center justify-center rounded text-gray-600 hover:bg-gray-100',
          disabled && 'cursor-not-allowed opacity-35 hover:bg-transparent'
        )}
      >
        <Icon size={14} />
        <span
          className="mt-0.5 h-[3px] w-4 rounded-sm border border-gray-200"
          style={{ backgroundColor: value || 'transparent' }}
        />
      </button>

      {open && (
        <div className="absolute left-0 top-8 z-50 w-40 rounded border border-gray-200 bg-white p-2 shadow-lg">
          <div className="grid grid-cols-8 gap-1">
            {COLOR_PRESETS.map((c) => (
              <button
                key={c}
                type="button"
                title={c}
                aria-label={`Colour ${c}`}
                className={clsx(
                  'h-4 w-4 rounded-sm border',
                  value === c
                    ? 'border-blue-500 ring-1 ring-blue-400'
                    : 'border-gray-200'
                )}
                style={{ backgroundColor: c }}
                onMouseDown={keepSelection}
                onClick={() => {
                  onChange(c)
                  setOpen(false)
                }}
              />
            ))}
          </div>
          <div className="mt-2 flex items-center justify-between gap-1">
            <label className="flex cursor-pointer items-center gap-1 text-[11px] text-gray-500 hover:text-gray-700">
              Custom
              <input
                type="color"
                value={value || '#000000'}
                className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                onChange={(e) => onChange(e.target.value)}
              />
            </label>
            {allowNone && (
              <button
                type="button"
                className="rounded px-1.5 py-0.5 text-[11px] text-gray-500 hover:bg-gray-100"
                onMouseDown={keepSelection}
                onClick={() => {
                  onChange(undefined)
                  setOpen(false)
                }}
              >
                None
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default ColorPickerButton
