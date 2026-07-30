/**
 * Visual rule builder — every element can carry business rules
 * (visibility, conditional text, value mapping, formatter) built entirely
 * from dropdowns and inputs; no raw JSON editing. Rules are exported as
 * {{R_x}} entries in the manifest for the backend to evaluate.
 */
import React from 'react'

import { MdAdd, MdDeleteOutline } from 'react-icons/md'
import { v4 as uuid } from 'uuid'

import { FieldRow, SelectField, TextField, ToggleField } from './fields'
import Section from './Section'
import { usePatch } from './usePatch'
import { findFormatter, getFormatters } from '../../models/formatters'
import { getVariableCatalog } from '../../models/variables'
import {
  AgreementElement,
  ConditionGroup,
  ConditionOperator,
  ElementRule,
  FormatterId,
  RuleType
} from '../../types/template.types'

const inputCls =
  'h-6 w-full min-w-0 rounded border border-gray-200 bg-white px-1.5 text-xs text-gray-700 focus:border-blue-400 focus:outline-none'

const OPERATORS: { value: ConditionOperator; label: string }[] = [
  { value: 'eq', label: '=' },
  { value: 'neq', label: '≠' },
  { value: 'gt', label: '>' },
  { value: 'gte', label: '≥' },
  { value: 'lt', label: '<' },
  { value: 'lte', label: '≤' },
  { value: 'contains', label: 'contains' },
  { value: 'startsWith', label: 'starts with' },
  { value: 'empty', label: 'is empty' },
  { value: 'notEmpty', label: 'is not empty' }
]

const RULE_LABELS: Record<RuleType, string> = {
  visibility: 'Visibility',
  conditionalText: 'Conditional Text',
  mapping: 'Value Mapping',
  formatter: 'Formatter'
}

const emptyGroup = (): ConditionGroup => ({
  combinator: 'and',
  conditions: [
    { id: uuid(), variable: 'loan.amount', operator: 'gt', value: '' }
  ]
})

const createRule = (type: RuleType): ElementRule => {
  const base = { id: uuid(), name: RULE_LABELS[type], enabled: true }
  switch (type) {
    case 'visibility':
      return { ...base, type, when: emptyGroup(), action: 'show' }
    case 'conditionalText':
      return { ...base, type, when: emptyGroup(), thenText: '', elseText: '' }
    case 'mapping':
      return {
        ...base,
        type,
        variable: 'loan.repaymentFrequency',
        cases: [{ id: uuid(), when: '', then: '' }],
        defaultValue: ''
      }
    case 'formatter':
      return { ...base, type, variable: 'loan.amount', formatter: 'currency' }
    default:
      throw new Error(`Unknown rule type: ${type}`)
  }
}

function VariableSelect({
  value,
  onChange
}: {
  value: string
  onChange: (path: string) => void
}) {
  const catalog = getVariableCatalog()
  const known = catalog.some((g) => g.variables.some((v) => v.path === value))
  return (
    <select
      className={inputCls}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {!known && value && <option value={value}>{value}</option>}
      {catalog.map((group) => (
        <optgroup key={group.name} label={group.name}>
          {group.variables.map((v) => (
            <option key={v.path} value={v.path}>
              {v.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  )
}

/** Shared editor for a condition group: WHEN [all/any] of the rows match. */
function ConditionGroupEditor({
  group,
  onChange
}: {
  group: ConditionGroup
  onChange: (next: ConditionGroup) => void
}) {
  const setCondition = (
    index: number,
    patch: Partial<ConditionGroup['conditions'][number]>
  ) => {
    const conditions = group.conditions.map((c, i) =>
      i === index ? { ...c, ...patch } : c
    )
    onChange({ ...group, conditions })
  }

  return (
    <div className="space-y-1">
      {group.conditions.length > 1 && (
        <FieldRow label="Match">
          <select
            className={inputCls}
            value={group.combinator}
            onChange={(e) =>
              onChange({
                ...group,
                combinator: e.target.value as 'and' | 'or'
              })
            }
          >
            <option value="and">All conditions (AND)</option>
            <option value="or">Any condition (OR)</option>
          </select>
        </FieldRow>
      )}
      {group.conditions.map((condition, index) => {
        const noValue =
          condition.operator === 'empty' || condition.operator === 'notEmpty'
        return (
          <div
            key={condition.id}
            className="space-y-1 rounded border border-gray-100 bg-white p-1.5"
          >
            <VariableSelect
              value={condition.variable}
              onChange={(v) => setCondition(index, { variable: v })}
            />
            <div className="flex items-center gap-1">
              <select
                className={`${inputCls} w-24 flex-none`}
                value={condition.operator}
                onChange={(e) =>
                  setCondition(index, {
                    operator: e.target.value as ConditionOperator
                  })
                }
              >
                {OPERATORS.map((op) => (
                  <option key={op.value} value={op.value}>
                    {op.label}
                  </option>
                ))}
              </select>
              {!noValue && (
                <input
                  className={inputCls}
                  value={condition.value}
                  placeholder="value"
                  onChange={(e) =>
                    setCondition(index, { value: e.target.value })
                  }
                />
              )}
              <button
                type="button"
                title="Remove condition"
                className="h-6 w-6 flex-none rounded border border-gray-200 text-xs text-gray-500 hover:bg-red-50 hover:text-red-500"
                onClick={() =>
                  onChange({
                    ...group,
                    conditions: group.conditions.filter((_c, i) => i !== index)
                  })
                }
              >
                ×
              </button>
            </div>
          </div>
        )
      })}
      <button
        type="button"
        className="h-6 w-full rounded border border-dashed border-gray-300 text-xs text-gray-500 hover:bg-gray-50"
        onClick={() =>
          onChange({
            ...group,
            conditions: [
              ...group.conditions,
              { id: uuid(), variable: 'loan.amount', operator: 'eq', value: '' }
            ]
          })
        }
      >
        + Add condition
      </button>
    </div>
  )
}

function RuleEditor({
  rule,
  onChange
}: {
  rule: ElementRule
  onChange: (next: ElementRule) => void
}) {
  switch (rule.type) {
    case 'visibility':
      return (
        <>
          <SelectField
            label="Action"
            value={rule.action}
            onChange={(v) =>
              onChange({ ...rule, action: v as 'show' | 'hide' })
            }
            options={[
              { value: 'show', label: 'Show element when…' },
              { value: 'hide', label: 'Hide element when…' }
            ]}
          />
          <ConditionGroupEditor
            group={rule.when}
            onChange={(when) => onChange({ ...rule, when })}
          />
        </>
      )

    case 'conditionalText':
      return (
        <>
          <ConditionGroupEditor
            group={rule.when}
            onChange={(when) => onChange({ ...rule, when })}
          />
          <TextField
            label="Then show"
            value={rule.thenText}
            placeholder="text when true"
            onChange={(v) => onChange({ ...rule, thenText: v })}
          />
          <TextField
            label="Else show"
            value={rule.elseText}
            placeholder="text when false"
            onChange={(v) => onChange({ ...rule, elseText: v })}
          />
        </>
      )

    case 'mapping':
      return (
        <>
          <FieldRow label="Variable">
            <VariableSelect
              value={rule.variable}
              onChange={(v) => onChange({ ...rule, variable: v })}
            />
          </FieldRow>
          {rule.cases.map((c, index) => (
            <div key={c.id} className="flex items-center gap-1">
              <input
                className={inputCls}
                value={c.when}
                placeholder="MONTH"
                onChange={(e) =>
                  onChange({
                    ...rule,
                    cases: rule.cases.map((x, i) =>
                      i === index ? { ...x, when: e.target.value } : x
                    )
                  })
                }
              />
              <span className="flex-none text-xs text-gray-400">→</span>
              <input
                className={inputCls}
                value={c.then}
                placeholder="Monthly"
                onChange={(e) =>
                  onChange({
                    ...rule,
                    cases: rule.cases.map((x, i) =>
                      i === index ? { ...x, then: e.target.value } : x
                    )
                  })
                }
              />
              <button
                type="button"
                title="Remove mapping"
                className="h-6 w-6 flex-none rounded border border-gray-200 text-xs text-gray-500 hover:bg-red-50 hover:text-red-500"
                onClick={() =>
                  onChange({
                    ...rule,
                    cases: rule.cases.filter((_x, i) => i !== index)
                  })
                }
              >
                ×
              </button>
            </div>
          ))}
          <button
            type="button"
            className="h-6 w-full rounded border border-dashed border-gray-300 text-xs text-gray-500 hover:bg-gray-50"
            onClick={() =>
              onChange({
                ...rule,
                cases: [...rule.cases, { id: uuid(), when: '', then: '' }]
              })
            }
          >
            + Add mapping
          </button>
          <TextField
            label="Default"
            value={rule.defaultValue}
            placeholder="when no match"
            onChange={(v) => onChange({ ...rule, defaultValue: v })}
          />
        </>
      )

    case 'formatter': {
      const def = findFormatter(rule.formatter)
      return (
        <>
          <FieldRow label="Variable">
            <VariableSelect
              value={rule.variable}
              onChange={(v) => onChange({ ...rule, variable: v })}
            />
          </FieldRow>
          <SelectField
            label="Format"
            value={rule.formatter}
            onChange={(v) =>
              onChange({ ...rule, formatter: v as FormatterId, options: {} })
            }
            options={getFormatters().map((f) => ({
              value: f.id,
              label: f.label
            }))}
          />
          {def &&
            def.options.map((opt) => (
              <TextField
                key={opt.key}
                label={opt.label}
                value={(rule.options && rule.options[opt.key]) || ''}
                placeholder={opt.placeholder}
                onChange={(v) =>
                  onChange({
                    ...rule,
                    options: { ...rule.options, [opt.key]: v }
                  })
                }
              />
            ))}
        </>
      )
    }

    default:
      return null
  }
}

function RulesSection({ element }: { element: AgreementElement }) {
  const patch = usePatch(element)
  const rules = element.rules || []

  const updateRule = (index: number, next: ElementRule) =>
    patch((el) => {
      if (!el.rules) el.rules = []
      el.rules[index] = next
    })

  return (
    <Section title={`Rules${rules.length > 0 ? ` (${rules.length})` : ''}`}>
      {rules.map((rule, index) => (
        <div
          key={rule.id}
          className="space-y-1 rounded border border-gray-200 bg-gray-50 p-1.5"
        >
          <div className="flex items-center gap-1">
            <span className="flex-none rounded bg-indigo-100 px-1 text-[9px] font-medium uppercase text-indigo-700">
              {RULE_LABELS[rule.type]}
            </span>
            <input
              className={`${inputCls} font-medium`}
              value={rule.name}
              placeholder="Rule name (export id)"
              onChange={(e) =>
                updateRule(index, { ...rule, name: e.target.value })
              }
            />
            <button
              type="button"
              title="Delete rule"
              className="flex h-6 w-6 flex-none items-center justify-center rounded border border-gray-200 text-gray-500 hover:bg-red-50 hover:text-red-500"
              onClick={() =>
                patch((el) => {
                  el.rules = (el.rules || []).filter((r) => r.id !== rule.id)
                })
              }
            >
              <MdDeleteOutline size={13} />
            </button>
          </div>
          <RuleEditor
            rule={rule}
            onChange={(next) => updateRule(index, next)}
          />
          <ToggleField
            label="Enabled"
            checked={rule.enabled}
            onChange={(v) => updateRule(index, { ...rule, enabled: v })}
          />
        </div>
      ))}

      <FieldRow label="Add rule">
        <div className="grid w-full grid-cols-2 gap-1">
          {(Object.keys(RULE_LABELS) as RuleType[]).map((type) => (
            <button
              key={type}
              type="button"
              className="flex h-6 items-center justify-center gap-0.5 rounded border border-gray-200 text-[10px] text-gray-600 hover:bg-gray-50"
              onClick={() =>
                patch((el) => {
                  el.rules = [...(el.rules || []), createRule(type)]
                })
              }
            >
              <MdAdd size={11} />
              {RULE_LABELS[type]}
            </button>
          ))}
        </div>
      </FieldRow>
      <p className="text-[10px] leading-snug text-gray-400">
        Rules export as {'{{R_x}}'} manifest entries and are evaluated by the
        backend against runtime data.
      </p>
    </Section>
  )
}

export default RulesSection
