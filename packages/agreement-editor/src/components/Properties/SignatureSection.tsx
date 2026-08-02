/**
 * Signature block properties: the shared grid, then one card per signatory
 * group.
 *
 * A signature area is a SEQUENCE of groups running into one grid — BORROWER,
 * then COBORROWER continuing from wherever the borrowers ended. Columns and
 * gap belong to the element because they are the grid; template, counts,
 * binding and bindings belong to each group.
 *
 * Every change goes through `usePatch`, so one user action is one undo step —
 * including a template change, which rewrites only that group's `templateId`
 * and leaves everything else untouched.
 */
import React, { useState } from 'react'

import {
  MdAdd,
  MdDelete,
  MdKeyboardArrowDown,
  MdKeyboardArrowUp,
  MdVisibility,
  MdVisibilityOff
} from 'react-icons/md'

import { NumberField, SelectField, ToggleField } from './fields'
import Section from './Section'
import SignatureTemplatePicker from './SignatureTemplatePicker'
import { usePatch } from './usePatch'
import { getCollectionCatalog } from '../../models/collections'
import {
  findSignatureTemplate,
  signatureTemplateTokens,
  templateFields
} from '../../models/signatureTemplates'
import {
  SignatureElement,
  SignatureGroupConfig
} from '../../types/template.types'
import {
  defaultSignatureGroup,
  MAX_SIGNATURE_COLUMNS,
  normalizeSignatureConfig,
  signatureGroupCount
} from '../../utils/signatureLayout'
import { signatureDataItems } from '../../utils/signatureRows'
import { groupPaths } from '../Elements/SignatureElementView'

const inputCls =
  'h-6 w-full min-w-0 rounded border border-gray-200 bg-white px-1.5 text-xs text-gray-700 focus:border-blue-400 focus:outline-none'

const iconCls =
  'rounded p-0.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30 disabled:hover:bg-transparent'

/**
 * Plain-English summary of what this group will actually render, worked out
 * with the SAME functions the canvas and Preview use — a second count written
 * here would eventually disagree with what the author sees.
 */
const describeCount = (group: SignatureGroupConfig): string => {
  const blocks = (n: number) => `${n} block${n === 1 ? '' : 's'}`
  if (!group.loop.enabled || !group.loop.collection) {
    return `${blocks(group.minBlocks)}, always.`
  }
  const rendered = signatureGroupCount(group, signatureDataItems(group, groupPaths(group)))
  const cap = group.maxBlocks > 0 ? `, up to ${group.maxBlocks}` : ''
  return `Editor shows ${blocks(group.minBlocks)}${cap}. Preview grows one per item that has a value — sample data renders ${rendered}.`
}

function SignatureSection({ element }: { element: SignatureElement }) {
  const patch = usePatch(element)
  /** Which group's template picker is open, by id. */
  const [picking, setPicking] = useState<string | null>(null)

  const config = normalizeSignatureConfig(element.content)
  const collections = getCollectionCatalog()

  /** Writes through the normaliser so an invalid combination can never land. */
  const setConfig = (fn: (c: typeof config) => void) =>
    patch((el) => {
      const next = normalizeSignatureConfig(el.content)
      fn(next)
      el.content = normalizeSignatureConfig(next)
    })

  const setGroup = (id: string, fn: (g: SignatureGroupConfig) => void) =>
    setConfig((c) => {
      const group = c.groups.find((g) => g.id === id)
      if (group) fn(group)
    })

  const moveGroup = (id: string, delta: number) =>
    setConfig((c) => {
      const from = c.groups.findIndex((g) => g.id === id)
      const to = from + delta
      if (from === -1 || to < 0 || to >= c.groups.length) return
      const [moved] = c.groups.splice(from, 1)
      c.groups.splice(to, 0, moved)
    })

  return (
    <>
      <Section title="Signature grid">
        <NumberField
          label="Columns"
          value={config.columns}
          min={1}
          max={MAX_SIGNATURE_COLUMNS}
          onChange={(v) =>
            setConfig((c) => {
              c.columns = v
            })
          }
        />
        <NumberField
          label="Gap"
          value={config.gap}
          min={0}
          onChange={(v) =>
            setConfig((c) => {
              c.gap = v
            })
          }
        />
        <p className="text-[10px] leading-snug text-gray-400">
          Groups below share this grid — each one carries on from where the
          last finished, rather than starting a new row.
        </p>
      </Section>

      {config.groups.map((group, index) => {
        const template = findSignatureTemplate(group.templateId)
        const bindable = template ? templateFields(template) : []
        const tokens = template ? signatureTemplateTokens(template) : []

        return (
          <Section
            key={group.id}
            title={`${index + 1}. ${group.label || 'Signatory group'}`}
          >
            <div className="flex items-center gap-1">
              <input
                className={inputCls}
                value={group.label}
                placeholder="BORROWER"
                aria-label="Group label"
                onChange={(e) =>
                  setGroup(group.id, (g) => {
                    g.label = e.target.value
                  })
                }
              />
              <button
                type="button"
                className={iconCls}
                title="Move up"
                aria-label={`Move ${group.label} up`}
                disabled={index === 0}
                onClick={() => moveGroup(group.id, -1)}
              >
                <MdKeyboardArrowUp size={14} />
              </button>
              <button
                type="button"
                className={iconCls}
                title="Move down"
                aria-label={`Move ${group.label} down`}
                disabled={index === config.groups.length - 1}
                onClick={() => moveGroup(group.id, 1)}
              >
                <MdKeyboardArrowDown size={14} />
              </button>
              <button
                type="button"
                className={iconCls}
                title={group.hidden ? 'Show this group' : 'Hide this group'}
                aria-label={
                  group.hidden ? `Show ${group.label}` : `Hide ${group.label}`
                }
                aria-pressed={!!group.hidden}
                onClick={() =>
                  setGroup(group.id, (g) => {
                    g.hidden = g.hidden ? undefined : true
                  })
                }
              >
                {group.hidden ? (
                  <MdVisibilityOff size={13} />
                ) : (
                  <MdVisibility size={13} />
                )}
              </button>
              <button
                type="button"
                className={iconCls}
                title="Remove group"
                aria-label={`Remove ${group.label}`}
                onClick={() =>
                  setConfig((c) => {
                    c.groups = c.groups.filter((g) => g.id !== group.id)
                  })
                }
              >
                <MdDelete size={13} />
              </button>
            </div>

            {group.hidden && (
              <p className="text-[10px] leading-snug text-amber-600">
                Hidden — the groups after it close up into its place.
              </p>
            )}

            <div className="space-y-1">
              <span className="text-[11px] text-gray-500">Template</span>
              <div
                className={`flex items-center gap-1.5 rounded border px-2 py-1.5 ${
                  template
                    ? 'border-gray-200 bg-gray-50'
                    : 'border-amber-200 bg-amber-50'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-gray-700">
                    {template ? template.name : 'No template'}
                  </div>
                  <div className="truncate text-[10px] text-gray-500">
                    {template
                      ? template.description
                      : group.templateId
                        ? `“${group.templateId}” is not available`
                        : 'Pick one, or build your own'}
                  </div>
                </div>
                <button
                  type="button"
                  className="flex-none rounded border border-gray-200 bg-white px-1.5 py-0.5 text-[11px] text-gray-600 hover:bg-gray-50"
                  onClick={() => setPicking(group.id)}
                >
                  {template ? 'Change' : 'Choose'}
                </button>
              </div>
            </div>

            <NumberField
              label="Min blocks"
              value={group.minBlocks}
              min={0}
              onChange={(v) =>
                setGroup(group.id, (g) => {
                  g.minBlocks = v
                })
              }
            />
            <NumberField
              label="Max blocks"
              value={group.maxBlocks}
              min={0}
              onChange={(v) =>
                setGroup(group.id, (g) => {
                  g.maxBlocks = v
                })
              }
            />
            <p className="text-[10px] leading-snug text-gray-400">
              {describeCount(group)}
            </p>

            <ToggleField
              label="One per item"
              checked={group.loop.enabled}
              onChange={(v) =>
                setGroup(group.id, (g) => {
                  g.loop.enabled = v
                })
              }
            />

            {/* Collection controls appear only once looping is on — an unbound
                collection field is noise on a static signing form. */}
            {group.loop.enabled && (
              <>
                <SelectField
                  label="Collection"
                  value={group.loop.collection}
                  options={[
                    { value: '', label: 'Select collection…' },
                    ...collections.map((c) => ({
                      value: c.path,
                      label: `${c.label} (${c.sampleCount})`
                    }))
                  ]}
                  onChange={(v) =>
                    setGroup(group.id, (g) => {
                      g.loop.collection = v
                    })
                  }
                />
                {!group.loop.collection && (
                  <p className="text-[10px] leading-snug text-amber-600">
                    Until a collection is bound this stays a static form of{' '}
                    {group.minBlocks} block
                    {group.minBlocks === 1 ? '' : 's'}.
                  </p>
                )}
              </>
            )}

            {/* An author-built template writes its variables straight into its
                text, so it has no slots to bind. Show what it references
                instead of an empty panel that looks broken. */}
            {bindable.length === 0 && tokens.length > 0 && (
              <div className="space-y-1">
                <p className="text-[10px] leading-snug text-gray-500">
                  This template uses its own variables
                  {group.loop.enabled
                    ? ', resolved against each item of the bound collection:'
                    : ':'}
                </p>
                <div className="flex flex-wrap gap-1">
                  {tokens.map((path) => (
                    <span
                      key={path}
                      className="rounded-sm bg-indigo-50 px-1 py-px font-mono text-[10px] text-indigo-700"
                    >
                      {path}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* One binding row per field the CHOSEN template actually shows, so
                switching template changes which bindings are on offer without
                discarding the ones already set. */}
            {bindable.map((field) => (
              <label key={field} className="flex items-center gap-2">
                <span className="w-16 flex-none text-[11px] capitalize text-gray-500">
                  {field}
                </span>
                <input
                  className={inputCls}
                  value={group.fields[field] ?? ''}
                  placeholder={
                    group.loop.enabled ? 'collection field' : 'variable path'
                  }
                  onChange={(e) =>
                    setGroup(group.id, (g) => {
                      g.fields[field] = e.target.value
                    })
                  }
                />
              </label>
            ))}
          </Section>
        )
      })}

      <Section title="Signatory groups">
        <button
          type="button"
          className="flex w-full items-center justify-center gap-1 rounded border border-dashed border-gray-300 py-1.5 text-[11px] text-gray-500 hover:border-blue-300 hover:text-blue-600"
          onClick={() =>
            setConfig((c) => {
              c.groups.push(defaultSignatureGroup('CO-SIGNATORY', c.groups.length))
            })
          }
        >
          <MdAdd size={14} /> Add group
        </button>
        <p className="text-[10px] leading-snug text-gray-400">
          A group is one party — BORROWER, COBORROWER, WITNESS. Use{' '}
          <span className="font-mono">{'{{label}}'}</span> and{' '}
          <span className="font-mono">{'{{index}}'}</span> in its template to
          title each block.
        </p>
      </Section>

      {picking && (
        <SignatureTemplatePicker
          selectedId={
            config.groups.find((g) => g.id === picking)?.templateId ?? ''
          }
          onClose={() => setPicking(null)}
          onSelect={(id) => {
            setGroup(picking, (g) => {
              // ONLY the template id. Counts, binding and field bindings are
              // all deliberately preserved.
              g.templateId = id
            })
            setPicking(null)
          }}
        />
      )}
    </>
  )
}

export default SignatureSection
