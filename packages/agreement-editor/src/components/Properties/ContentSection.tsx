/**
 * Type-specific content editors. Each branch is a tiny editor for one
 * element type's `content`; all writes go through one deepClone-mutate
 * helper so every change is a single undo step.
 */
import React from 'react'

import { FieldRow, SelectField, TextAreaField, TextField } from './fields'
import Section from './Section'
import { findVariable, getVariableCatalog } from '../../models/variables'
import { useEditorStore } from '../../store/editorStore'
import { AgreementElement } from '../../types/template.types'
import { deepClone } from '../../utils/deepClone'
import { plainTextToRuns, runsToPlainText } from '../../utils/richText'
import { readImageFile } from '../Elements/ImageElementView'

const inputCls =
  'h-6 w-full min-w-0 rounded border border-gray-200 bg-white px-1.5 text-xs text-gray-700 focus:border-blue-400 focus:outline-none'

/** Grouped variable-path picker (optgroups per domain). */
function VariablePathSelect({
  value,
  onChange
}: {
  value: string
  onChange: (path: string) => void
}) {
  return (
    <FieldRow label="Variable">
      <select
        className={inputCls}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {getVariableCatalog().map((group) => (
          <optgroup key={group.name} label={group.name}>
            {group.variables.map((v) => (
              <option key={v.path} value={v.path}>
                {v.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </FieldRow>
  )
}

function ContentSection({ element }: { element: AgreementElement }) {
  const patch = (fn: (el: AgreementElement) => void, reflow = false) =>
    useEditorStore.getState().updateElement(
      element.id,
      (el) => {
        const next = deepClone(el)
        fn(next)
        return next
      },
      { reflow }
    )

  switch (element.type) {
    case 'text':
    case 'heading':
    case 'paragraph':
      return (
        <Section title="Content">
          <TextAreaField
            label="Text (supports {{variable}} tokens)"
            value={runsToPlainText(element.content.runs)}
            onChange={(v) =>
              patch((el) => {
                if (
                  el.type === 'text' ||
                  el.type === 'heading' ||
                  el.type === 'paragraph'
                )
                  el.content.runs = plainTextToRuns(v)
              })
            }
          />
          <p className="text-[10px] leading-snug text-gray-400">
            Editing here resets word-level formatting. Double-click the element
            on the page to format selected words.
          </p>
        </Section>
      )

    case 'variable':
      return (
        <Section title="Content">
          <VariablePathSelect
            value={element.content.path}
            onChange={(path) =>
              patch((el) => {
                if (el.type === 'variable') {
                  const def = findVariable(path)
                  el.content.path = path
                  el.content.label = def ? def.label : path
                }
              })
            }
          />
          <p className="font-mono text-[10px] text-indigo-500">{`{{${element.content.path}}}`}</p>
        </Section>
      )

    case 'image':
      return (
        <Section title="Content">
          <SelectField
            label="Source"
            value={element.content.sourceType || 'static'}
            onChange={(v) =>
              patch((el) => {
                if (el.type === 'image')
                  el.content.sourceType = v as 'static' | 'dynamic'
              })
            }
            options={[
              { value: 'static', label: 'Static (uploaded)' },
              { value: 'dynamic', label: 'Dynamic (from data)' }
            ]}
          />
          {(element.content.sourceType || 'static') === 'dynamic' ? (
            <>
              <TextField
                label="Data path"
                value={element.content.path || ''}
                placeholder="e.g. customer.photo"
                onChange={(v) =>
                  patch((el) => {
                    if (el.type === 'image') el.content.path = v
                  })
                }
              />
              <p className="text-[10px] leading-snug text-gray-400">
                Exported as an {'{{IMG_n}}'} placeholder; the backend injects
                the image URL at render time.
              </p>
            </>
          ) : (
            <label className="flex h-7 cursor-pointer items-center justify-center rounded border border-gray-300 bg-gray-50 text-xs text-gray-600 hover:bg-gray-100">
              {element.content.src ? 'Replace image…' : 'Upload image…'}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files && e.target.files[0]
                  if (!file) return
                  readImageFile(file, (dataUrl) =>
                    patch((el) => {
                      if (el.type === 'image') el.content.src = dataUrl
                    })
                  )
                }}
              />
            </label>
          )}
          <SelectField
            label="Fit"
            value={element.content.objectFit}
            onChange={(v) =>
              patch((el) => {
                if (el.type === 'image')
                  el.content.objectFit = v as 'contain' | 'cover' | 'fill'
              })
            }
            options={['contain', 'cover', 'fill'].map((f) => ({
              value: f,
              label: f
            }))}
          />
          <TextField
            label="Alt text"
            value={element.content.alt}
            onChange={(v) =>
              patch((el) => {
                if (el.type === 'image') el.content.alt = v
              })
            }
          />
        </Section>
      )

    // Tables have their own rich editor (TableSection) rendered by the panel.
    default:
      return null
  }
}

export default ContentSection
