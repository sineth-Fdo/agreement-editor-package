import React from 'react'

import { TextField, ToggleField } from './fields'
import Section from './Section'
import { useEditorStore } from '../../store/editorStore'
import { AgreementElement } from '../../types/template.types'
import { deepClone } from '../../utils/deepClone'

function VisibilitySection({ element }: { element: AgreementElement }) {
  const patch = (fn: (el: AgreementElement) => void) =>
    useEditorStore.getState().updateElement(element.id, (el) => {
      const next = deepClone(el)
      fn(next)
      return next
    })

  return (
    <Section title="Visibility">
      <ToggleField
        label="Hidden"
        checked={element.visibility.hidden}
        onChange={(v) =>
          patch((el) => {
            el.visibility.hidden = v
          })
        }
      />
      <ToggleField
        label="Locked"
        checked={!!element.locked}
        onChange={(v) =>
          patch((el) => {
            el.locked = v
          })
        }
      />
      <TextField
        label="Condition"
        value={element.visibility.condition || ''}
        placeholder="e.g. loan.amount > 100000"
        onChange={(v) =>
          patch((el) => {
            el.visibility.condition = v || undefined
          })
        }
      />
      <p className="text-[10px] leading-snug text-gray-400">
        Conditions are stored in the template and will be evaluated by the print
        renderer against runtime data.
      </p>
    </Section>
  )
}

export default VisibilitySection
