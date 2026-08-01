/**
 * The editor's "insert a variable here" gesture, in one place.
 *
 * Ctrl+/ (Cmd+/ on macOS) means the same thing everywhere a variable can be
 * inserted — inside a text element and inside the signature Template Builder —
 * so the predicate is shared rather than re-typed per surface. Outside a
 * typing context the same chord opens the element palette
 * (`useKeyboardShortcuts`), which is why every caller checks it before the
 * global handler sees the event.
 */
export interface ShortcutEvent {
  key: string
  ctrlKey?: boolean
  metaKey?: boolean
}

export const isVariablePickerShortcut = (event: ShortcutEvent): boolean =>
  (event.ctrlKey === true || event.metaKey === true) && event.key === '/'

/** Ctrl/Cmd+D — duplicate, matching the canvas's own shortcut. */
export const isDuplicateShortcut = (event: ShortcutEvent): boolean =>
  (event.ctrlKey === true || event.metaKey === true) &&
  event.key.toLowerCase() === 'd'

/** Ctrl/Cmd+Z, and Ctrl/Cmd+Shift+Z or Ctrl+Y for redo. */
export const isUndoShortcut = (
  event: ShortcutEvent & { shiftKey?: boolean }
): boolean =>
  (event.ctrlKey === true || event.metaKey === true) &&
  event.key.toLowerCase() === 'z' &&
  event.shiftKey !== true

export const isRedoShortcut = (
  event: ShortcutEvent & { shiftKey?: boolean }
): boolean =>
  (event.ctrlKey === true || event.metaKey === true) &&
  ((event.key.toLowerCase() === 'z' && event.shiftKey === true) ||
    event.key.toLowerCase() === 'y')
