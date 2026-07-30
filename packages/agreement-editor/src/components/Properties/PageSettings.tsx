/**
 * Shown when nothing is selected: document-level settings.
 */
import React from 'react'

import { NumberField, SelectField, TextField, ToggleField } from './fields'
import Section from './Section'
import { useEditorStore } from '../../store/editorStore'
import { Orientation } from '../../types/template.types'

function PageSettings() {
  const template = useEditorStore((s) => s.template)
  const mutate = useEditorStore((s) => s.mutateTemplate)
  const { margins } = template.pageSetup

  return (
    <div>
      <div className="border-b border-gray-100 px-3 py-3 text-xs font-medium text-gray-700">
        Document settings
      </div>

      <Section title="Template">
        <TextField
          label="Name"
          value={template.name}
          onChange={(v) =>
            mutate((d) => {
              d.name = v
            })
          }
        />
        <TextField
          label="Code"
          value={template.code || ''}
          placeholder="e.g. AGR-7F3A2B"
          onChange={(v) =>
            mutate((d) => {
              d.code = v
            })
          }
        />
        <p className="text-[10px] text-gray-400">
          Version {template.version} · {template.pages.length} page
          {template.pages.length === 1 ? '' : 's'} · the code identifies this
          template to the backend
        </p>
      </Section>

      <Section title="Page">
        <SelectField
          label="Orientation"
          value={template.pageSetup.orientation}
          onChange={(v) =>
            mutate(
              (d) => {
                d.pageSetup.orientation = v as Orientation
              },
              { reflow: true }
            )
          }
          options={[
            { value: 'portrait', label: 'Portrait' },
            { value: 'landscape', label: 'Landscape' }
          ]}
        />
        <NumberField
          label="Margin top"
          value={margins.top}
          min={0}
          max={200}
          onChange={(v) =>
            mutate(
              (d) => {
                d.pageSetup.margins.top = v
              },
              { reflow: true }
            )
          }
        />
        <NumberField
          label="Margin bottom"
          value={margins.bottom}
          min={0}
          max={200}
          onChange={(v) =>
            mutate(
              (d) => {
                d.pageSetup.margins.bottom = v
              },
              { reflow: true }
            )
          }
        />
        <NumberField
          label="Margin left"
          value={margins.left}
          min={0}
          max={200}
          onChange={(v) =>
            mutate(
              (d) => {
                d.pageSetup.margins.left = v
              },
              { reflow: true }
            )
          }
        />
        <NumberField
          label="Margin right"
          value={margins.right}
          min={0}
          max={200}
          onChange={(v) =>
            mutate(
              (d) => {
                d.pageSetup.margins.right = v
              },
              { reflow: true }
            )
          }
        />
      </Section>

      <Section title="Header">
        <ToggleField
          label="Enabled"
          checked={template.header.enabled}
          onChange={(v) =>
            mutate((d) => {
              d.header.enabled = v
            })
          }
        />
        <NumberField
          label="Height"
          value={template.header.height}
          min={16}
          max={160}
          onChange={(v) =>
            mutate((d) => {
              d.header.height = v
            })
          }
        />
      </Section>

      <Section title="Footer">
        <ToggleField
          label="Enabled"
          checked={template.footer.enabled}
          onChange={(v) =>
            mutate((d) => {
              d.footer.enabled = v
            })
          }
        />
        <NumberField
          label="Height"
          value={template.footer.height}
          min={16}
          max={160}
          onChange={(v) =>
            mutate((d) => {
              d.footer.height = v
            })
          }
        />
      </Section>

      <div className="px-3 py-3 text-[10px] leading-snug text-gray-400">
        Select an element on the page to edit its properties. Header and footer
        content repeats on every page automatically.
      </div>
    </div>
  )
}

export default PageSettings
