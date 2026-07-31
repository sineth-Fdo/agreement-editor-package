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
import {
  canGrowInPreview,
  PreviewFlowReport,
  usePreviewFlow
} from '../../hooks/usePreviewFlow'
import { useTextFlow } from '../../hooks/useTextFlow'
import { useEditorStore } from '../../store/editorStore'
import { RenderMode } from '../../types/editor.types'
import { AgreementElement, TemplatePage } from '../../types/template.types'
import { getContentSize, getPageDimensions } from '../../utils/templateUtils'
import ElementFrame from '../Elements/ElementFrame'
import ElementRenderer from '../Elements/ElementRenderer'

/** A slice of an element that began on an earlier page (Preview only). */
export interface PageSpillIn {
  element: AgreementElement
  /** Top of the window this page shows, in the page body's coordinates. */
  outerTop: number
  /**
   * Offset of the element inside that window. Negative for a continuation —
   * the part already shown sits above the window and only the remainder is
   * visible. Zero for a whole element that merely MOVED here.
   */
  innerTop: number
  /**
   * Height this page shows. Undefined means "all of it": an element that moved
   * here and fits is not a slice of anything.
   */
  clipHeight?: number
}

interface PageViewProps {
  page: TemplatePage
  pageCount: number
  mode: RenderMode
  /** Preview only: content continuing from, or moved on from, a previous page. */
  spillIn?: PageSpillIn[]
  /** Preview only: elements that have moved to a later page and must not render here. */
  movedAway?: Set<string>
  /** Preview only: reports this page's overflow and what it displaced. */
  onFlow?: (report: PreviewFlowReport) => void
}

function PageView({
  page,
  pageCount,
  mode,
  spillIn,
  movedAway,
  onFlow
}: PageViewProps) {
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
  const flow = usePreviewFlow(page.elements, !isEdit, content.height, onFlow)
  // A paragraph that outgrows the printable area is split at the boundary, its
  // tail moving to the next page.
  //
  // EDIT MODE ONLY, deliberately. The split is template state, so Preview and
  // the export read the very same result the canvas produced — that is what
  // keeps the three in step. Letting Preview flow as well would put two owners
  // on the same elements (the modal renders while the canvas is still mounted)
  // and they would race to split the same paragraph.
  const bodyRef = React.useRef<HTMLDivElement>(null)
  useTextFlow(bodyRef, page, content.height, isEdit)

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
        ref={bodyRef}
        className="absolute"
        style={{
          left: setup.margins.left,
          top: setup.margins.top,
          width: content.width,
          height: content.height,
          // Preview is a dress rehearsal for the printed page, which cannot
          // show anything past the printable area — .agreement-page clips on
          // export too. Whatever is cut here reappears on the next page as a
          // spill-in, rather than being lost.
          overflow: isEdit ? undefined : 'hidden'
        }}
        {...(isEdit ? dropHandlers : {})}
      >
        {/* Content continuing from an earlier page, drawn before the page's
            own elements so it can never cover them. */}
        {!isEdit &&
          spillIn?.map(({ element, outerTop, innerTop, clipHeight }) => (
            // Outer box = the window this page shows; inner box holds the
            // element shifted so the right lines land inside that window.
            <div
              key={`flow-${element.id}-${outerTop}-${innerTop}`}
              className="pointer-events-none absolute"
              style={{
                left: element.position.x,
                top: outerTop,
                width: element.size.width,
                ...(clipHeight === undefined
                  ? {}
                  : { height: clipHeight, overflow: 'hidden' })
              }}
            >
              <div className="absolute" style={{ top: innerTop, width: '100%' }}>
                <ElementRenderer element={element} mode="preview" />
              </div>
            </div>
          ))}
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
          !isEdit && movedAway?.has(el.id) ? null : isEdit ? (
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
                // Content continuing on the next page is cut at its last whole
                // LINE, not at the page edge, which would slice whichever line
                // straddles the boundary.
                //
                // clip-path rather than height+overflow on purpose: it paints
                // less WITHOUT changing layout, so measuring this element still
                // reports its full height. Shrinking the box instead makes the
                // overflow disappear, which drops the clip, which brings the
                // overflow back — an infinite render loop.
                ...(flow.clipOf(el.id) !== undefined
                  ? {
                      clipPath: `inset(0 0 calc(100% - ${flow.clipOf(el.id)}px) 0)`
                    }
                  : {}),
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
