/**
 * Editor-only types. Nothing here is persisted into the template JSON —
 * keeping runtime editor state and the document schema strictly separated.
 */
import { ElementType } from './template.types'

/** Which container of the document an element lives in. */
export type Region = 'page' | 'header' | 'footer'

export interface EditorSelection {
  elementId: string
  region: Region
  /** Only set when region === 'page'. */
  pageId: string | null
}

/**
 * Payload carried by HTML5 drag-and-drop from the palette / variable list
 * onto a page. Serialised as JSON under the DRAG_MIME type.
 */
export interface PaletteDragPayload {
  kind: 'palette-element' | 'palette-variable'
  /** Element-registry definition id (preferred — carries presets). */
  presetId?: string
  /** 'pageBreak' is a palette-only pseudo element: dropping it inserts a new page. */
  elementType?: ElementType | 'pageBreak'
  variablePath?: string
}

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'

/**
 * A snap line shown while dragging: 'center' = region centre line,
 * 'edge' = region boundary, 'element' = alignment with another element.
 */
export interface SnapGuideLine {
  position: number
  kind: 'center' | 'edge' | 'element'
}

/** Active smart guides for the region an element is being dragged in. */
export interface SnapGuides {
  region: Region
  pageId: string | null
  x: SnapGuideLine | null
  y: SnapGuideLine | null
}

/**
 * How an element/page is being rendered: 'edit' shows editor chrome,
 * 'preview' resolves variables with sample data and hides hidden elements.
 * Lives here (not in ElementRenderer) so element views don't import the
 * renderer back — keeps the module graph cycle-free.
 */
export type RenderMode = 'edit' | 'preview'
