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
import { customVariableSample } from './customVariables'
import { withEmptyValue } from './emptyValues'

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

/**
 * Sample value for preview: the host catalog first, then author-defined
 * variables, then the document's empty-value rule for this path.
 *
 * `itemIndex` is the loop iteration being rendered, so a custom SEQUENCE
 * variable advances with the loop instead of repeating its first value.
 *
 * A catalogued variable with a BLANK sample is missing data, not a value, and
 * goes through the same rule — that is what makes "show Not Applicable where
 * there is nothing" true everywhere rather than only for paths the host forgot
 * to publish.
 */
export const sampleValue = (path: string, itemIndex?: number): string => {
  const def = findVariable(path)
  const custom = def ? undefined : customVariableSample(path, itemIndex)
  const known = !!def || custom !== undefined
  // With no policy configured the surface keeps its historic answer: a
  // catalogued variable that is simply blank renders blank, while a path
  // nothing answers to stays visible as its own token.
  return withEmptyValue(path, def ? def.sample : custom, known ? '' : `{{${path}}}`)
}
