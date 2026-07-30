/**
 * Tracks the live browser selection while a text element is being edited, so
 * the right panel can swap to selection-styling tools (and reflect active
 * marks) exactly when the user has word(s) selected.
 *
 * Reads the DOM selection directly rather than mirroring it into the store —
 * the selection lives in an uncontrolled contentEditable and changes far too
 * often to be worth persisting. A rAF-throttled `selectionchange` listener
 * re-renders consumers; everything derived is recomputed on render.
 */
import { useEffect, useState } from 'react'

import { useEditorStore } from '../store/editorStore'
import { selectedTokenChip } from '../utils/selectionFormat'

export interface TextSelectionState {
  /** Editing a text element AND a non-empty selection sits inside its editable. */
  active: boolean
  /** The selected text (for a panel header like Styling: "Customer"). */
  text: string
  /** Set when the selection is exactly one variable chip — its {{path}}. */
  tokenPath: string | null
}

const containingElement = (node: Node | null): HTMLElement | null => {
  if (!node) return null
  return node.nodeType === Node.TEXT_NODE
    ? node.parentElement
    : (node as HTMLElement)
}

const INACTIVE: TextSelectionState = {
  active: false,
  text: '',
  tokenPath: null
}

const readSelection = (editing: boolean): TextSelectionState => {
  if (!editing || typeof window === 'undefined') return INACTIVE
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed)
    return INACTIVE

  const host = containingElement(selection.anchorNode)
  const inEditable = host?.closest('[data-editing-editable]')
  if (!inEditable) return INACTIVE

  const chip = selectedTokenChip()
  const text = chip ? '' : selection.toString()
  // A selected chip is "active" even though its own text is chrome-only.
  if (!chip && !text.trim()) return INACTIVE
  return {
    active: true,
    text,
    tokenPath: chip ? (chip.getAttribute('data-token') || '').trim() : null
  }
}

export const useTextSelectionState = (): TextSelectionState => {
  const editing = useEditorStore((s) => s.editingElementId !== null)
  const [, setTick] = useState(0)

  useEffect(() => {
    let raf = 0
    const onChange = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        setTick((t) => t + 1)
      })
    }
    document.addEventListener('selectionchange', onChange)
    return () => {
      document.removeEventListener('selectionchange', onChange)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [])

  return readSelection(editing)
}
