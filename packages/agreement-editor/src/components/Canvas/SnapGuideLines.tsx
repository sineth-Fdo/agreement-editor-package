/**
 * Smart-guide lines rendered inside a region while an element is dragged:
 * solid rose for the region's centre lines, dashed blue for edges and
 * alignment with other elements.
 */
import React from 'react'

import { SnapGuideLine } from '../../types/editor.types'

const color = (kind: SnapGuideLine['kind']): string =>
  kind === 'center' ? '#f43f5e' : '#60a5fa'

const style = (kind: SnapGuideLine['kind']): 'solid' | 'dashed' =>
  kind === 'center' ? 'solid' : 'dashed'

interface SnapGuideLinesProps {
  x: SnapGuideLine | null
  y: SnapGuideLine | null
}

function SnapGuideLines({ x, y }: SnapGuideLinesProps) {
  return (
    <>
      {x && (
        <div
          className="pointer-events-none absolute z-40"
          style={{
            left: x.position,
            top: 0,
            bottom: 0,
            width: 0,
            borderLeft: `1px ${style(x.kind)} ${color(x.kind)}`
          }}
        />
      )}
      {y && (
        <div
          className="pointer-events-none absolute z-40"
          style={{
            top: y.position,
            left: 0,
            right: 0,
            height: 0,
            borderTop: `1px ${style(y.kind)} ${color(y.kind)}`
          }}
        />
      )}
    </>
  )
}

export default SnapGuideLines
