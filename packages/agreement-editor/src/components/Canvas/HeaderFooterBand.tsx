/**
 * Header/footer band rendered on EVERY page from the single shared config —
 * editing it on any page updates all pages simultaneously (Word behaviour).
 */
import React from 'react'

import clsx from 'clsx'

import SnapGuideLines from './SnapGuideLines'
import { useCanvasDrop } from '../../hooks/useCanvasDrop'
import { FOOTER_EDGE_OFFSET, HEADER_EDGE_OFFSET } from '../../models/constants'
import { useEditorStore } from '../../store/editorStore'
import { RenderMode } from '../../types/editor.types'
import { HeaderFooterConfig, PageSetup } from '../../types/template.types'
import { getContentSize, getPageDimensions } from '../../utils/templateUtils'
import ElementFrame from '../Elements/ElementFrame'
import ElementRenderer from '../Elements/ElementRenderer'

interface HeaderFooterBandProps {
  kind: 'header' | 'footer'
  config: HeaderFooterConfig
  setup: PageSetup
  mode: RenderMode
}

function HeaderFooterBand({
  kind,
  config,
  setup,
  mode
}: HeaderFooterBandProps) {
  const dropHandlers = useCanvasDrop(kind, null)
  const snapGuides = useEditorStore((s) => s.snapGuides)
  if (!config.enabled) return null

  const dims = getPageDimensions(setup)
  const content = getContentSize(setup)
  const top =
    kind === 'header'
      ? HEADER_EDGE_OFFSET
      : dims.height - FOOTER_EDGE_OFFSET - config.height

  const elements = config.elements.map((el) =>
    mode === 'edit' ? (
      <ElementFrame key={el.id} element={el} region={kind} pageId={null} />
    ) : el.visibility.hidden ? null : (
      <div
        key={el.id}
        className="absolute"
        style={{
          left: el.position.x,
          top: el.position.y,
          width: el.size.width,
          height: el.size.height
        }}
      >
        <ElementRenderer element={el} mode="preview" />
      </div>
    )
  )

  return (
    <div
      className={clsx(
        'absolute',
        mode === 'edit' &&
          'group/band border border-dashed border-transparent hover:border-blue-200'
      )}
      style={{
        left: setup.margins.left,
        top,
        width: content.width,
        height: config.height
      }}
      {...(mode === 'edit' ? dropHandlers : {})}
    >
      {mode === 'edit' && (
        <span className="pointer-events-none absolute -top-4 left-0 hidden text-[9px] uppercase tracking-wide text-blue-300 group-hover/band:inline">
          {kind}
        </span>
      )}
      {mode === 'edit' && snapGuides && snapGuides.region === kind && (
        <SnapGuideLines x={snapGuides.x} y={snapGuides.y} />
      )}
      {elements}
    </div>
  )
}

export default HeaderFooterBand
