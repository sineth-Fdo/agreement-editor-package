/**
 * One printable A4 page: margin guides, header band, body drop-zone, footer
 * band. Used both by the editor canvas (mode="edit") and the Preview modal
 * (mode="preview") so what you preview is exactly what you designed.
 */
import React from 'react'

import { MdDeleteOutline } from 'react-icons/md'

import HeaderFooterBand from './HeaderFooterBand'
import SnapGuideLines from './SnapGuideLines'
import { useCanvasDrop } from '../../hooks/useCanvasDrop'
import { canGrowInPreview, usePreviewFlow } from '../../hooks/usePreviewFlow'
import { useEditorStore } from '../../store/editorStore'
import { RenderMode } from '../../types/editor.types'
import { TemplatePage } from '../../types/template.types'
import { getContentSize, getPageDimensions } from '../../utils/templateUtils'
import ElementFrame from '../Elements/ElementFrame'
import ElementRenderer from '../Elements/ElementRenderer'

interface PageViewProps {
  page: TemplatePage
  pageCount: number
  mode: RenderMode
}

function PageView({ page, pageCount, mode }: PageViewProps) {
  const setup = useEditorStore((s) => s.template.pageSetup)
  const header = useEditorStore((s) => s.template.header)
  const footer = useEditorStore((s) => s.template.footer)
  const snapGuides = useEditorStore((s) => s.snapGuides)
  const dropHandlers = useCanvasDrop('page', page.id)

  const dims = getPageDimensions(setup)
  const content = getContentSize(setup)
  const isEdit = mode === 'edit'
  // Preview only: repeat elements grow past their box, so everything below
  // them has to move down instead of being overlapped.
  const flow = usePreviewFlow(page.elements, !isEdit)

  return (
    <div
      className="group/page relative bg-white shadow-md"
      style={{ width: dims.width, height: dims.height }}
    >
      {isEdit && (
        <div
          className="pointer-events-none absolute border border-dashed border-gray-200"
          style={{
            left: setup.margins.left,
            top: setup.margins.top,
            width: content.width,
            height: content.height
          }}
        />
      )}

      <HeaderFooterBand
        kind="header"
        config={header}
        setup={setup}
        mode={mode}
      />

      {/* Body — the coordinate space of page elements starts at the margins. */}
      <div
        className="absolute"
        style={{
          left: setup.margins.left,
          top: setup.margins.top,
          width: content.width,
          height: content.height
        }}
        {...(isEdit ? dropHandlers : {})}
      >
        {isEdit && page.elements.length === 0 && (
          <div className="pointer-events-none flex h-full items-center justify-center text-sm text-gray-300">
            Drag elements from the left panel
          </div>
        )}
        {isEdit &&
          snapGuides &&
          snapGuides.region === 'page' &&
          snapGuides.pageId === page.id && (
            <SnapGuideLines x={snapGuides.x} y={snapGuides.y} />
          )}
        {page.elements.map((el) =>
          isEdit ? (
            <ElementFrame
              key={el.id}
              element={el}
              region="page"
              pageId={page.id}
            />
          ) : el.visibility.hidden ? null : (
            <div
              key={el.id}
              ref={flow.register(el.id)}
              className="absolute"
              style={{
                left: el.position.x,
                top: el.position.y,
                width: el.size.width,
                // A growable element hugs its expanded content (the authored
                // height becomes a floor); everything else keeps its exact box.
                ...(canGrowInPreview(el)
                  ? { minHeight: el.size.height }
                  : { height: el.size.height }),
                transform: flow.offsetOf(el.id)
                  ? `translateY(${flow.offsetOf(el.id)}px)`
                  : undefined
              }}
            >
              <ElementRenderer element={el} mode="preview" />
            </div>
          )
        )}
      </div>

      <HeaderFooterBand
        kind="footer"
        config={footer}
        setup={setup}
        mode={mode}
      />

      {isEdit && pageCount > 1 && (
        <button
          type="button"
          title="Delete page (elements on it are removed)"
          className="absolute right-2 top-2 hidden rounded p-1 text-gray-300 hover:bg-red-50 hover:text-red-500 group-hover/page:block"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => useEditorStore.getState().deletePage(page.id)}
        >
          <MdDeleteOutline size={16} />
        </button>
      )}
    </div>
  )
}

export default PageView
