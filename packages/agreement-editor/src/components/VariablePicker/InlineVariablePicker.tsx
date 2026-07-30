/**
 * Inline variable picker — typing "{{" (or pressing Ctrl+/) inside a text
 * element opens a searchable modal in the centre of the screen; choosing an
 * entry inserts the {{path}} token (the user never types raw paths). The
 * generated-ID substitution happens later, at export time.
 *
 * Split into a hook (caret capture + trigger detection + insertion) and a
 * dumb modal component so TextElementView stays readable.
 *
 * Because the modal owns the search box, it takes focus away from the
 * contentEditable. We therefore snapshot the caret range at trigger time
 * (`anchorRef`) and restore it when inserting, instead of relying on the live
 * selection the way a caret-anchored dropdown could.
 */
import React, {
  RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'

import clsx from 'clsx'
import { MdSearch } from 'react-icons/md'

import {
  customVariableDef,
  getCustomVariables
} from '../../models/customVariables'
import {
  getVariableCatalog,
  VariableDefinition,
  VariableGroup
} from '../../models/variables'
import { tokenChipHtml } from '../../utils/richText'

interface PickerState {
  open: boolean
  /** The modal's own search query (decoupled from the editable's text). */
  query: string
  /** Index into the flattened result list, for keyboard navigation. */
  activeIndex: number
}

/** A search-filtered group ready to render. */
interface ResultGroup {
  name: string
  variables: VariableDefinition[]
}

/** Where in the contentEditable the trigger "{{…" lives, captured on open. */
interface Anchor {
  node: Text
  start: number
  end: number
}

const CLOSED: PickerState = { open: false, query: '', activeIndex: 0 }

/**
 * Groups the catalog filtered by query. Any `extraGroups` (e.g. a loop
 * paragraph's sequence variables) are listed first, before the catalog.
 */
export const groupResults = (
  query: string,
  extraGroups: VariableGroup[] = []
): ResultGroup[] => {
  const q = query.trim().toLowerCase()
  const match = (v: VariableDefinition): boolean =>
    !q || v.label.toLowerCase().includes(q) || v.path.toLowerCase().includes(q)

  const groups: ResultGroup[] = []
  const pushGroup = (name: string, all: VariableDefinition[]) => {
    const variables = all.filter(match)
    if (variables.length) groups.push({ name, variables })
  }

  extraGroups.forEach((g) => pushGroup(g.name, g.variables))
  getVariableCatalog().forEach((g) => pushGroup(g.name, g.variables))
  // Author-defined global variables (loop-scoped ones arrive via extraGroups).
  pushGroup(
    'Custom',
    getCustomVariables()
      .filter((v) => v.scope === 'global' && v.name)
      .map(customVariableDef)
  )
  return groups
}

/** Text before the caret inside the current text node, or null. */
const textBeforeCaret = (): {
  node: Text
  offset: number
  text: string
} | null => {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0 || !selection.isCollapsed)
    return null
  const { anchorNode, anchorOffset } = selection
  if (!anchorNode || anchorNode.nodeType !== Node.TEXT_NODE) return null
  return {
    node: anchorNode as Text,
    offset: anchorOffset,
    text: (anchorNode.nodeValue || '').slice(0, anchorOffset)
  }
}

export const useInlineVariablePicker = (
  // `| null` because React 19's useRef<T>(null) yields RefObject<T | null>.
  editableRef: RefObject<HTMLElement | null>,
  /** Element-local groups (e.g. a loop paragraph's sequences), listed first. */
  extraGroups: VariableGroup[] = []
) => {
  const [state, setState] = useState<PickerState>(CLOSED)
  const anchorRef = useRef<Anchor | null>(null)

  const groups = useMemo(
    () => (state.open ? groupResults(state.query, extraGroups) : []),
    [state.open, state.query, extraGroups]
  )
  // Flattened, in render order, so activeIndex maps straight to an entry.
  const flat = useMemo(
    () =>
      groups.reduce<VariableDefinition[]>((a, g) => a.concat(g.variables), []),
    [groups]
  )
  const flatRef = useRef(flat)
  flatRef.current = flat

  // Cancel path: drop the leftover "{{query" trigger (e.g. the "{{" that
  // Ctrl+/ typed) so dismissing the picker never leaves stray braces behind.
  const close = useCallback(() => {
    const anchor = anchorRef.current
    const editable = editableRef.current
    if (anchor && editable) {
      try {
        const del = document.createRange()
        del.setStart(anchor.node, anchor.start)
        del.setEnd(anchor.node, anchor.end)
        del.deleteContents()
        const caret = document.createRange()
        caret.setStart(anchor.node, anchor.start)
        caret.collapse(true)
        const selection = window.getSelection()
        if (selection) {
          selection.removeAllRanges()
          selection.addRange(caret)
        }
      } catch {
        /* node detached / offsets stale — nothing to clean up */
      }
    }
    anchorRef.current = null
    setState(CLOSED)
    editableRef.current?.focus()
  }, [editableRef])

  /** Called from the contentEditable's onInput: detect an open "{{query". */
  const handleInput = useCallback(() => {
    const before = textBeforeCaret()
    const match = before && /\{\{([\w.]*)$/.exec(before.text)
    if (!before || !match) {
      // Only auto-close on typing when there is no captured anchor; once the
      // modal owns the search box, the editable text no longer drives it.
      if (!anchorRef.current) setState((s) => (s.open ? CLOSED : s))
      return
    }
    anchorRef.current = {
      node: before.node,
      start: before.offset - match[0].length,
      end: before.offset
    }
    setState({ open: true, query: match[1], activeIndex: 0 })
  }, [])

  const setQuery = useCallback((query: string) => {
    setState((s) => ({ ...s, query, activeIndex: 0 }))
  }, [])

  const move = useCallback((delta: number) => {
    setState((s) => {
      const count = flatRef.current.length
      if (count === 0) return s
      const next = (s.activeIndex + delta + count) % count
      return { ...s, activeIndex: next }
    })
  }, [])

  /** Replaces the captured "{{query" with the chosen "{{path}}" token. */
  const select = useCallback(
    (path: string) => {
      const anchor = anchorRef.current
      const editable = editableRef.current
      if (anchor && editable) {
        editable.focus()
        const range = document.createRange()
        range.setStart(anchor.node, anchor.start)
        range.setEnd(anchor.node, anchor.end)
        const selection = window.getSelection()
        if (selection) {
          selection.removeAllRanges()
          selection.addRange(range)
          // Insert the variable as an atomic chip (contenteditable=false), not
          // raw text — it then reads / deletes as a single unit while editing.
          document.execCommand('insertHTML', false, tokenChipHtml(path))
        }
      }
      anchorRef.current = null
      setState(CLOSED)
    },
    [editableRef]
  )

  /** Inserts whichever entry is currently highlighted. */
  const selectActive = useCallback(() => {
    const chosen = flatRef.current[state.activeIndex]
    if (chosen) select(chosen.path)
  }, [state.activeIndex, select])

  // Any outside click while open dismisses the picker.
  useEffect(() => {
    if (!state.open) return undefined
    const onPointerDown = (ev: PointerEvent) => {
      if (
        ev.target instanceof HTMLElement &&
        ev.target.closest('[data-variable-picker]')
      )
        return
      close()
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => window.removeEventListener('pointerdown', onPointerDown, true)
  }, [state.open, close])

  return {
    state,
    groups,
    flat,
    handleInput,
    setQuery,
    move,
    select,
    selectActive,
    close
  }
}

type PickerApi = ReturnType<typeof useInlineVariablePicker>

export function InlineVariablePicker({ picker }: { picker: PickerApi }) {
  const { state, groups, flat, setQuery, move, selectActive, close } = picker
  const inputRef = useRef<HTMLInputElement>(null)
  const activeRef = useRef<HTMLButtonElement>(null)

  // Focus the search box whenever the modal opens.
  useEffect(() => {
    if (state.open) inputRef.current?.focus()
  }, [state.open])

  // Keep the highlighted row scrolled into view during keyboard navigation.
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' })
  }, [state.activeIndex])

  if (!state.open) return null

  const onKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation()
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      move(1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      move(-1)
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault()
      selectActive()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      close()
    }
  }

  // Running index across groups so it lines up with state.activeIndex.
  let runningIndex = -1

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      // The backdrop is deliberately OUTSIDE [data-variable-picker] so the
      // outside-pointerdown handler treats a backdrop click as "dismiss".
    >
      <div
        data-variable-picker
        role="dialog"
        aria-label="Insert variable"
        className="flex max-h-[70vh] w-[480px] max-w-full flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-2xl"
      >
        {/* Search box */}
        <div className="flex items-center gap-2 border-b border-gray-100 px-3 py-2.5">
          <MdSearch className="shrink-0 text-gray-400" size={18} />
          <input
            ref={inputRef}
            type="text"
            value={state.query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Search variables…"
            aria-label="Search variables"
            className="w-full bg-transparent text-sm text-gray-800 outline-none placeholder:text-gray-400"
          />
          <span className="shrink-0 rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-500">
            {flat.length}
          </span>
        </div>

        {/* Results */}
        <div className="min-h-0 flex-1 overflow-y-auto py-1">
          {groups.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-gray-400">
              {state.query.trim()
                ? `No variables match “${state.query}”`
                : 'No variables included'}
            </div>
          ) : (
            groups.map((group) => (
              <div key={group.name} className="mb-1">
                <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-gray-400">
                  {group.name}
                </div>
                {group.variables.map((v) => {
                  runningIndex += 1
                  const isActive = runningIndex === state.activeIndex
                  return (
                    <button
                      key={v.path}
                      ref={isActive ? activeRef : undefined}
                      type="button"
                      // Keep focus in the search box while clicking a row.
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => picker.select(v.path)}
                      className={clsx(
                        'flex w-full items-baseline justify-between gap-3 px-3 py-1.5 text-left',
                        isActive ? 'bg-blue-50' : 'hover:bg-gray-50'
                      )}
                    >
                      <span className="text-sm text-gray-800">{v.label}</span>
                      <span className="truncate font-mono text-[10px] text-indigo-500">
                        {v.path}
                      </span>
                    </button>
                  )
                })}
              </div>
            ))
          )}
        </div>

        {/* Footer hint */}
        <div className="flex items-center gap-3 border-t border-gray-100 px-3 py-1.5 text-[10px] text-gray-400">
          <span>
            <kbd className="font-sans">↑</kbd>
            <kbd className="font-sans">↓</kbd> navigate
          </span>
          <span>
            <kbd className="font-sans">↵</kbd> insert
          </span>
          <span>
            <kbd className="font-sans">esc</kbd> close
          </span>
        </div>
      </div>
    </div>
  )
}
