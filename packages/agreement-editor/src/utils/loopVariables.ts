/**
 * Loop-local variables for a repeating text element — the tokens that only
 * make sense inside a loop and are NOT part of the host JSON catalog:
 *  - the repeat collection's item fields ({{name}}, {{nic}}, …),
 *  - the built-in iteration tokens {{index}} / {{ordinal}},
 *  - the element's user-defined {{sequence}} variables.
 *
 * Shared by the inline picker (what you can insert) and the right-panel
 * "Change variable" dropdown (what you can switch a chip to) so the two never
 * disagree about which tokens are valid.
 */
import { findCollection } from '../models/collections'
import {
  customVariableDef,
  getCustomVariables
} from '../models/customVariables'
import { VariableGroup } from '../models/variables'
import { TextElement } from '../types/template.types'

/** Loop-scoped author-defined variables (sequence/accumulator/…), if any. */
export const customLoopVariableGroup = (): VariableGroup | null => {
  const loopVars = getCustomVariables()
    .filter((v) => v.scope === 'loop' && v.name)
    .map(customVariableDef)
  return loopVars.length ? { name: 'Custom (loop)', variables: loopVars } : null
}

export const loopVariableGroups = (element: TextElement): VariableGroup[] => {
  const { repeat } = element
  if (!repeat || !repeat.enabled) return []

  const groups: VariableGroup[] = []

  const collection = findCollection(repeat.collection)
  const fields = (collection ? collection.fields : []).map((f) => ({
    path: f.path,
    label: `${f.label} (this item)`,
    sample: f.samples[0] || ''
  }))
  const loopVars = fields.concat([
    { path: 'index', label: 'Iteration number', sample: '1' },
    { path: 'ordinal', label: 'Iteration ordinal', sample: '1st' }
  ])
  // Named after the bound collection: these are the tokens that CHANGE per
  // repetition, and the author needs to see which list they come from.
  if (loopVars.length) {
    groups.push({
      name: collection ? `Loop: ${collection.label}` : 'Loop',
      variables: loopVars
    })
  }

  const sequences = repeat.sequences
    .filter((s) => s.name)
    .map((s) => ({ path: s.name, label: s.name, sample: s.values[0] || '' }))
  if (sequences.length) groups.push({ name: 'Sequences', variables: sequences })

  const custom = customLoopVariableGroup()
  if (custom) groups.push(custom)

  return groups
}
