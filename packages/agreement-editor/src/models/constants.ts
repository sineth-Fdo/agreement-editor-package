/**
 * Editor-wide constants. A4 dimensions are expressed in CSS px at 96 DPI so
 * the on-screen page is exactly what prints.
 */
import { PageMargins } from '../types/template.types'

export const PAGE_SIZES = {
  A4: { width: 794, height: 1123 }
} as const

export const DEFAULT_MARGINS: PageMargins = {
  top: 72,
  right: 72,
  bottom: 72,
  left: 72
}

/** Distance of the header/footer band from the physical page edge (like Word). */
export const HEADER_EDGE_OFFSET = 20
export const FOOTER_EDGE_OFFSET = 20
export const DEFAULT_HEADER_HEIGHT = 44
export const DEFAULT_FOOTER_HEIGHT = 36

export const MIN_ZOOM = 0.25
export const MAX_ZOOM = 3
export const ZOOM_STEP = 0.1
export const ZOOM_PRESETS = [0.5, 0.75, 1, 1.25, 1.5, 2]

export const HISTORY_LIMIT = 100

/**
 * Side-panel widths, in px. `min`/`max` bound the drag; the canvas keeps
 * `CANVAS_MIN_WIDTH` whatever happens, so dragging a panel can never squeeze
 * the page out of the middle — that is the point of the exercise, not a
 * defensive extra.
 */
export const SIDEBAR_WIDTH = { min: 176, max: 420, default: 208 }
export const PROPERTIES_WIDTH = { min: 232, max: 520, default: 288 }
export const CANVAS_MIN_WIDTH = 360
/** Painted width of one resize handle; two of them sit beside the canvas. */
export const PANEL_HANDLE_WIDTH = 4
/** Keyboard step for the resize handles (Shift = 4x). */
export const PANEL_RESIZE_STEP = 16

/** MIME type used for palette drag-and-drop payloads. */
export const DRAG_MIME = 'application/x-agreement-element'

export const FONT_FAMILIES = [
  'Arial',
  'Helvetica',
  'Times New Roman',
  'Georgia',
  'Garamond',
  'Courier New',
  'Verdana',
  'Tahoma',
  'Trebuchet MS'
]

export const FONT_SIZES = [
  8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 72
]

export const COLOR_PRESETS = [
  '#000000',
  '#374151',
  '#6b7280',
  '#9ca3af',
  '#ffffff',
  '#b91c1c',
  '#c2410c',
  '#a16207',
  '#15803d',
  '#0e7490',
  '#1d4ed8',
  '#6d28d9',
  '#be185d',
  '#fef08a',
  '#bbf7d0',
  '#bfdbfe'
]

export const LOCAL_STORAGE_KEY = 'agreement-editor:draft'
