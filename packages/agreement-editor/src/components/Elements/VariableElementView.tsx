/**
 * Standalone runtime-data placeholder. Shown as a highlighted chip while
 * designing; the Preview mode (and later the real renderer) swaps it for the
 * actual value.
 */
import React from 'react'

import { sampleValue } from '../../models/variables'
import { RenderMode } from '../../types/editor.types'
import { VariableElement } from '../../types/template.types'
import { elementStyleToCss } from '../../utils/styleUtils'

interface VariableElementViewProps {
  element: VariableElement
  mode: RenderMode
}

function VariableElementView({ element, mode }: VariableElementViewProps) {
  const css = elementStyleToCss(element.style)

  if (mode === 'preview') {
    return (
      <div
        style={{ ...css, width: '100%', height: '100%', overflow: 'hidden' }}
      >
        {sampleValue(element.content.path)}
      </div>
    )
  }

  return (
    <div
      style={{ ...css, width: '100%', height: '100%' }}
      className="flex items-center overflow-hidden"
      title={element.content.label}
    >
      <span
        className="inline-block max-w-full truncate rounded border border-indigo-300 bg-indigo-50 px-1.5 text-indigo-700"
        style={{
          fontFamily: element.style.fontFamily,
          fontSize: element.style.fontSize
        }}
      >
        {`{{${element.content.path}}}`}
      </span>
    </div>
  )
}

export default VariableElementView
