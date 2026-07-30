/**
 * Template-authored variable registry (module-level, mirrors variables.ts /
 * collections.ts). These variables live in the TEMPLATE (not a host prop), so
 * <AgreementEditor> re-installs them here whenever the template changes — that
 * way the pure utilities (preview resolution, HTML export) can read the latest
 * definitions without going through React state.
 */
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

/** Maps a custom variable to the picker's {path,label,sample} shape. */
export const customVariableDef = (
  v: CustomVariable
): { path: string; label: string; sample: string } => ({
  path: v.name,
  label: v.label || v.name,
  sample: v.value || (v.values && v.values[0]) || ''
})
