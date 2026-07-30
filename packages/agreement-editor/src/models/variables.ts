/**
 * Runtime-variable catalog.
 *
 * ARCHITECTURE: the editor never reads a static list directly — everything
 * goes through the small registry at the bottom (`getVariableCatalog` /
 * `setVariableCatalog`). There are NO built-in variables: the whole catalog
 * is supplied by the host application through the `variables` prop of
 * <AgreementEditor> (typically loaded from JSON). Until the host installs a
 * catalog — or when it installs an empty one — the catalog is empty and the
 * variable surfaces render a "no variables" message.
 */
import { findCustomVariable } from './customVariables'
import { applySampleFormat } from './formatters'
import { CustomVariable } from '../types/template.types'

export interface VariableDefinition {
  path: string
  label: string
  /** Sample value used by the Preview mode. */
  sample: string
}

export interface VariableGroup {
  name: string
  variables: VariableDefinition[]
}

/* ------------------------------------------------------------------ */
/* Catalog registry                                                     */
/* ------------------------------------------------------------------ */

const flatten = (groups: VariableGroup[]): VariableDefinition[] =>
  groups.reduce<VariableDefinition[]>((acc, g) => acc.concat(g.variables), [])

let activeCatalog: VariableGroup[] = []
let activeFlat: VariableDefinition[] = []

/**
 * Installs the host application's catalog. Passing nothing (or an empty
 * array) clears it — the editor keeps NO defaults of its own. Called by
 * <AgreementEditor> during render, before any child reads it. Module-level
 * (not React state) so pure utilities like the HTML export and preview
 * resolution can use it too.
 */
export const setVariableCatalog = (groups?: VariableGroup[]): void => {
  activeCatalog = groups ?? []
  activeFlat = flatten(activeCatalog)
}

export const getVariableCatalog = (): VariableGroup[] => activeCatalog

export const findVariable = (path: string): VariableDefinition | undefined =>
  activeFlat.find((v) => v.path === path)

/** Best-effort preview value for an author-defined variable. */
const customSample = (v: CustomVariable): string => {
  const raw =
    v.kind === 'constant'
      ? v.value || ''
      : v.kind === 'sequence'
        ? (v.values && v.values[0]) || ''
        : // computed / accumulator are backend-evaluated — show the label.
          v.label || v.name
  return v.format
    ? applySampleFormat(raw, v.format.type, v.format.options)
    : raw
}

/**
 * Sample value for preview: the host catalog first, then author-defined
 * variables; unknown paths stay visible as raw tokens.
 */
export const sampleValue = (path: string): string => {
  const def = findVariable(path)
  if (def) return def.sample
  const custom = findCustomVariable(path)
  if (custom) return customSample(custom)
  return `{{${path}}}`
}
