/**
 * Pointer-based move & resize for elements already on a page.
 * (Palette -> page insertion uses native HTML5 DnD; repositioning uses raw
 * pointer events because we need zoom-compensated live deltas.)
 *
 * Both gestures follow the store's interaction protocol: one history entry
 * per gesture regardless of how many mousemoves fire.
 */
import { useCallback } from 'react'

import { useEditorStore } from '../store/editorStore'
import { Region, ResizeHandle, SnapGuides } from '../types/editor.types'
import { AgreementElement } from '../types/template.types'
import { computeSnap } from '../utils/snapping'
import { getContentSize } from '../utils/templateUtils'

const MIN_WIDTH = 24
const MIN_HEIGHT = 12
/** Magnet strength in SCREEN pixels — divided by zoom so it feels identical at any zoom level. */
const SNAP_SCREEN_PX = 8

/**
 * Gestures call preventDefault(), which suppresses the browser's natural
 * focus change — so a contentEditable being edited would never receive blur
 * and its pending text would never be committed. Blur it explicitly first:
 * the blur handler commits synchronously before the gesture proceeds.
 */
export const commitActiveTextEdit = (): void => {
  const active = document.activeElement
  if (active instanceof HTMLElement && active.isContentEditable) {
    active.blur()
  }
}

interface Interaction {
  startMove: (e: React.PointerEvent) => void
  startResize: (e: React.PointerEvent, handle: ResizeHandle) => void
}

export const useElementInteraction = (
  element: AgreementElement,
  region: Region,
  pageId: string | null
): Interaction => {
  const startMove = useCallback(
    (e: React.PointerEvent) => {
      const store = useEditorStore.getState()
      if (e.button !== 0) return
      e.stopPropagation()
      if (store.editingElementId === element.id) {
        store.select({ elementId: element.id, region, pageId })
        return
      }
      commitActiveTextEdit()
      store.select({ elementId: element.id, region, pageId })
      if (element.locked) return
      e.preventDefault()

      const { zoom, template } = store
      const content = getContentSize(template.pageSetup)
      const regionW = content.width
      const regionH =
        region === 'header'
          ? template.header.height
          : region === 'footer'
            ? template.footer.height
            : content.height
      const origin = { ...element.position }
      const startX = e.clientX
      const startY = e.clientY
      store.beginInteraction()

      const clampX = (value: number) =>
        Math.min(Math.max(0, value), Math.max(0, regionW - element.size.width))
      // Page elements may overshoot top/bottom — the reflow pass turns the
      // overshoot into a page move. Header/footer elements stay in their band.
      const clampY = (value: number) =>
        region === 'page'
          ? Math.min(Math.max(-80, value), regionH - 4)
          : Math.min(
              Math.max(0, value),
              Math.max(0, regionH - element.size.height)
            )

      const onMove = (ev: PointerEvent) => {
        const dx = (ev.clientX - startX) / zoom
        const dy = (ev.clientY - startY) / zoom
        let x = Math.round(clampX(origin.x + dx))
        let y = Math.round(clampY(origin.y + dy))

        // Magnetise to centre lines / edges / other elements (Alt disables).
        let guides: SnapGuides | null = null
        if (!ev.altKey) {
          const snapped = computeSnap(
            useEditorStore.getState().template,
            region,
            pageId,
            element.id,
            { x, y },
            element.size,
            SNAP_SCREEN_PX / zoom
          )
          x = Math.round(clampX(snapped.x))
          y = Math.round(clampY(snapped.y))
          if (snapped.guideX || snapped.guideY) {
            guides = { region, pageId, x: snapped.guideX, y: snapped.guideY }
          }
        }
        useEditorStore.getState().setSnapGuides(guides)
        useEditorStore
          .getState()
          .updateElement(element.id, (el) => ({ ...el, position: { x, y } }), {
            record: false
          })
      }

      const onUp = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        useEditorStore.getState().setSnapGuides(null)
        useEditorStore.getState().endInteraction({ reflow: region === 'page' })
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
    },
    [element.id, element.locked, element.position, element.size, region, pageId]
  )

  const startResize = useCallback(
    (e: React.PointerEvent, handle: ResizeHandle) => {
      const store = useEditorStore.getState()
      if (e.button !== 0 || element.locked) return
      e.stopPropagation()
      commitActiveTextEdit()
      e.preventDefault()

      const { zoom, template } = store
      const content = getContentSize(template.pageSetup)
      const origin = { ...element.position }
      const size = { ...element.size }
      const startX = e.clientX
      const startY = e.clientY
      store.beginInteraction()

      const onMove = (ev: PointerEvent) => {
        const dx = (ev.clientX - startX) / zoom
        const dy = (ev.clientY - startY) / zoom
        let { x, y } = origin
        let { width, height } = size

        if (handle.indexOf('e') !== -1) width = size.width + dx
        if (handle.indexOf('s') !== -1) height = size.height + dy
        if (handle.indexOf('w') !== -1) {
          width = size.width - dx
          x = origin.x + dx
        }
        if (handle.indexOf('n') !== -1) {
          height = size.height - dy
          y = origin.y + dy
        }
        // Clamp to minimum size, keeping the anchored edge fixed.
        if (width < MIN_WIDTH) {
          if (handle.indexOf('w') !== -1) x -= MIN_WIDTH - width
          width = MIN_WIDTH
        }
        if (height < MIN_HEIGHT) {
          if (handle.indexOf('n') !== -1) y -= MIN_HEIGHT - height
          height = MIN_HEIGHT
        }
        x = Math.max(0, Math.min(x, content.width - MIN_WIDTH))
        y = Math.max(0, y)
        width = Math.min(width, content.width - x)

        useEditorStore.getState().updateElement(
          element.id,
          (el) => ({
            ...el,
            position: { x: Math.round(x), y: Math.round(y) },
            size: { width: Math.round(width), height: Math.round(height) }
          }),
          { record: false }
        )
      }

      const onUp = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        useEditorStore.getState().endInteraction({ reflow: region === 'page' })
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
    },
    [element.id, element.locked, element.position, element.size, region]
  )

  return { startMove, startResize }
}
