/**
 * Author-defined variable manager (left sidebar → Variables tab). This is the
 * ONE place custom variables are created / edited / removed; everything else
 * (picker, change-variable dropdown, column binding) just consumes them.
 *
 * The editor only stores each definition — constants and sequences resolve to
 * concrete samples in Preview, while computed / accumulator variables are
 * evaluated by the backend from the exported manifest.
 */
import React, { useState } from 'react'

import { MdExpandMore, MdDeleteOutline } from 'react-icons/md'
import { v4 as uuid } from 'uuid'

import EmptyValuePanel from './EmptyValuePanel'
import { findFormatter, getFormatters } from '../../models/formatters'
import { useCustomVariables, useEditorStore } from '../../store/editorStore'
import {
  CustomVariable,
  CustomVariableKind,
  FormatterId,
  VariableFormat,
  VariableScope
} from '../../types/template.types'
import {
  FieldRow,
  SelectField,
  TextAreaField,
  TextField
} from '../Properties/fields'

const KINDS: { kind: CustomVariableKind; label: string }[] = [
  { kind: 'constant', label: 'Constant' },
  { kind: 'computed', label: 'Computed' },
  { kind: 'sequence', label: 'Sequence' },
  { kind: 'accumulator', label: 'Accumulator' }
]

const KIND_LABEL: Record<CustomVariableKind, string> = {
  constant: 'Constant',
  computed: 'Computed',
  sequence: 'Sequence',
  accumulator: 'Accumulator'
}

/** Loop kinds default to loop scope; the rest are global. */
const makeVariable = (kind: CustomVariableKind): CustomVariable => ({
  id: uuid(),
  name: '',
  label: '',
  kind,
  scope: kind === 'sequence' || kind === 'accumulator' ? 'loop' : 'global'
})

const inputCls =
  'h-6 w-full min-w-0 rounded border border-gray-200 bg-white px-1.5 text-xs text-gray-700 focus:border-blue-400 focus:outline-none'

function FormatEditor({
  format,
  onChange
}: {
  format?: VariableFormat
  onChange: (f: VariableFormat | undefined) => void
}) {
  const fmt = format ? findFormatter(format.type) : undefined
  return (
    <>
      <SelectField
        label="Format"
        value={format ? format.type : ''}
        onChange={(v) =>
          onChange(v ? { type: v as FormatterId, options: {} } : undefined)
        }
        options={[
          { value: '', label: 'None' },
          ...getFormatters().map((f) => ({ value: f.id, label: f.label }))
        ]}
      />
      {fmt &&
        fmt.options.map((opt) => (
          <TextField
            key={opt.key}
            label={opt.label}
            placeholder={opt.placeholder}
            value={(format && format.options && format.options[opt.key]) || ''}
            onChange={(val) =>
              onChange({
                type: format!.type,
                options: { ...(format && format.options), [opt.key]: val }
              })
            }
          />
        ))}
    </>
  )
}

function VariableCard({
  variable,
  open,
  onToggle,
  onChange,
  onRemove
}: {
  variable: CustomVariable
  open: boolean
  onToggle: () => void
  onChange: (patch: Partial<CustomVariable>) => void
  onRemove: () => void
}) {
  return (
    <div className="rounded border border-gray-200 bg-white">
      <div className="flex items-center gap-1 px-1.5 py-1">
        <button
          type="button"
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-1 text-left"
        >
          <MdExpandMore
            size={14}
            className={`shrink-0 text-gray-400 transition-transform ${open ? '' : '-rotate-90'}`}
          />
          <span className="truncate font-mono text-[11px] text-indigo-600">
            {`{{${variable.name || 'unnamed'}}}`}
          </span>
          <span className="ml-auto shrink-0 rounded bg-gray-100 px-1 py-0.5 text-[9px] text-gray-500">
            {KIND_LABEL[variable.kind]}
          </span>
        </button>
        <button
          type="button"
          title="Remove variable"
          onClick={onRemove}
          className="shrink-0 rounded p-1 text-gray-400 hover:bg-red-50 hover:text-red-500"
        >
          <MdDeleteOutline size={14} />
        </button>
      </div>

      {open && (
        <div className="space-y-1.5 border-t border-gray-100 p-2">
          <FieldRow label="Name">
            <div className="flex w-full items-center gap-0.5">
              <span className="font-mono text-[10px] text-indigo-400">
                {'{{'}
              </span>
              <input
                className={inputCls}
                value={variable.name}
                placeholder="TotalAmount"
                onChange={(e) =>
                  onChange({ name: e.target.value.replace(/[^\w.]/g, '') })
                }
              />
              <span className="font-mono text-[10px] text-indigo-400">
                {'}}'}
              </span>
            </div>
          </FieldRow>
          <TextField
            label="Label"
            value={variable.label}
            placeholder="Total amount"
            onChange={(v) => onChange({ label: v })}
          />
          <SelectField
            label="Scope"
            value={variable.scope}
            onChange={(v) => onChange({ scope: v as VariableScope })}
            options={[
              { value: 'global', label: 'Global (everywhere)' },
              { value: 'loop', label: 'Loop only' }
            ]}
          />

          {variable.kind === 'constant' && (
            <TextField
              label="Value"
              value={variable.value || ''}
              onChange={(v) => onChange({ value: v })}
            />
          )}

          {variable.kind === 'computed' && (
            <TextAreaField
              label="Expression"
              rows={2}
              value={variable.expression || ''}
              onChange={(v) => onChange({ expression: v })}
            />
          )}

          {variable.kind === 'sequence' && (
            <>
              <TextAreaField
                label="Values (one per line)"
                rows={3}
                value={(variable.values || []).join('\n')}
                onChange={(v) => onChange({ values: v.split('\n') })}
              />
              <p className="text-[10px] leading-snug text-gray-400">
                One value per repetition, in order — repetition 1 gets the
                first line. Works in repeating text and in signature blocks;
                repetitions past the last line have no value.
              </p>
            </>
          )}

          {variable.kind === 'accumulator' && (
            <>
              <TextField
                label="Initial"
                value={variable.initial || '0'}
                onChange={(v) => onChange({ initial: v })}
              />
              <TextAreaField
                label="Per item (+=)"
                rows={2}
                value={variable.step || ''}
                onChange={(v) => onChange({ step: v })}
              />
            </>
          )}

          <FormatEditor
            format={variable.format}
            onChange={(f) => onChange({ format: f })}
          />
        </div>
      )}
    </div>
  )
}

function VariableManager() {
  const variables = useCustomVariables()
  const [openId, setOpenId] = useState<string | null>(null)

  const add = (kind: CustomVariableKind) => {
    const v = makeVariable(kind)
    useEditorStore.getState().addVariable(v)
    setOpenId(v.id)
  }

  return (
    <div>
      <EmptyValuePanel />
      <div className="space-y-2 p-2">
      <div className="grid grid-cols-2 gap-1">
        {KINDS.map((k) => (
          <button
            key={k.kind}
            type="button"
            onClick={() => add(k.kind)}
            className="rounded border border-dashed border-gray-300 px-1 py-1 text-[11px] text-gray-600 hover:border-indigo-300 hover:bg-indigo-50"
          >
            + {k.label}
          </button>
        ))}
      </div>

      {variables.length === 0 ? (
        <p className="px-1 py-3 text-center text-[11px] text-gray-400">
          No custom variables yet. Add one above — it becomes available in the
          picker and column bindings.
        </p>
      ) : (
        variables.map((v) => (
          <VariableCard
            key={v.id}
            variable={v}
            open={openId === v.id}
            onToggle={() => setOpenId(openId === v.id ? null : v.id)}
            onChange={(patch) =>
              useEditorStore.getState().updateVariable(v.id, patch)
            }
            onRemove={() => useEditorStore.getState().removeVariable(v.id)}
          />
        ))
      )}
      </div>
    </div>
  )
}

export default VariableManager
