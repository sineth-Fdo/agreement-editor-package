/**
 * The drag handle between a side panel and the canvas.
 *
 * Pointer events with capture, so a fast drag that leaves the 5px strip — or
 * leaves the window entirely — keeps resizing instead of stopping dead. The
 * width is recomputed from the pointer's absolute position rather than
 * accumulated deltas, so it cannot drift out of step with the cursor when a
 * clamp bites at the min or max.
 *
 * It is a real `separator` with arrow-key support: this is the only way to
 * change the layout, so it cannot be mouse-only. Double-click restores the
 * default width.
 */
import React, { useRef } from 'react'

import clsx from 'clsx'

import { PANEL_RESIZE_STEP } from '../models/constants'

interface PanelResizerProps {
  /** Which side the PANEL is on — the canvas is always the other side. */
  side: 'left' | 'right'
  label: string
  width: number
  min: number
  max: number
  onResize: (width: number) => void
  onReset: () => void
}

function PanelResizer({
  side,
  label,
  width,
  min,
  max,
  onResize,
  onReset
}: PanelResizerProps) {
  const dragging = useRef(false)

  const widthAt = (clientX: number, rect: DOMRect): number =>
    side === 'left' ? clientX - rect.left : rect.right - clientX

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    // The panel's own box is the frame of reference, so the handle tracks the
    // pointer even when the shell is not flush with the viewport.
    const panel =
      side === 'left'
        ? e.currentTarget.previousElementSibling
        : e.currentTarget.nextElementSibling
    if (!(panel instanceof HTMLElement)) return
    const rect = panel.getBoundingClientRect()
    dragging.current = true
    e.currentTarget.setPointerCapture(e.pointerId)
    // Kill text selection and cursor flicker for the whole gesture.
    document.body.style.userSelect = 'none'
    document.body.style.cursor = 'col-resize'

    const move = (ev: PointerEvent): void => {
      if (dragging.current) onResize(widthAt(ev.clientX, rect))
    }
    const up = (): void => {
      dragging.current = false
      document.body.style.userSelect = ''
      document.body.style.cursor = ''
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    const step = PANEL_RESIZE_STEP * (e.shiftKey ? 4 : 1)
    // "Wider" is away from the canvas, which is a different arrow per side.
    const grow = side === 'left' ? 'ArrowRight' : 'ArrowLeft'
    const shrink = side === 'left' ? 'ArrowLeft' : 'ArrowRight'
    if (e.key === grow) onResize(width + step)
    else if (e.key === shrink) onResize(width - step)
    else if (e.key === 'Home') onReset()
    else return
    e.preventDefault()
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onPointerDown={handlePointerDown}
      onDoubleClick={onReset}
      onKeyDown={handleKeyDown}
      title={`${label} — drag to resize, double-click to reset`}
      className={clsx(
        'group relative z-10 w-1 flex-none cursor-col-resize bg-gray-200',
        'hover:bg-blue-400 focus:bg-blue-500 focus:outline-none'
      )}
    >
      {/* A 1px line is too thin to grab; widen the HIT area, not the paint. */}
      <span className="absolute inset-y-0 -left-1 -right-1 block" />
    </div>
  )
}

export default PanelResizer
