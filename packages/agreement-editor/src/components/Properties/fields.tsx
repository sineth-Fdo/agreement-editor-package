/**
 * Small controlled form primitives shared by every properties section.
 */
import React from 'react'

const labelCls = 'w-20 flex-none text-[11px] text-gray-500'
const inputCls =
  'h-6 w-full min-w-0 rounded border border-gray-200 bg-white px-1.5 text-xs text-gray-700 focus:border-blue-400 focus:outline-none'

interface RowProps {
  label: string
  children: React.ReactNode
}

export function FieldRow({ label, children }: RowProps) {
  return (
    <label className="flex items-center gap-2">
      <span className={labelCls}>{label}</span>
      {children}
    </label>
  )
}

interface NumberFieldProps {
  label: string
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
}

export function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step
}: NumberFieldProps) {
  return (
    <FieldRow label={label}>
      <input
        type="number"
        className={inputCls}
        value={Number.isFinite(value) ? value : 0}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const n = Number(e.target.value)
          if (!Number.isNaN(n)) onChange(n)
        }}
      />
    </FieldRow>
  )
}

interface TextFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  /** Suggestions offered as a datalist; the field stays free-text. */
  options?: string[]
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  options
}: TextFieldProps) {
  const listId = React.useId()
  return (
    <FieldRow label={label}>
      <input
        type="text"
        className={inputCls}
        value={value}
        placeholder={placeholder}
        list={options && options.length ? listId : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {options && options.length > 0 && (
        <datalist id={listId}>
          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </datalist>
      )}
    </FieldRow>
  )
}

interface TextAreaFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  rows?: number
}

export function TextAreaField({
  label,
  value,
  onChange,
  rows = 4
}: TextAreaFieldProps) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] text-gray-500">{label}</span>
      <textarea
        className="w-full rounded border border-gray-200 bg-white px-1.5 py-1 text-xs text-gray-700 focus:border-blue-400 focus:outline-none"
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}

interface SelectFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
}

export function SelectField({
  label,
  value,
  onChange,
  options
}: SelectFieldProps) {
  return (
    <FieldRow label={label}>
      <select
        className={inputCls}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </FieldRow>
  )
}

interface ColorFieldProps {
  label: string
  value: string | undefined
  onChange: (value: string | undefined) => void
  allowNone?: boolean
}

export function ColorField({
  label,
  value,
  onChange,
  allowNone
}: ColorFieldProps) {
  return (
    <FieldRow label={label}>
      <div className="flex w-full items-center gap-1.5">
        <input
          type="color"
          className="h-6 w-8 cursor-pointer rounded border border-gray-200 bg-white p-0.5"
          value={value || '#000000'}
          onChange={(e) => onChange(e.target.value)}
        />
        <span className="flex-1 truncate font-mono text-[10px] text-gray-400">
          {value || 'none'}
        </span>
        {allowNone && value && (
          <button
            type="button"
            className="rounded px-1 text-[10px] text-gray-400 hover:bg-gray-100 hover:text-gray-600"
            onClick={() => onChange(undefined)}
          >
            clear
          </button>
        )}
      </div>
    </FieldRow>
  )
}

interface ToggleFieldProps {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}

export function ToggleField({ label, checked, onChange }: ToggleFieldProps) {
  return (
    <label className="flex cursor-pointer items-center gap-2">
      <span className={labelCls}>{label}</span>
      <input
        type="checkbox"
        className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-400"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  )
}
