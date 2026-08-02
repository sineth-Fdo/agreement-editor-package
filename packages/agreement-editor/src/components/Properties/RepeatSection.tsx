/**
 * Repeat panel for text/paragraph elements: write the clause ONCE, bind it
 * to a collection, and it repeats per item at render time. {{index}} and
 * {{ordinal}} (1st, 2nd…) are always available.
 *
 * Per-iteration wording ("THIRD PART" / "FOURTH PART"…) is a loop-scoped
 * Sequence variable, authored in the sidebar's Variables tab like every other
 * custom variable. This panel only points at it: the element-local editor that
 * used to live here was a second home for the same concept, and one that no
 * other repeating surface (signature groups) could reach.
 */
import React from 'react'

import { NumberField, TextField, ToggleField } from './fields'
import Section from './Section'
import { usePatch } from './usePatch'
import {
  findCollection,
  getCollectionCatalog,
  repeatSampleCount
} from '../../models/collections'
import { getCustomVariables } from '../../models/customVariables'
import { RepeatConfig, TextElement } from '../../types/template.types'

const inputCls =
  'h-6 w-full min-w-0 rounded border border-gray-200 bg-white px-1.5 text-xs text-gray-700 focus:border-blue-400 focus:outline-none'

/** A fresh repeat starts empty — the author types the data path to loop over. */
const defaultRepeat = (): RepeatConfig => ({
  enabled: true,
  collection: '',
  minCount: 0,
  maxCount: 0,
  separator: '\n\n',
  sequences: []
})

function RepeatSection({ element }: { element: TextElement }) {
  const patch = usePatch(element)
  const { repeat } = element
  const loopSequences = getCustomVariables().filter(
    (v) => v.kind === 'sequence' && v.scope === 'loop' && v.name
  )

  const setRepeat = (fn: (r: RepeatConfig) => void) =>
    patch((el) => {
      if (!el.repeat) el.repeat = defaultRepeat()
      fn(el.repeat)
    })

  return (
    <Section title="Repeat">
      <ToggleField
        label="Repeat"
        checked={!!repeat?.enabled}
        onChange={(v) =>
          patch((el) => {
            if (!el.repeat) el.repeat = defaultRepeat()
            el.repeat.enabled = v
          })
        }
      />

      {repeat?.enabled && (
        <>
          <TextField
            label="Data path"
            value={repeat.collection}
            placeholder="e.g. collection_1"
            options={getCollectionCatalog().map((c) => c.path)}
            onChange={(v) =>
              setRepeat((r) => {
                r.collection = v
              })
            }
          />
          {!repeat.collection && (
            <p className="rounded bg-red-50 px-1.5 py-1 text-[10px] leading-snug text-red-700">
              A data path is required. Until you set one this element does NOT
              repeat — not in Preview, and not in the export (it ships as a
              plain paragraph). Pick one of the catalogued collections or type
              the array path your backend will send.
            </p>
          )}
          {repeat.collection && !findCollection(repeat.collection) && (
            <p className="rounded bg-amber-50 px-1.5 py-1 text-[10px] leading-snug text-amber-700">
              &quot;{repeat.collection}&quot; is not in the collection catalog —
              its item fields have no sample data, so Preview shows those tokens
              raw. The backend still resolves them at render time.
            </p>
          )}
          <NumberField
            label="Min items"
            value={repeat.minCount}
            min={0}
            onChange={(v) =>
              setRepeat((r) => {
                r.minCount = v
              })
            }
          />
          <NumberField
            label="Max (0=all)"
            value={repeat.maxCount}
            min={0}
            onChange={(v) =>
              setRepeat((r) => {
                r.maxCount = v
              })
            }
          />
          <TextField
            label="Separator"
            value={repeat.separator}
            placeholder="between repetitions"
            onChange={(v) =>
              setRepeat((r) => {
                r.separator = v
              })
            }
          />

          {!!repeat.collection && (
            <p className="text-[10px] text-gray-400">
              Preview renders {repeatSampleCount(repeat)} repetition
              {repeatSampleCount(repeat) === 1 ? '' : 's'}.
            </p>
          )}

          {/*
            Sequence variables are AUTHORED IN ONE PLACE — the Variables panel
            in the left sidebar, where every other custom variable lives. A
            second editor here meant the same concept had two homes and two
            shapes; a loop-scoped Sequence variable now works in any repeating
            element, including signature groups, instead of only this one.
          */}
          <p className="rounded bg-indigo-50 px-1.5 py-1 text-[10px] leading-snug text-indigo-700">
            Need a different word per repetition (&quot;THIRD PART&quot;,
            &quot;FOURTH PART&quot;…)? Add a <strong>Sequence</strong> variable
            in the left sidebar&apos;s Variables tab with scope{' '}
            <em>Loop only</em>. It advances with every repetition here and in
            signature blocks.
            {loopSequences.length > 0 && (
              <>
                {' '}
                Available:{' '}
                <span className="font-mono">
                  {loopSequences.map((v) => `{{${v.name}}}`).join(' ')}
                </span>
              </>
            )}
          </p>

          {repeat.sequences.length > 0 && (
            <div className="pt-1 text-[11px] font-medium text-gray-600">
              Element sequences (older documents)
            </div>
          )}
          {repeat.sequences.map((sequence, index) => (
            <div
              key={sequence.id}
              className="space-y-1 rounded border border-gray-100 bg-gray-50 p-1.5"
            >
              <div className="flex items-center gap-1">
                <span className="flex-none font-mono text-[10px] text-indigo-500">
                  {'{{'}
                </span>
                <input
                  className={inputCls}
                  value={sequence.name}
                  placeholder="partLabel"
                  onChange={(e) =>
                    setRepeat((r) => {
                      r.sequences[index].name = e.target.value
                        .replace(/[^\w]/g, '')
                        .trim()
                    })
                  }
                />
                <span className="flex-none font-mono text-[10px] text-indigo-500">
                  {'}}'}
                </span>
                <button
                  type="button"
                  title="Remove sequence"
                  className="h-6 w-6 flex-none rounded border border-gray-200 text-xs text-gray-500 hover:bg-red-50 hover:text-red-500"
                  onClick={() =>
                    setRepeat((r) => {
                      r.sequences.splice(index, 1)
                    })
                  }
                >
                  ×
                </button>
              </div>
              <textarea
                className="w-full rounded border border-gray-200 bg-white px-1.5 py-1 text-xs text-gray-700 focus:border-blue-400 focus:outline-none"
                rows={3}
                value={sequence.values.join('\n')}
                placeholder={'THIRD PART\nFOURTH PART\nFIFTH PART'}
                onChange={(e) =>
                  setRepeat((r) => {
                    r.sequences[index].values = e.target.value.split('\n')
                  })
                }
              />
            </div>
          ))}
          <p className="text-[10px] leading-snug text-gray-400">
            Inside the text use the item&apos;s field tokens (e.g.{' '}
            {'{{amount}}'}), your loop variables, and the built-ins{' '}
            {'{{index}}'} / {'{{ordinal}}'} (1st, 2nd…). Type {'{{'} or press
            Ctrl+/ while editing to pick them.
          </p>
        </>
      )}
    </Section>
  )
}

export default RepeatSection
