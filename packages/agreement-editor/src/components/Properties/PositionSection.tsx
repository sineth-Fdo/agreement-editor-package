import React from 'react'

import { NumberField, ToggleField } from './fields'
import Section from './Section'
import { useEditorStore } from '../../store/editorStore'
import { AgreementElement } from '../../types/template.types'

function PositionSection({ element }: { element: AgreementElement }) {
  const patch = (fn: (el: AgreementElement) => void) =>
    useEditorStore.getState().updateElement(
      element.id,
      (el) => {
        const next = JSON.parse(JSON.stringify(el)) as AgreementElement
        fn(next)
        return next
      },
      { reflow: true }
    )

  return (
    <Section title="Position & Size">
      <NumberField
        label="X"
        value={element.position.x}
        min={0}
        onChange={(v) =>
          patch((el) => {
            el.position.x = v
          })
        }
      />
      <NumberField
        label="Y"
        value={element.position.y}
        min={0}
        onChange={(v) =>
          patch((el) => {
            el.position.y = v
          })
        }
      />
      <NumberField
        label="Width"
        value={element.size.width}
        min={10}
        onChange={(v) =>
          patch((el) => {
            el.size.width = v
          })
        }
      />
      <NumberField
        label="Height"
        value={element.size.height}
        min={10}
        onChange={(v) =>
          patch((el) => {
            el.size.height = v
          })
        }
      />
      {/* reflow: true on the patch is what makes this move the element the
          moment it is ticked, on the canvas and in Preview alike. */}
      <ToggleField
        label="Start on new page"
        checked={!!element.pageBreakBefore}
        onChange={(checked) =>
          patch((el) => {
            if (checked) el.pageBreakBefore = true
            // Deleted rather than set to false: the flag is optional in the
            // schema, and templates should not accumulate dead keys.
            else delete el.pageBreakBefore
          })
        }
      />
    </Section>
  )
}

export default PositionSection
