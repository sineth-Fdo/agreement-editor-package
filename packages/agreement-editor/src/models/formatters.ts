/**
 * Formatter registry (Strategy pattern).
 *
 * A formatter describes HOW the backend should present a runtime value
 * (currency, date, upper case…). The editor only needs each formatter's
 * metadata (label + option fields for the properties panel) and a sample
 * implementation for Preview mode — the authoritative implementation lives
 * in the backend. `registerFormatter` lets hosts add their own without
 * touching editor code.
 */
import { FormatterId } from '../types/template.types'

export interface FormatterOptionField {
  key: string
  label: string
  placeholder?: string
}

export interface FormatterDefinition {
  id: FormatterId
  label: string
  /** Extra options shown in the panel when this formatter is selected. */
  options: FormatterOptionField[]
  /** Best-effort preview implementation for the editor's sample rendering. */
  applySample: (value: string, options?: Record<string, string>) => string
}

const titleCase = (s: string): string =>
  s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())

const ordinal = (n: number): string => {
  const rem10 = n % 10
  const rem100 = n % 100
  if (rem10 === 1 && rem100 !== 11) return `${n}st`
  if (rem10 === 2 && rem100 !== 12) return `${n}nd`
  if (rem10 === 3 && rem100 !== 13) return `${n}rd`
  return `${n}th`
}

const BUILT_IN: FormatterDefinition[] = [
  {
    id: 'uppercase',
    label: 'Upper Case',
    options: [],
    applySample: (v) => v.toUpperCase()
  },
  {
    id: 'lowercase',
    label: 'Lower Case',
    options: [],
    applySample: (v) => v.toLowerCase()
  },
  {
    id: 'titlecase',
    label: 'Title Case',
    options: [],
    applySample: (v) => titleCase(v)
  },
  {
    id: 'currency',
    label: 'Currency',
    options: [
      { key: 'symbol', label: 'Symbol', placeholder: 'Rs.' },
      { key: 'decimals', label: 'Decimals', placeholder: '2' }
    ],
    applySample: (v, o) => {
      const n = parseFloat(v.replace(/[^\d.-]/g, ''))
      if (Number.isNaN(n)) return v
      const decimals = o && o.decimals ? parseInt(o.decimals, 10) : 2
      const formatted = n.toLocaleString('en-US', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals
      })
      return `${(o && o.symbol) || 'Rs.'} ${formatted}`
    }
  },
  {
    id: 'date',
    label: 'Date',
    options: [{ key: 'format', label: 'Format', placeholder: 'DD/MM/YYYY' }],
    applySample: (v) => v
  },
  {
    id: 'percentage',
    label: 'Percentage',
    options: [{ key: 'decimals', label: 'Decimals', placeholder: '2' }],
    applySample: (v) => {
      const n = parseFloat(v.replace(/[^\d.-]/g, ''))
      return Number.isNaN(n) ? v : `${n}%`
    }
  },
  {
    id: 'ordinal',
    label: 'Ordinal',
    options: [],
    applySample: (v) => {
      const n = parseInt(v, 10)
      return Number.isNaN(n) ? v : ordinal(n)
    }
  },
  {
    id: 'phone',
    label: 'Phone',
    options: [
      { key: 'pattern', label: 'Pattern', placeholder: '+94 ## ### ####' }
    ],
    applySample: (v) => v
  },
  {
    id: 'nic',
    label: 'NIC',
    options: [],
    applySample: (v) => v.toUpperCase()
  },
  {
    id: 'custom',
    label: 'Custom',
    options: [
      {
        key: 'expression',
        label: 'Expression',
        placeholder: 'backend-defined expression'
      }
    ],
    applySample: (v) => v
  }
]

const registry = new Map<string, FormatterDefinition>(
  BUILT_IN.map((f) => [f.id, f])
)

/** Hosts may add project-specific formatters without touching editor code. */
export const registerFormatter = (def: FormatterDefinition): void => {
  registry.set(def.id, def)
}

export const getFormatters = (): FormatterDefinition[] =>
  Array.from(registry.values())

export const findFormatter = (
  id: string | undefined
): FormatterDefinition | undefined => (id ? registry.get(id) : undefined)

/** Preview helper: applies a formatter's sample implementation if it exists. */
export const applySampleFormat = (
  value: string,
  id?: FormatterId,
  options?: Record<string, string>
): string => {
  const def = findFormatter(id)
  return def ? def.applySample(value, options) : value
}
