import React from 'react'

import { MdZoomIn, MdZoomOut } from 'react-icons/md'

import ToolbarButton from './ToolbarButton'
import {
  MAX_ZOOM,
  MIN_ZOOM,
  ZOOM_PRESETS,
  ZOOM_STEP
} from '../../models/constants'
import { useEditorStore } from '../../store/editorStore'

function ZoomControl() {
  const zoom = useEditorStore((s) => s.zoom)
  const setZoom = useEditorStore((s) => s.setZoom)

  const current = Math.round(zoom * 100)
  const presetValues = ZOOM_PRESETS.map((z) => Math.round(z * 100))
  const options = (
    presetValues.indexOf(current) === -1
      ? [current, ...presetValues]
      : presetValues
  )
    .sort((a, b) => a - b)
    .map((p) => ({ value: String(p), label: `${p}%` }))

  return (
    <div className="flex items-center gap-0.5">
      <ToolbarButton
        icon={MdZoomOut}
        label="Zoom out"
        disabled={zoom <= MIN_ZOOM}
        onClick={() => setZoom(Math.round((zoom - ZOOM_STEP) * 100) / 100)}
      />
      <select
        title="Zoom"
        aria-label="Zoom"
        value={String(current)}
        onChange={(e) => setZoom(Number(e.target.value) / 100)}
        className="h-7 w-[70px] rounded border border-gray-200 bg-white px-1 text-xs text-gray-700 focus:border-blue-400 focus:outline-none"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ToolbarButton
        icon={MdZoomIn}
        label="Zoom in"
        disabled={zoom >= MAX_ZOOM}
        onClick={() => setZoom(Math.round((zoom + ZOOM_STEP) * 100) / 100)}
      />
    </div>
  )
}

export default ZoomControl
