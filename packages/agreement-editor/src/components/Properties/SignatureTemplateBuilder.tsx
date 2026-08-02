/**
 * Signature Template Builder — visual authoring for a reusable signature
 * layout.
 *
 * WHAT IT PRODUCES: a `SignatureTemplateDefinition`, never `AgreementElement`s.
 * The builder edits the TEMPLATE REGISTRY's data; the main agreement changes
 * only when the author saves, and then as one undo step. Nothing here writes
 * HTML — the rows are the same declarative data the canvas, Preview and export
 * already render.
 *
 * WHAT IT REUSES: the run model (`runsToEditableHtml` / `domToRuns`) for text,
 * which is what makes a `{{variable}}` an atomic chip; `useInlineVariablePicker`
 * for insertion, so Ctrl+/ and the "{{" trigger behave exactly as they do in a
 * text element; `SignatureRowPreview` for rendering; the properties panel's own
 * field primitives for the inspector.
 *
 * EDITING HISTORY is local: every structural change is undoable inside the
 * modal, and the main agreement's history sees exactly one entry — the save.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react'

import {
  MdAdd,
  MdClose,
  MdContentCopy,
  MdDelete,
  MdDragIndicator,
  MdHorizontalRule,
  MdKeyboardArrowDown,
  MdKeyboardArrowUp,
  MdRedo,
  MdSpaceBar,
  MdTextFields,
  MdUndo,
  MdViewColumn
} from 'react-icons/md'

import Section from './Section'
import SignatureRowInspector from './SignatureRowInspector'
import { SignatureRowPreview } from './SignatureTemplatePreview'
import { getCollectionCatalog } from '../../models/collections'
import { getCustomVariables } from '../../models/customVariables'
import {
  SignatureRow,
  SignatureTemplateDefinition,
  SignatureTextRow,
  normalizeSignatureTemplate,
  uniqueSignatureTemplateId,
  validateSignatureTemplate
} from '../../models/signatureTemplates'
import { getVariableCatalog } from '../../models/variables'
import { customLoopVariableGroup } from '../../utils/loopVariables'
import { domToRuns, runsToEditableHtml } from '../../utils/richText'
import {
  duplicateRow,
  insertIntoColumn,
  insertRow,
  moveRow,
  newColumnsRow,
  newDividerRow,
  newSpacerRow,
  newTextRow,
  patchRow,
  removeRow,
  reorderRow,
  rowAt,
  rowLabel,
  RowPath,
  samePath
} from '../../utils/signatureBuilder'
import {
  isDuplicateShortcut,
  isRedoShortcut,
  isUndoShortcut,
  isVariablePickerShortcut
} from '../../utils/variableShortcut'
import {
  InlineVariablePicker,
  useInlineVariablePicker
} from '../VariablePicker/InlineVariablePicker'

interface Props {
  /** The template being edited, or a fresh draft with an empty id. */
  initial: SignatureTemplateDefinition
  /** Everything already registered — for id and name uniqueness. */
  existing: SignatureTemplateDefinition[]
  onCancel: () => void
  onSave: (definition: SignatureTemplateDefinition) => void
}

/** Everything the local undo stack restores. */
interface Draft {
  name: string
  description: string
  rows: SignatureRow[]
}

const isTypingTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable)

const toolButton =
  'flex items-center gap-1 rounded border border-gray-200 bg-white px-2 py-1 text-[11px] text-gray-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700'

const iconButton =
  'rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30 disabled:hover:bg-transparent'

function SignatureTemplateBuilder({
  initial,
  existing,
  onCancel,
  onSave
}: Props) {
  const [draft, setDraft] = useState<Draft>(() => ({
    name: initial.name,
    description: initial.description,
    rows: initial.rows
  }))
  const [selected, setSelected] = useState<RowPath | null>(null)
  /** Bumped whenever rows change underneath the editable (undo, reorder). */
  const [editEpoch, setEditEpoch] = useState(0)

  const past = useRef<Draft[]>([])
  const future = useRef<Draft[]>([])
  const [historyDepth, setHistoryDepth] = useState({ past: 0, future: 0 })

  const dialogRef = useRef<HTMLDivElement>(null)
  const editableRef = useRef<HTMLDivElement>(null)
  const dragFrom = useRef<RowPath | null>(null)
  /** Set when Ctrl+/ had to create a line first — opens the picker in it. */
  const pendingPicker = useRef(false)

  // A signature layout does not know which collection a block will bind to,
  // but it CAN loop, so the author's loop variables belong in its picker too —
  // a Sequence variable advances per block exactly as it does per paragraph.
  const loopGroups = useMemo(() => {
    const custom = customLoopVariableGroup()
    return custom ? [custom] : []
  }, [])
  const picker = useInlineVariablePicker(editableRef, loopGroups)

  const selectedRow = rowAt(draft.rows, selected)
  const editingTextPath =
    selected && selectedRow && selectedRow.kind === 'text' ? selected : null
  const editKey = editingTextPath
    ? `${editEpoch}:${editingTextPath.join('-')}`
    : null

  /* ---------------------------------------------------------------- */
  /* State plumbing                                                     */
  /* ---------------------------------------------------------------- */

  /**
   * The live rows, including whatever is currently in the editable.
   *
   * React never re-renders the contentEditable mid-keystroke, so the typed
   * text exists only in the DOM until something asks for it. EVERY action
   * starts here — otherwise styling a line, or saving, would silently discard
   * the words just typed into it.
   */
  const committedRows = (): SignatureRow[] => {
    const node = editableRef.current
    if (!node || !editingTextPath) return draft.rows
    const row = rowAt(draft.rows, editingTextPath)
    if (!row || row.kind !== 'text') return draft.rows
    const runs = domToRuns(node)
    if (JSON.stringify(runs) === JSON.stringify(row.runs)) return draft.rows
    return patchRow<SignatureTextRow>(draft.rows, editingTextPath, { runs })
  }

  /**
   * Folds the live editable back into state, recording it if it changed.
   *
   * Typing is an edit like any other, so it earns its own history entry —
   * otherwise undo after "type, then delete a line" would jump back past the
   * words as well as the line.
   */
  const flush = (): Draft => {
    const rows = committedRows()
    if (rows === draft.rows) return draft
    past.current.push(draft)
    future.current = []
    setHistoryDepth({ past: past.current.length, future: 0 })
    return { ...draft, rows }
  }

  const commit = (next: Partial<Draft>, base: Draft) => {
    past.current.push(base)
    future.current = []
    setHistoryDepth({ past: past.current.length, future: 0 })
    setDraft({ ...base, ...next })
  }

  /** Name/description are typed, so they are set without a history entry. */
  const setMeta = (patch: Partial<Draft>) =>
    setDraft((d) => ({ ...d, ...patch }))

  const undo = () => {
    const previous = past.current.pop()
    if (!previous) return
    future.current.push({ ...draft, rows: committedRows() })
    setDraft(previous)
    setEditEpoch((n) => n + 1)
    setHistoryDepth({
      past: past.current.length,
      future: future.current.length
    })
  }

  const redo = () => {
    const next = future.current.pop()
    if (!next) return
    past.current.push({ ...draft, rows: committedRows() })
    setDraft(next)
    setEditEpoch((n) => n + 1)
    setHistoryDepth({
      past: past.current.length,
      future: future.current.length
    })
  }

  /* ---------------------------------------------------------------- */
  /* Row operations                                                     */
  /* ---------------------------------------------------------------- */

  const addRow = (row: SignatureRow) => {
    const base = flush()
    const result = insertRow(base.rows, selected, row)
    commit({ rows: result.rows }, base)
    setSelected(result.path)
    setEditEpoch((n) => n + 1)
  }

  const addIntoColumn = (rowIndex: number, columnIndex: number) => {
    const base = flush()
    const result = insertIntoColumn(
      base.rows,
      rowIndex,
      columnIndex,
      newTextRow()
    )
    if (!result.path) return
    commit({ rows: result.rows }, base)
    setSelected(result.path)
    setEditEpoch((n) => n + 1)
  }

  const apply = (
    fn: (
      rows: SignatureRow[],
      path: RowPath
    ) => { rows: SignatureRow[]; path: RowPath | null }
  ) => {
    if (!selected) return
    const base = flush()
    const result = fn(base.rows, selected)
    commit({ rows: result.rows }, base)
    setSelected(result.path)
    setEditEpoch((n) => n + 1)
  }

  const patchSelected = (patch: Partial<SignatureRow>) => {
    if (!selected) return
    const base = flush()
    commit({ rows: patchRow(base.rows, selected, patch) }, base)
  }

  /**
   * The ONLY way the selection moves — including to nothing.
   *
   * Deselecting unmounts the editable, and React processes a click
   * synchronously, so the element is gone before the browser's blur can reach
   * `onBlur`. Anything that clears the selection without committing first
   * therefore throws away whatever was just typed. That is why `setSelected`
   * is never called directly outside the row operations, which have already
   * flushed.
   */
  const select = (path: RowPath | null) => {
    if (path === null ? selected === null : samePath(path, selected)) return
    const base = flush()
    if (base !== draft) setDraft(base)
    setSelected(path)
  }

  /* ---------------------------------------------------------------- */
  /* Variable insertion                                                 */
  /* ---------------------------------------------------------------- */

  /**
   * Ctrl+/ — insert a variable at the caret.
   *
   * Inside a line being edited this types "{{", which is the SAME trigger the
   * text-element picker uses, so search, keyboard navigation and atomic chip
   * insertion all come from one implementation. With no line focused it makes
   * one first, so the shortcut always does something.
   */
  const openVariablePicker = () => {
    const node = editableRef.current
    if (node && editingTextPath) {
      node.focus()
      document.execCommand('insertText', false, '{{')
      picker.handleInput()
      return
    }
    pendingPicker.current = true
    addRow(newTextRow(''))
  }

  // Load the selected line into the editable, put the caret at its end, and
  // fire a pending picker request. Keyed by path + epoch so ordinary edits
  // (styling, typing) never reset the DOM under the user.
  useEffect(() => {
    const node = editableRef.current
    if (!node || !editingTextPath) return
    const row = rowAt(draft.rows, editingTextPath)
    if (!row || row.kind !== 'text') return

    node.innerHTML = runsToEditableHtml(row.runs)
    node.focus()
    try {
      document.execCommand('styleWithCSS', false, 'true')
    } catch {
      /* older engines — domToRuns reads tag-based output too */
    }
    const range = document.createRange()
    range.selectNodeContents(node)
    range.collapse(false)
    const selection = window.getSelection()
    if (selection) {
      selection.removeAllRanges()
      selection.addRange(range)
    }
    if (pendingPicker.current) {
      pendingPicker.current = false
      document.execCommand('insertText', false, '{{')
      picker.handleInput()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editKey])

  // Focus the dialog so its key handler sees the keyboard immediately.
  useEffect(() => {
    dialogRef.current?.focus()
  }, [])

  /* ---------------------------------------------------------------- */
  /* Validation & save                                                  */
  /* ---------------------------------------------------------------- */

  const knownPaths = useMemo(() => {
    const paths = getVariableCatalog().reduce<string[]>(
      (acc, group) => acc.concat(group.variables.map((v) => v.path)),
      []
    )
    getCustomVariables().forEach((v) => {
      if (v.name) paths.push(v.name)
    })
    // A template does not know which collection a block will bind to, so any
    // catalogued item field counts as known — plus the loop built-ins.
    getCollectionCatalog().forEach((c) =>
      c.fields.forEach((f) => paths.push(f.path))
    )
    paths.push('index', 'ordinal')
    return paths
  }, [])

  const others = existing.filter((t) => t.id !== initial.id)

  const buildDefinition = (source: Draft): SignatureTemplateDefinition => ({
    ...normalizeSignatureTemplate({
      ...initial,
      id:
        initial.id ||
        uniqueSignatureTemplateId(
          source.name,
          existing.map((t) => t.id)
        ),
      rows: source.rows
    }),
    // The name is deliberately NOT normalised: the normaliser substitutes
    // "Untitled template" for a blank one, which is right when repairing
    // stored data and wrong here — it would hide the empty name from
    // validation and let it be saved.
    name: source.name.trim(),
    description: source.description.trim()
  })

  const validation = useMemo(
    () =>
      validateSignatureTemplate(buildDefinition(draft), {
        knownPaths,
        takenNames: others.map((t) => t.name)
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draft, knownPaths]
  )

  /** Anything the author has changed but not saved. */
  const isDirty = (): boolean =>
    draft.name.trim() !== initial.name.trim() ||
    draft.description.trim() !== initial.description.trim() ||
    JSON.stringify(committedRows()) !== JSON.stringify(initial.rows)

  /** Closing throws the layout away, so it asks when there is one to lose. */
  const requestCancel = () => {
    // eslint-disable-next-line no-alert
    if (isDirty() && !window.confirm('Discard this signature template?')) return
    onCancel()
  }

  const save = () => {
    const rows = committedRows()
    const definition = buildDefinition({ ...draft, rows })
    const result = validateSignatureTemplate(definition, {
      knownPaths,
      takenNames: others.map((t) => t.name)
    })
    if (result.errors.length > 0) return
    onSave(definition)
  }

  /* ---------------------------------------------------------------- */
  /* Keyboard                                                           */
  /* ---------------------------------------------------------------- */

  // Every key is stopped here: the builder is modal, and the canvas's global
  // shortcuts (Delete removes the selected ELEMENT, Ctrl+D duplicates it)
  // must not fire behind it.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement)?.closest?.('[data-variable-picker]')) return
    e.stopPropagation()

    if (isVariablePickerShortcut(e)) {
      e.preventDefault()
      openVariablePicker()
      return
    }
    if (isUndoShortcut(e)) {
      e.preventDefault()
      undo()
      return
    }
    if (isRedoShortcut(e)) {
      e.preventDefault()
      redo()
      return
    }
    if (isDuplicateShortcut(e) && selected) {
      e.preventDefault()
      apply(duplicateRow)
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      if (selected) select(null)
      else requestCancel()
      return
    }
    // Delete removes the selected LINE — but never while the caret is in one.
    if (
      (e.key === 'Delete' || e.key === 'Backspace') &&
      selected &&
      !isTypingTarget(e.target)
    ) {
      e.preventDefault()
      apply(removeRow)
    }
  }

  /* ---------------------------------------------------------------- */
  /* Rendering                                                          */
  /* ---------------------------------------------------------------- */

  const renderRow = (row: SignatureRow, path: RowPath) => {
    const isSelected = samePath(path, selected)
    const isEditing = isSelected && row.kind === 'text'

    return (
      <div
        key={path.join('-')}
        // Dragging is disabled on the line being typed into, so text selection
        // inside it still works.
        draggable={!isEditing}
        onDragStart={(e) => {
          e.stopPropagation()
          dragFrom.current = path
          e.dataTransfer.effectAllowed = 'move'
          // Firefox needs data for a drag to start at all.
          e.dataTransfer.setData('text/plain', rowLabel(row))
        }}
        onDragOver={(e) => {
          const from = dragFrom.current
          // Reordering happens within one list; a row cannot jump out of its
          // column, which would need a drop target per gap.
          if (!from || from.length !== path.length) return
          if (from.slice(0, -1).join() !== path.slice(0, -1).join()) return
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
        }}
        onDrop={(e) => {
          const from = dragFrom.current
          dragFrom.current = null
          if (!from) return
          e.preventDefault()
          e.stopPropagation()
          const base = flush()
          const result = reorderRow(base.rows, from, path[path.length - 1])
          commit({ rows: result.rows }, base)
          setSelected(result.path)
          setEditEpoch((n) => n + 1)
        }}
        // Stopped so clicking a line inside a columns row selects THAT line
        // rather than the row that contains it.
        onPointerDown={(e) => {
          e.stopPropagation()
          select(path)
        }}
        className={`group relative rounded px-1 ${
          isSelected
            ? 'bg-blue-50/60 ring-1 ring-blue-400'
            : 'hover:bg-gray-50 hover:ring-1 hover:ring-gray-200'
        }`}
      >
        <span
          className="absolute -left-4 top-1 cursor-grab text-gray-300 opacity-0 group-hover:opacity-100"
          aria-hidden="true"
        >
          <MdDragIndicator size={13} />
        </span>

        {isEditing ? (
          <div
            key={editKey ?? 'edit'}
            ref={editableRef}
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-label={`Edit line ${path[path.length - 1] + 1}`}
            data-editing-editable="true"
            className="cursor-text outline-none"
            style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}
            onInput={() => picker.handleInput()}
            onBlur={(e) => {
              if (
                e.relatedTarget instanceof HTMLElement &&
                e.relatedTarget.closest('[data-variable-picker]')
              )
                return
              // Only when it is actually open: close() puts focus BACK in the
              // editable, which would bounce focus off the inspector fields
              // the moment one was clicked.
              if (picker.state.open) picker.close()
              const base = flush()
              if (base !== draft) setDraft(base)
            }}
          />
        ) : row.kind === 'row' ? null : (
          // Everything that is not being typed into renders through the SAME
          // preview component the picker cards use — there is no separate
          // "builder rendering" of a row.
          <SignatureRowPreview
            row={row}
            defaults={initial.defaults}
            fontSize={13}
          />
        )}

        {/* A columns row draws its own columns instead, so each line inside
            stays individually selectable and gets an "add" affordance. */}
        {row.kind === 'row' && (
          <div
            className="pt-1"
            style={{ display: 'flex', gap: row.gap ?? 16 }}
          >
            {row.columns.map((column, columnIndex) => (
              // eslint-disable-next-line react/no-array-index-key
              <div key={columnIndex} className="flex-1">
                <div className="space-y-0.5">
                  {column.map((child, childIndex) =>
                    renderRow(child, [path[0], columnIndex, childIndex])
                  )}
                </div>
                <button
                  type="button"
                  className="mt-1 w-full rounded border border-dashed border-gray-200 py-0.5 text-[10px] text-gray-400 hover:border-blue-300 hover:text-blue-600"
                  onClick={(e) => {
                    e.stopPropagation()
                    addIntoColumn(path[0], columnIndex)
                  }}
                >
                  + line
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-gray-900/60 p-4"
      // Deliberately NOT closable by clicking the backdrop. This modal holds
      // unsaved work, and a stray click just outside the panel would throw
      // away a layout that took real effort — Cancel, ✕ and Escape are the
      // ways out, and they ask first.
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Signature template builder"
        data-signature-builder
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="flex h-full max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg bg-white shadow-xl outline-none"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-200 px-4 py-2.5">
          <h2 className="text-sm font-medium text-gray-800">
            {initial.id ? 'Edit signature template' : 'Create signature template'}
          </h2>
          <div className="flex items-center gap-1">
            <button
              type="button"
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              className={iconButton}
              disabled={historyDepth.past === 0}
              onClick={undo}
            >
              <MdUndo size={15} />
            </button>
            <button
              type="button"
              title="Redo (Ctrl+Shift+Z)"
              aria-label="Redo"
              className={iconButton}
              disabled={historyDepth.future === 0}
              onClick={redo}
            >
              <MdRedo size={15} />
            </button>
            <button
              type="button"
              title="Close (Esc)"
              aria-label="Close"
              className={iconButton}
              onClick={requestCancel}
            >
              <MdClose size={16} />
            </button>
          </div>
        </div>

        {/* Name + description */}
        <div className="flex flex-wrap gap-3 border-b border-gray-200 px-4 py-2">
          <label className="flex min-w-[200px] flex-1 items-center gap-2">
            <span className="flex-none text-[11px] text-gray-500">Name</span>
            <input
              className="h-7 w-full rounded border border-gray-200 px-2 text-xs text-gray-700 focus:border-blue-400 focus:outline-none"
              value={draft.name}
              placeholder="Director Signature"
              onChange={(e) => setMeta({ name: e.target.value })}
            />
          </label>
          <label className="flex min-w-[200px] flex-1 items-center gap-2">
            <span className="flex-none text-[11px] text-gray-500">
              Description
            </span>
            <input
              className="h-7 w-full rounded border border-gray-200 px-2 text-xs text-gray-700 focus:border-blue-400 focus:outline-none"
              value={draft.description}
              placeholder="Signature layout for directors"
              onChange={(e) => setMeta({ description: e.target.value })}
            />
          </label>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-gray-200 bg-gray-50 px-4 py-2">
          <button type="button" className={toolButton} onClick={() => addRow(newTextRow())}>
            <MdTextFields size={13} /> Text
          </button>
          <button type="button" className={toolButton} onClick={openVariablePicker}>
            <MdAdd size={13} /> Variable
            <kbd className="ml-1 rounded bg-gray-100 px-1 font-sans text-[9px] text-gray-500">
              Ctrl /
            </kbd>
          </button>
          <button type="button" className={toolButton} onClick={() => addRow(newDividerRow())}>
            <MdHorizontalRule size={13} /> Line
          </button>
          <button type="button" className={toolButton} onClick={() => addRow(newSpacerRow())}>
            <MdSpaceBar size={13} /> Space
          </button>
          <button type="button" className={toolButton} onClick={() => addRow(newColumnsRow())}>
            <MdViewColumn size={13} /> Row
          </button>

          <span className="mx-1 h-4 w-px bg-gray-200" />

          <button
            type="button"
            className={iconButton}
            title="Move up"
            aria-label="Move up"
            disabled={!selected}
            onClick={() => apply((rows, path) => moveRow(rows, path, -1))}
          >
            <MdKeyboardArrowUp size={15} />
          </button>
          <button
            type="button"
            className={iconButton}
            title="Move down"
            aria-label="Move down"
            disabled={!selected}
            onClick={() => apply((rows, path) => moveRow(rows, path, 1))}
          >
            <MdKeyboardArrowDown size={15} />
          </button>
          <button
            type="button"
            className={iconButton}
            title="Duplicate (Ctrl+D)"
            aria-label="Duplicate line"
            disabled={!selected}
            onClick={() => apply(duplicateRow)}
          >
            <MdContentCopy size={13} />
          </button>
          <button
            type="button"
            className={iconButton}
            title="Delete (Del)"
            aria-label="Delete line"
            disabled={!selected}
            onClick={() => apply(removeRow)}
          >
            <MdDelete size={14} />
          </button>
        </div>

        {/* Canvas + inspector */}
        <div className="flex min-h-0 flex-1">
          <div
            className="min-w-0 flex-1 overflow-auto bg-gray-100 p-6"
            onPointerDown={(e) => {
              // Through `select`, so clicking the empty space around the page
              // commits the line being edited instead of discarding it.
              if (e.target === e.currentTarget) select(null)
            }}
          >
            <div
              data-builder-canvas
              className="mx-auto w-[380px] space-y-0.5 rounded border border-gray-200 bg-white p-6 text-gray-700 shadow-sm"
              style={{
                fontSize: 13,
                lineHeight: 1.35,
                textAlign: initial.defaults?.align ?? 'left'
              }}
            >
              {draft.rows.length === 0 ? (
                <p className="py-6 text-center text-[11px] text-gray-400">
                  Empty template — add a line from the toolbar above.
                </p>
              ) : (
                draft.rows.map((row, index) => renderRow(row, [index]))
              )}
            </div>
            <p className="mx-auto mt-2 w-[380px] text-[10px] leading-snug text-gray-400">
              This is one signature block. The signature element repeats it
              across its columns, or once per signatory when it loops.
            </p>
          </div>

          <aside className="w-56 flex-none overflow-auto border-l border-gray-200 bg-white">
            {selectedRow ? (
              <Section title={`Selected: ${rowLabel(selectedRow)}`}>
                <SignatureRowInspector
                  row={selectedRow}
                  onPatch={patchSelected}
                />
              </Section>
            ) : (
              <Section title="Nothing selected">
                <p className="text-[10px] leading-snug text-gray-400">
                  Click a line to style it. Ctrl+/ inserts a variable at the
                  caret; Del removes the selected line.
                </p>
              </Section>
            )}
          </aside>
        </div>

        {/* Footer */}
        <div className="flex items-start gap-3 border-t border-gray-200 px-4 py-2">
          <div className="min-w-0 flex-1 space-y-0.5">
            {validation.errors.map((message) => (
              <p key={message} className="text-[10px] text-red-600">
                {message}
              </p>
            ))}
            {validation.warnings.map((message) => (
              <p key={message} className="text-[10px] text-amber-600">
                {message}
              </p>
            ))}
          </div>
          <button
            type="button"
            className="flex-none rounded border border-gray-200 px-3 py-1 text-xs text-gray-600 hover:bg-gray-50"
            onClick={requestCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className="flex-none rounded bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-700 disabled:bg-gray-300"
            disabled={validation.errors.length > 0}
            onClick={save}
          >
            Save template
          </button>
        </div>
      </div>

      <InlineVariablePicker picker={picker} />
    </div>
  )
}

export default SignatureTemplateBuilder
