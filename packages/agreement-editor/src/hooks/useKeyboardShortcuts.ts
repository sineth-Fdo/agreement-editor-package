/**
 * Word-style global shortcuts: undo/redo, save, duplicate, delete, arrow
 * nudging and escape. All shortcuts stand down while the user is typing in
 * an input or a contentEditable region.
 */
import { useEffect } from 'react'

import { useEditorStore } from '../store/editorStore'

const isTypingTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable
  )
}

export const useKeyboardShortcuts = (onSave: () => void): void => {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const store = useEditorStore.getState()

      if (e.ctrlKey || e.metaKey) {
        const key = e.key.toLowerCase()
        if (key === 'z') {
          e.preventDefault()
          if (e.shiftKey) store.redo()
          else store.undo()
        } else if (key === 'y') {
          e.preventDefault()
          store.redo()
        } else if (key === 's') {
          e.preventDefault()
          onSave()
        } else if (key === '/' && !isTypingTarget(e.target)) {
          // Ctrl+/ opens the element palette — but NOT while typing: inside
          // a text element it opens the inline variable picker instead
          // (handled by TextElementView's own keydown).
          e.preventDefault()
          store.setCommandPaletteOpen(!store.commandPaletteOpen)
        } else if (
          key === 'd' &&
          store.selection &&
          !isTypingTarget(e.target)
        ) {
          e.preventDefault()
          store.duplicateElement(store.selection.elementId)
        } else if (
          key === 'c' &&
          store.selection &&
          !isTypingTarget(e.target)
        ) {
          e.preventDefault()
          store.copyElement(store.selection.elementId)
        } else if (
          key === 'v' &&
          store.clipboard &&
          !isTypingTarget(e.target)
        ) {
          e.preventDefault()
          store.pasteClipboard()
        } else if (
          key === 'x' &&
          store.selection &&
          !isTypingTarget(e.target)
        ) {
          e.preventDefault()
          store.copyElement(store.selection.elementId)
          store.deleteElement(store.selection.elementId)
        }
        return
      }

      if (isTypingTarget(e.target)) return

      // Notion-style: "/" opens the searchable insert palette.
      if (e.key === '/' && !store.commandPaletteOpen) {
        e.preventDefault()
        store.setCommandPaletteOpen(true)
        return
      }

      if (e.key === 'Escape') {
        if (store.commandPaletteOpen) store.setCommandPaletteOpen(false)
        else if (store.previewOpen) store.setPreviewOpen(false)
        else if (store.editingElementId) store.setEditing(null)
        else store.select(null)
        return
      }

      if (!store.selection) return

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        store.deleteElement(store.selection.elementId)
        return
      }

      const step = e.shiftKey ? 10 : 1
      const nudges: Record<string, [number, number]> = {
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0]
      }
      const nudge = nudges[e.key]
      if (nudge) {
        e.preventDefault()
        store.moveElementBy(store.selection.elementId, nudge[0], nudge[1])
      }
    }

    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onSave])
}
