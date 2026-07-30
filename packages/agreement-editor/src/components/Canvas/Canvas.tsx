/**
 * Scrollable, zoomable page stack (the "document" area of the Word-like
 * shell). Zoom is a CSS transform on each page; the outer wrapper is sized
 * to the scaled dimensions so scrollbars stay correct at any zoom level.
 */
import React from 'react'

import { MdAdd } from 'react-icons/md'

import PageView from './PageView'
import { useEditorStore } from '../../store/editorStore'
import { getPageDimensions } from '../../utils/templateUtils'

function Canvas() {
  const pages = useEditorStore((s) => s.template.pages)
  const setup = useEditorStore((s) => s.template.pageSetup)
  const zoom = useEditorStore((s) => s.zoom)
  const select = useEditorStore((s) => s.select)

  const dims = getPageDimensions(setup)

  return (
    <div
      className="min-w-0 flex-1 overflow-auto bg-gray-300/60"
      onPointerDown={() => select(null)}
    >
      <div
        className="mx-auto flex flex-col items-center gap-6 py-8"
        style={{ width: dims.width * zoom + 48, maxWidth: 'none' }}
      >
        {pages.map((page, i) => (
          <div key={page.id} className="relative">
            <span className="absolute -top-5 left-0 text-[11px] text-gray-500">
              Page {i + 1} of {pages.length}
            </span>
            {/* Outer box reserves the scaled footprint; inner box renders at 100% and scales. */}
            <div
              style={{ width: dims.width * zoom, height: dims.height * zoom }}
            >
              <div
                style={{
                  transform: `scale(${zoom})`,
                  transformOrigin: 'top left',
                  width: dims.width,
                  height: dims.height
                }}
              >
                <PageView page={page} pageCount={pages.length} mode="edit" />
              </div>
            </div>
          </div>
        ))}

        <button
          type="button"
          className="flex items-center gap-1 rounded border border-dashed border-gray-400 px-3 py-1.5 text-xs text-gray-500 hover:border-gray-500 hover:text-gray-700"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => useEditorStore.getState().addPageAfter(null)}
        >
          <MdAdd size={14} /> Add page
        </button>
      </div>
    </div>
  )
}

export default Canvas
