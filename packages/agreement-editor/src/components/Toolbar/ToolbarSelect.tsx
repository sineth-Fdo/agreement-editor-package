import React from 'react'

interface ToolbarSelectProps {
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
  title: string
  width?: number
  disabled?: boolean
}

function ToolbarSelect({
  value,
  onChange,
  options,
  title,
  width,
  disabled
}: ToolbarSelectProps) {
  return (
    <select
      title={title}
      aria-label={title}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      className="h-7 rounded border border-gray-200 bg-white px-1 text-xs text-gray-700 focus:border-blue-400 focus:outline-none disabled:opacity-35"
      style={{ width }}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

export default ToolbarSelect
