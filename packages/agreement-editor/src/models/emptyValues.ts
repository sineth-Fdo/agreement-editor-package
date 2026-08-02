/**
 * "What shows where there is no value" — the document's empty-value policy.
 *
 * A module-level registry like the variable and collection catalogs, so the
 * pure resolvers (preview text, loop items, signature blocks, the export
 * engine) all answer the same way. `<AgreementEditor>` installs the template's
 * policy during render.
 *
 * The policy is TEMPLATE data, deliberately NOT part of the host's variable
 * JSON: the catalog says what a variable IS, the author says what this
 * document prints when it turns up empty. The same `{{customer.nic}}` reads
 * "Not Applicable" on one form and stays blank on another, and neither choice
 * belongs to the backend.
 *
 * Until an author sets a policy there is none, and every surface keeps the
 * behaviour it always had — an unknown path stays visible as its own token, a
 * blank value stays blank. That is why `emptyValueRule` returns undefined
 * rather than a default rule: "not configured" and "configured as `token`" are
 * different answers.
 */
import {
  EmptyValueMode,
  EmptyValuePolicy,
  EmptyValueRule
} from '../types/template.types'

/** What the panel offers first: an unresolved variable stays visible. */
export const DEFAULT_EMPTY_RULE: EmptyValueRule = { mode: 'token' }

let active: EmptyValuePolicy | undefined

export const setEmptyValuePolicy = (policy?: EmptyValuePolicy): void => {
  active = policy
}

export const getEmptyValuePolicy = (): EmptyValuePolicy | undefined => active

/**
 * The rule in force for one variable path — its own override, else the
 * document default — or undefined when the author has configured neither.
 */
export const emptyValueRule = (path: string): EmptyValueRule | undefined => {
  if (!active) return undefined
  return (active.byPath && active.byPath[path]) || active.default
}

/** The text a rule prints for `path`. */
export const emptyValueText = (
  path: string,
  rule: EmptyValueRule
): string => {
  if (rule.mode === 'empty') return ''
  if (rule.mode === 'text') return rule.text ?? ''
  return `{{${path}}}`
}

/** True when this value needs the empty-value rule applied to it. */
export const isMissingValue = (value: string | undefined): boolean =>
  value === undefined || value.trim() === ''

/**
 * The value to render: `value` when it holds something, otherwise the author's
 * empty-value text — or `unset`, the surface's own historic answer, when no
 * rule has been configured.
 *
 * Every preview surface funnels through this, so one variable cannot print
 * "N/A" in a paragraph and nothing in a table cell.
 */
export const withEmptyValue = (
  path: string,
  value: string | undefined,
  unset = ''
): string => {
  if (!isMissingValue(value)) return value as string
  const rule = emptyValueRule(path)
  return rule ? emptyValueText(path, rule) : unset
}

/** Modes offered in the UI, in the order they are shown. */
export const EMPTY_VALUE_MODES: { mode: EmptyValueMode; label: string }[] = [
  { mode: 'token', label: 'Show the token' },
  { mode: 'empty', label: 'Leave empty' },
  { mode: 'text', label: 'Show text' }
]

/** One-line description of a rule, for the panel. */
export const describeEmptyRule = (rule: EmptyValueRule): string => {
  if (rule.mode === 'empty') return 'Leave empty'
  if (rule.mode === 'text') return `Show “${rule.text || ''}”`
  return 'Show the token'
}
