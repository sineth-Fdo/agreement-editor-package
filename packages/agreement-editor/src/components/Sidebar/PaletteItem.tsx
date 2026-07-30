import React from 'react'

import { IconType } from 'react-icons'

import { DRAG_MIME } from '../../models/constants'
import { PaletteDragPayload } from '../../types/editor.types'

interface PaletteItemProps {
  icon: IconType
  label: string
  payload: PaletteDragPayload
  /** Click fallback for users who prefer not to drag. */
  onClick: () => void
}

function PaletteItem({
  icon: Icon,
  label,
  payload,
  onClick
}: PaletteItemProps) {
  return (
    <button
      type="button"
      draggable
      onClick={onClick}
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload))
        e.dataTransfer.effectAllowed = 'copy'
      }}
      className="flex cursor-grab flex-col items-center gap-1 rounded border border-gray-200 bg-white px-1 py-2 text-gray-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 active:cursor-grabbing"
      title={`Drag onto a page, or click to insert: ${label}`}
    >
      <Icon size={18} />
      <span className="text-[10px] leading-tight">{label}</span>
    </button>
  )
}

export default PaletteItem
