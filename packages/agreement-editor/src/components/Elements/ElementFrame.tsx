/**
 * Edit-mode wrapper around every element: absolute positioning, selection
 * ring, move gesture, 8 resize handles, lock/hidden affordances.
 * Preview mode bypasses this component entirely (see PageView).
 */
import React from 'react'

import clsx from 'clsx'
import { MdLock } from 'react-icons/md'

import ElementRenderer from './ElementRenderer'
import { useElementInteraction } from '../../hooks/useElementInteraction'
import { useEditorStore } from '../../store/editorStore'
import { Region, ResizeHandle } from '../../types/editor.types'
import { AgreementElement, TextKind } from '../../types/template.types'

const TEXT_KINDS: TextKind[] = ['text', 'heading', 'paragraph']

const HANDLES: { handle: ResizeHandle; className: string }[] = [
  { handle: 'nw', className: '-left-1 -top-1 cursor-nwse-resize' },
  {
    handle: 'n',
    className: 'left-1/2 -top-1 -translate-x-1/2 cursor-ns-resize'
  },
  { handle: 'ne', className: '-right-1 -top-1 cursor-nesw-resize' },
  {
    handle: 'e',
    className: '-right-1 top-1/2 -translate-y-1/2 cursor-ew-resize'
  },
  { handle: 'se', className: '-right-1 -bottom-1 cursor-nwse-resize' },
  {
    handle: 's',
    className: 'left-1/2 -bottom-1 -translate-x-1/2 cursor-ns-resize'
  },
  { handle: 'sw', className: '-left-1 -bottom-1 cursor-nesw-resize' },
  {
    handle: 'w',
    className: '-left-1 top-1/2 -translate-y-1/2 cursor-ew-resize'
  }
]

interface ElementFrameProps {
  element: AgreementElement
  region: Region
  pageId: string | null
}

function ElementFrame({ element, region, pageId }: ElementFrameProps) {
  const selected = useEditorStore((s) => s.selection?.elementId === element.id)
  const editing = useEditorStore((s) => s.editingElementId === element.id)
  const { startMove, startResize } = useElementInteraction(
    element,
    region,
    pageId
  )

  const onDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (element.locked) return
    if (TEXT_KINDS.indexOf(element.type as TextKind) !== -1) {
      useEditorStore.getState().setEditing(element.id)
    }
  }

  return (
    <div
      className={clsx(
        'absolute select-none',
        !element.locked && !editing && 'cursor-move',
        element.visibility.hidden && 'opacity-40',
        selected ? 'ring-1 ring-blue-500' : 'hover:ring-1 hover:ring-blue-300'
      )}
      style={{
        left: element.position.x,
        top: element.position.y,
        width: element.size.width,
        height: element.size.height,
        zIndex: selected ? 30 : undefined
      }}
      onPointerDown={startMove}
      onDoubleClick={onDoubleClick}
    >
      <ElementRenderer element={element} mode="edit" />

      {element.visibility.hidden && (
        <div className="pointer-events-none absolute inset-0 border border-dashed border-gray-400" />
      )}

      {selected && element.locked && (
        <div className="absolute -right-2 -top-2 z-10 rounded-full bg-gray-700 p-0.5 text-white">
          <MdLock size={10} />
        </div>
      )}

      {selected && !element.locked && !editing && (
        <>
          {HANDLES.map(({ handle, className }) => (
            <div
              key={handle}
              className={clsx(
                'absolute z-10 h-2 w-2 rounded-sm border border-blue-500 bg-white',
                className
              )}
              onPointerDown={(e) => startResize(e, handle)}
            />
          ))}
        </>
      )}
    </div>
  )
}

export default ElementFrame
