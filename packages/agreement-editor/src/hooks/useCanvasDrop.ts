/**
 * Drop target behaviour for a page body / header / footer region.
 * Accepts palette elements and variables (HTML5 DnD, JSON payload under DRAG_MIME).
 */
import { DragEvent, useCallback } from 'react'

import { commitActiveTextEdit } from './useElementInteraction'
import { DRAG_MIME } from '../models/constants'
import { createElement, createVariableElement } from '../models/elementFactory'
import { findElementDefinition } from '../models/elementRegistry'
import { useEditorStore } from '../store/editorStore'
import { PaletteDragPayload, Region } from '../types/editor.types'
import { getContentSize } from '../utils/templateUtils'

interface CanvasDropHandlers {
  onDragOver: (e: DragEvent<HTMLDivElement>) => void
  onDrop: (e: DragEvent<HTMLDivElement>) => void
}

export const useCanvasDrop = (
  region: Region,
  pageId: string | null
): CanvasDropHandlers => {
  const onDragOver = useCallback((e: DragEvent<HTMLDivElement>) => {
    if (e.dataTransfer.types.indexOf(DRAG_MIME) !== -1) {
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
    }
  }, [])

  const onDrop = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      const raw = e.dataTransfer.getData(DRAG_MIME)
      if (!raw) return
      e.preventDefault()
      e.stopPropagation()
      // Commit any in-progress text edit before the drop mutates the template.
      commitActiveTextEdit()

      const store = useEditorStore.getState()
      let payload: PaletteDragPayload
      try {
        payload = JSON.parse(raw) as PaletteDragPayload
      } catch {
        return
      }

      const definition = payload.presetId
        ? findElementDefinition(payload.presetId)
        : undefined

      // "Page Break" is a command, not an element: insert a fresh page after this one.
      if (
        payload.kind === 'palette-element' &&
        (payload.elementType === 'pageBreak' || definition?.isPageBreak)
      ) {
        if (region === 'page') store.addPageAfter(pageId)
        return
      }

      const element =
        payload.kind === 'palette-variable' && payload.variablePath
          ? createVariableElement(payload.variablePath)
          : definition?.create
            ? definition.create()
            : payload.elementType && payload.elementType !== 'pageBreak'
              ? createElement(payload.elementType)
              : null
      if (!element) return

      // currentTarget's rect is already zoom-scaled (CSS transform), so divide out the zoom.
      const rect = e.currentTarget.getBoundingClientRect()
      const { zoom, template } = store
      const localX = (e.clientX - rect.left) / zoom
      const localY = (e.clientY - rect.top) / zoom

      const content = getContentSize(template.pageSetup)
      const regionH =
        region === 'header'
          ? template.header.height
          : region === 'footer'
            ? template.footer.height
            : content.height

      element.position = {
        x: Math.round(
          Math.min(
            Math.max(0, localX - element.size.width / 2),
            Math.max(0, content.width - element.size.width)
          )
        ),
        y: Math.round(
          Math.min(
            Math.max(0, localY - element.size.height / 2),
            Math.max(0, regionH - element.size.height)
          )
        )
      }
      store.addElement(region, pageId, element)
    },
    [region, pageId]
  )

  return { onDragOver, onDrop }
}
