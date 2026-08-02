/**
 * Widths of the two side panels, and the rule that keeps them off the canvas.
 *
 * Each panel has its own min/max, but the binding constraint is the CANVAS:
 * whatever a drag asks for, the page in the middle keeps `CANVAS_MIN_WIDTH`.
 * So the effective maximum is computed against the shell's current width and
 * the OTHER panel, not from a constant — otherwise a wide properties panel
 * plus a wide sidebar would add up to more than the window on a laptop and
 * push the document out of view.
 *
 * The same clamp runs when the shell itself resizes (window, split view, the
 * host's own layout), which is what stops a panel that was legal at 1080p from
 * covering the canvas at 720p.
 *
 * Session state on purpose: this package never touches storage, so a host that
 * wants remembered widths owns that, exactly as it owns drafts.
 */
import { RefObject, useCallback, useEffect, useState } from 'react'

import {
  CANVAS_MIN_WIDTH,
  PANEL_HANDLE_WIDTH,
  PROPERTIES_WIDTH,
  SIDEBAR_WIDTH
} from '../models/constants'

export type PanelId = 'sidebar' | 'properties'

const BOUNDS = { sidebar: SIDEBAR_WIDTH, properties: PROPERTIES_WIDTH }

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(Math.round(value), min), Math.max(min, max))

/**
 * Width the two panels may share: the shell, less the canvas minimum and the
 * two handles. The handles are part of the row, so leaving them out of the
 * arithmetic quietly costs the canvas their width.
 */
const panelRoom = (shellWidth: number): number =>
  shellWidth - CANVAS_MIN_WIDTH - 2 * PANEL_HANDLE_WIDTH

export interface PanelWidths {
  sidebar: number
  properties: number
  /** Effective max for one panel right now, given the shell and its sibling. */
  maxFor: (panel: PanelId) => number
  setWidth: (panel: PanelId, width: number) => void
  reset: (panel: PanelId) => void
}

export const usePanelWidths = (
  // `| null` because React 19's useRef<T>(null) yields RefObject<T | null>.
  shellRef: RefObject<HTMLElement | null>
): PanelWidths => {
  const [widths, setWidths] = useState({
    sidebar: SIDEBAR_WIDTH.default,
    properties: PROPERTIES_WIDTH.default
  })

  /**
   * Room this panel may take: its own ceiling, or what is left after the other
   * panel and the canvas minimum — whichever is smaller. Before the shell has
   * measured (SSR, first paint) only the static bounds apply.
   */
  const maxFor = useCallback(
    (panel: PanelId, current = widths): number => {
      const shell = shellRef.current?.clientWidth ?? 0
      const other = panel === 'sidebar' ? current.properties : current.sidebar
      const ceiling = BOUNDS[panel].max
      if (!shell) return ceiling
      return Math.min(ceiling, panelRoom(shell) - other)
    },
    [shellRef, widths]
  )

  const setWidth = useCallback(
    (panel: PanelId, width: number) => {
      setWidths((current) => ({
        ...current,
        [panel]: clamp(width, BOUNDS[panel].min, maxFor(panel, current))
      }))
    },
    [maxFor]
  )

  const reset = useCallback(
    (panel: PanelId) => setWidth(panel, BOUNDS[panel].default),
    [setWidth]
  )

  // Re-clamp when the shell changes size: a width that left room for the
  // canvas in a wide window must not survive into a narrow one.
  useEffect(() => {
    const shell = shellRef.current
    if (!shell || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(() => {
      setWidths((current) => {
        const available = panelRoom(shell.clientWidth)
        if (available <= 0) return current
        // Give the surplus back in proportion, so neither panel collapses
        // alone when the window narrows.
        const total = current.sidebar + current.properties
        const scale = total > available ? available / total : 1
        const sidebar = clamp(
          current.sidebar * scale,
          SIDEBAR_WIDTH.min,
          SIDEBAR_WIDTH.max
        )
        const properties = clamp(
          current.properties * scale,
          PROPERTIES_WIDTH.min,
          PROPERTIES_WIDTH.max
        )
        return sidebar === current.sidebar && properties === current.properties
          ? current
          : { sidebar, properties }
      })
    })
    observer.observe(shell)
    return () => observer.disconnect()
  }, [shellRef])

  return {
    sidebar: widths.sidebar,
    properties: widths.properties,
    maxFor: (panel: PanelId) => maxFor(panel),
    setWidth,
    reset
  }
}
