/**
 * Advanced per-element settings: export name (drives the {{EL_x}} slug for
 * dynamic elements) and raw CSS declarations. Custom CSS is exported as a
 * class in the stylesheet + manifest `styles` section — never inlined.
 */
import React from 'react'

import { TextAreaField, TextField } from './fields'
import Section from './Section'
import { usePatch } from './usePatch'
import { AgreementElement } from '../../types/template.types'

function AdvancedSection({ element }: { element: AgreementElement }) {
  const patch = usePatch(element)

  return (
    <Section title="Advanced">
      <TextField
        label="Name"
        value={element.name || ''}
        placeholder="e.g. Customer (export id)"
        onChange={(v) =>
          patch((el) => {
            el.name = v || undefined
          })
        }
      />
      <TextAreaField
        label="Element CSS (exported to the styles section)"
        rows={3}
        value={element.customCss || ''}
        onChange={(v) =>
          patch((el) => {
            el.customCss = v || undefined
          })
        }
      />
      <p className="text-[10px] leading-snug text-gray-400">
        Raw CSS declarations, e.g. letter-spacing:1px. Applied to this
        element&apos;s class on export.
      </p>
    </Section>
  )
}

export default AdvancedSection
