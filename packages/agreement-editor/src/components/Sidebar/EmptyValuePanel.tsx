/**
 * "When a variable has no value" — the author's empty-value policy, edited in
 * the Variables tab next to the variables it talks about.
 *
 * Two levels, and both are the AUTHOR's call rather than the host catalog's:
 * a document-wide default, and a per-variable override for the ones that read
 * differently ("Not Applicable" for a missing NIC, blank for a middle name).
 *
 * The list is the variables THIS document uses, so the panel stays the size of
 * the agreement instead of the size of the host's catalog. A variable with no
 * override shows the default it inherits, which is what makes the effective
 * answer visible without opening anything.
 */
import React, { useMemo } from 'react'

import {
  DEFAULT_EMPTY_RULE,
  describeEmptyRule,
  EMPTY_VALUE_MODES
} from '../../models/emptyValues'
import { findVariable } from '../../models/variables'
import { useEditorStore } from '../../store/editorStore'
import { EmptyValueMode, EmptyValueRule } from '../../types/template.types'
import { usedVariables } from '../../utils/usedVariables'
import { SelectField, TextField } from '../Properties/fields'

const RuleEditor = ({
  rule,
  onChange
}: {
  rule: EmptyValueRule
  onChange: (rule: EmptyValueRule) => void
}) => (
  <>
    <SelectField
      label="Show"
      value={rule.mode}
      onChange={(v) => onChange({ ...rule, mode: v as EmptyValueMode })}
      options={EMPTY_VALUE_MODES.map((m) => ({
        value: m.mode,
        label: m.label
      }))}
    />
    {rule.mode === 'text' && (
      <TextField
        label="Text"
        value={rule.text || ''}
        placeholder="Not Applicable"
        onChange={(v) => onChange({ mode: 'text', text: v })}
      />
    )}
  </>
)

function EmptyValuePanel() {
  const template = useEditorStore((s) => s.template)
  const policy = template.emptyValues
  const fallback = policy?.default ?? DEFAULT_EMPTY_RULE
  const setDefault = useEditorStore((s) => s.setEmptyValueDefault)
  const setOverride = useEditorStore((s) => s.setEmptyValueOverride)

  const used = useMemo(() => usedVariables(template), [template])

  return (
    <div className="space-y-2 border-b border-gray-200 bg-gray-50 p-2">
      <div className="text-[11px] font-medium text-gray-600">
        When a variable has no value
      </div>

      <div className="space-y-1 rounded border border-gray-200 bg-white p-2">
        <RuleEditor rule={fallback} onChange={setDefault} />
        <p className="text-[10px] leading-snug text-gray-400">
          Applies wherever the runtime data is missing or blank — paragraphs,
          tables, and every repetition of a loop. Blocks past the data in a
          signature area stay blank whatever this says: those are the lines
          somebody signs by hand.
        </p>
      </div>

      {used.length > 0 && (
        <div className="space-y-1">
          <div className="text-[10px] uppercase tracking-wide text-gray-400">
            Used in this document
          </div>
          {used.map((entry) => {
            const override = policy?.byPath && policy.byPath[entry.path]
            const effective = override ?? fallback
            return (
              <div
                key={entry.path}
                className="space-y-1 rounded border border-gray-200 bg-white p-1.5"
              >
                <div className="flex items-center gap-1">
                  <span className="truncate font-mono text-[10px] text-indigo-600">
                    {`{{${entry.path}}}`}
                  </span>
                  {entry.inLoop && (
                    <span className="flex-none rounded bg-indigo-50 px-1 text-[9px] text-indigo-500">
                      loop
                    </span>
                  )}
                  <span className="ml-auto flex-none text-[9px] text-gray-400">
                    {findVariable(entry.path)?.label || entry.usedIn.join(', ')}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <select
                    className="h-6 min-w-0 flex-1 rounded border border-gray-200 bg-white px-1 text-[11px] text-gray-700 focus:border-blue-400 focus:outline-none"
                    value={override ? override.mode : ''}
                    onChange={(e) =>
                      setOverride(
                        entry.path,
                        e.target.value
                          ? {
                              mode: e.target.value as EmptyValueMode,
                              text: override?.text
                            }
                          : undefined
                      )
                    }
                  >
                    <option value="">
                      {`Document default — ${describeEmptyRule(fallback)}`}
                    </option>
                    {EMPTY_VALUE_MODES.map((m) => (
                      <option key={m.mode} value={m.mode}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  {effective.mode === 'text' && (
                    <input
                      className="h-6 w-24 flex-none rounded border border-gray-200 bg-white px-1.5 text-[11px] text-gray-700 focus:border-blue-400 focus:outline-none"
                      value={
                        override
                          ? override.text || ''
                          : fallback.text || ''
                      }
                      placeholder="Not Applicable"
                      onChange={(e) =>
                        override
                          ? setOverride(entry.path, {
                              mode: 'text',
                              text: e.target.value
                            })
                          : setDefault({ mode: 'text', text: e.target.value })
                      }
                    />
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default EmptyValuePanel
