/**
 * Template-authored variable registry (module-level, mirrors variables.ts /
 * collections.ts). These variables live in the TEMPLATE (not a host prop), so
 * <AgreementEditor> re-installs them here whenever the template changes — that
 * way the pure utilities (preview resolution, HTML export) can read the latest
 * definitions without going through React state.
 */
import { applySampleFormat } from './formatters'
import { CustomVariable } from '../types/template.types'

let active: CustomVariable[] = []

export const setCustomVariables = (vars?: CustomVariable[]): void => {
  active = vars ? vars.slice() : []
}

export const getCustomVariables = (): CustomVariable[] => active

export const findCustomVariable = (name: string): CustomVariable | undefined =>
  active.find((v) => v.name === name)

/** Custom variables offered in a given context (loop-scoped ones only in loops). */
export const customVariablesForScope = (inLoop: boolean): CustomVariable[] =>
  active.filter((v) => v.scope === 'global' || inLoop)

/**
 * Preview value of an author-defined variable, for iteration `itemIndex`
 * (0-based; omit it outside a loop).
 *
 * A SEQUENCE is "one value per repetition" — that is its whole purpose — so it
 * has to be read at the iteration being rendered. Reading `values[0]`
 * everywhere printed the first value against every item and made the variable
 * look broken. Past the end of the list there is no value: the caller applies
 * the empty-value rule rather than wrapping round to somebody else's value.
 *
 * `computed` and `accumulator` are evaluated by the BACKEND from the exported
 * manifest — the editor has no runtime data to fold — so Preview shows their
 * label, which is what tells the author the value arrives later.
 */
export const customVariableValue = (
  v: CustomVariable,
  itemIndex?: number
): string => {
  const raw =
    v.kind === 'constant'
      ? v.value || ''
      : v.kind === 'sequence'
        ? ((v.values || [])[itemIndex ?? 0] ?? '')
        : v.label || v.name
  return v.format
    ? applySampleFormat(raw, v.format.type, v.format.options)
    : raw
}

/**
 * Preview value for a token that may name a custom variable, or undefined when
 * it names none. Shared by the global resolver and every loop resolver so a
 * sequence advances identically in a paragraph, a table row and a signature
 * block.
 */
export const customVariableSample = (
  name: string,
  itemIndex?: number
): string | undefined => {
  const v = findCustomVariable(name)
  return v ? customVariableValue(v, itemIndex) : undefined
}

/** Maps a custom variable to the picker's {path,label,sample} shape. */
export const customVariableDef = (
  v: CustomVariable
): { path: string; label: string; sample: string } => ({
  path: v.name,
  label: v.label || v.name,
  sample: customVariableValue(v)
})
