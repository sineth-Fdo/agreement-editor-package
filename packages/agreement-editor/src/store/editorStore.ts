/**
 * Central editor store (zustand) — chosen over Context because the canvas
 * re-renders on every drag mousemove and zustand's selector-based
 * subscriptions keep those updates cheap and prop-drilling-free.
 *
 * UNDO/REDO MODEL: history entries are full template snapshots.
 *  - Discrete edits (style change, delete, add, …) go through mutateTemplate /
 *    updateElement with record=true and push one history entry each.
 *  - Continuous gestures (drag, resize, column drag) call beginInteraction()
 *    once, stream cheap non-recorded updates while the pointer moves, then
 *    endInteraction() commits a single history entry for the whole gesture.
 * Snapshots are viable because templates are small JSON; if template size
 * ever grows, swap snapshots for JSON patches without touching callers.
 */
import { v4 as uuid } from 'uuid'
import { create } from 'zustand'

import { HISTORY_LIMIT, MAX_ZOOM, MIN_ZOOM } from '../models/constants'
import { EditorSelection, Region, SnapGuides } from '../types/editor.types'
import {
  AgreementElement,
  AgreementTemplate,
  CustomVariable,
  ElementStyle
} from '../types/template.types'
import { deepClone } from '../utils/deepClone'
import { reflowTemplate } from '../utils/pagination'
import {
  createEmptyPage,
  createEmptyTemplate,
  findElement,
  getRegionList,
  replaceElement
} from '../utils/templateUtils'

interface MutateOptions {
  /** Push the previous state onto the undo stack (default true). */
  record?: boolean
  /** Run the auto page-break pass after mutating (default false). */
  reflow?: boolean
}

interface EditorState {
  template: AgreementTemplate
  selection: EditorSelection | null
  /** Element currently in inline text-edit mode; dragging is suspended for it. */
  editingElementId: string | null
  /** Page targeted by toolbar "insert" actions — follows the last selection/drop. */
  activePageId: string
  zoom: number
  previewOpen: boolean
  /** Slash command palette (/ or Ctrl+/). */
  commandPaletteOpen: boolean
  /** Internal element clipboard for copy/paste (Ctrl+C / Ctrl+V). */
  clipboard: AgreementElement | null
  /** Smart-guide lines rendered while an element is being dragged. */
  snapGuides: SnapGuides | null
  past: AgreementTemplate[]
  future: AgreementTemplate[]
  interactionSnapshot: AgreementTemplate | null

  loadTemplate: (template: AgreementTemplate) => void
  newTemplate: () => void
  setTemplateName: (name: string) => void
  setZoom: (zoom: number) => void
  setPreviewOpen: (open: boolean) => void
  setCommandPaletteOpen: (open: boolean) => void
  copyElement: (id: string) => void
  pasteClipboard: () => void
  setSnapGuides: (guides: SnapGuides | null) => void
  select: (selection: EditorSelection | null) => void
  setEditing: (id: string | null) => void
  setActivePage: (pageId: string) => void

  mutateTemplate: (
    mutator: (draft: AgreementTemplate) => void,
    options?: MutateOptions
  ) => void
  updateElement: (
    id: string,
    replacer: (el: AgreementElement) => AgreementElement,
    options?: MutateOptions
  ) => void
  updateSelectedStyle: (patch: Partial<ElementStyle>) => void
  addVariable: (variable: CustomVariable) => void
  updateVariable: (id: string, patch: Partial<CustomVariable>) => void
  removeVariable: (id: string) => void
  addElement: (
    region: Region,
    pageId: string | null,
    element: AgreementElement
  ) => void
  deleteElement: (id: string) => void
  duplicateElement: (id: string) => void
  moveElementBy: (id: string, dx: number, dy: number) => void

  beginInteraction: () => void
  endInteraction: (options?: { reflow?: boolean }) => void

  addPageAfter: (pageId: string | null) => void
  deletePage: (pageId: string) => void

  undo: () => void
  redo: () => void
}

/** Drop a stale selection after undo/redo/deletes so the UI never points at a ghost element. */
const sanitizeSelection = (
  template: AgreementTemplate,
  selection: EditorSelection | null
): EditorSelection | null =>
  selection && findElement(template, selection.elementId) ? selection : null

const sanitizeActivePage = (
  template: AgreementTemplate,
  activePageId: string
): string =>
  template.pages.some((p) => p.id === activePageId)
    ? activePageId
    : template.pages[0].id

const initialTemplate = createEmptyTemplate()

export const useEditorStore = create<EditorState>()((set, get) => ({
  template: initialTemplate,
  selection: null,
  editingElementId: null,
  activePageId: initialTemplate.pages[0].id,
  zoom: 1,
  previewOpen: false,
  commandPaletteOpen: false,
  clipboard: null,
  snapGuides: null,
  past: [],
  future: [],
  interactionSnapshot: null,

  loadTemplate: (template) =>
    set({
      template,
      selection: null,
      editingElementId: null,
      activePageId: template.pages[0].id,
      past: [],
      future: [],
      interactionSnapshot: null
    }),

  newTemplate: () => get().loadTemplate(createEmptyTemplate()),

  setTemplateName: (name) =>
    get().mutateTemplate((draft) => {
      draft.name = name
    }),

  setZoom: (zoom) =>
    set({ zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom)) }),

  setPreviewOpen: (previewOpen) => set({ previewOpen }),

  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),

  copyElement: (id) => {
    const loc = findElement(get().template, id)
    if (loc) set({ clipboard: deepClone(loc.element) })
  },

  pasteClipboard: () => {
    const state = get()
    if (!state.clipboard) return
    const copy = deepClone(state.clipboard)
    copy.id = uuid()
    copy.position = {
      x: copy.position.x + 16,
      y: copy.position.y + 16
    }
    state.addElement('page', state.activePageId, copy)
  },

  setSnapGuides: (snapGuides) => set({ snapGuides }),

  // NOTE: selection changes must NOT clear editingElementId. Exiting edit
  // mode is owned exclusively by the editable's blur commit — clearing it
  // here would unmount the contentEditable before its blur fires and the
  // pending text would be lost (or, worse, committed half-rendered).
  select: (selection) =>
    set((state) => ({
      selection,
      activePageId:
        selection && selection.region === 'page' && selection.pageId
          ? selection.pageId
          : state.activePageId
    })),

  setEditing: (editingElementId) => set({ editingElementId }),

  setActivePage: (activePageId) => set({ activePageId }),

  mutateTemplate: (mutator, options = {}) => {
    const { record = true, reflow = false } = options
    const state = get()
    const draft = deepClone(state.template)
    mutator(draft)
    if (reflow) reflowTemplate(draft)
    draft.updatedAt = new Date().toISOString()
    set({
      template: draft,
      selection: sanitizeSelection(draft, state.selection),
      activePageId: sanitizeActivePage(draft, state.activePageId),
      past: record
        ? [...state.past, state.template].slice(-HISTORY_LIMIT)
        : state.past,
      future: record ? [] : state.future
    })
  },

  updateElement: (id, replacer, options = {}) => {
    const { record = true, reflow = false } = options
    const state = get()
    let next = replaceElement(state.template, id, replacer)
    if (!next) return
    if (reflow) {
      next = deepClone(next)
      reflowTemplate(next)
    }
    set({
      template: next,
      past: record
        ? [...state.past, state.template].slice(-HISTORY_LIMIT)
        : state.past,
      future: record ? [] : state.future
    })
  },

  updateSelectedStyle: (patch) => {
    const { selection, updateElement } = get()
    if (!selection) return
    updateElement(selection.elementId, (el) => ({
      ...el,
      style: { ...el.style, ...patch }
    }))
  },

  addVariable: (variable) =>
    get().mutateTemplate((draft) => {
      if (!draft.variables) draft.variables = []
      draft.variables.push(variable)
    }),

  updateVariable: (id, patch) =>
    get().mutateTemplate((draft) => {
      const list = draft.variables || []
      const index = list.findIndex((v) => v.id === id)
      if (index !== -1) list[index] = { ...list[index], ...patch }
    }),

  removeVariable: (id) =>
    get().mutateTemplate((draft) => {
      if (draft.variables)
        draft.variables = draft.variables.filter((v) => v.id !== id)
    }),

  addElement: (region, pageId, element) => {
    get().mutateTemplate(
      (draft) => {
        const list = getRegionList(draft, region, pageId)
        if (list) list.push(element)
      },
      { reflow: region === 'page' }
    )
    // Select only if reflow kept the element (it may have moved to another page).
    const loc = findElement(get().template, element.id)
    if (loc)
      set({
        selection: {
          elementId: element.id,
          region: loc.region,
          pageId: loc.pageId
        }
      })
  },

  deleteElement: (id) =>
    get().mutateTemplate((draft) => {
      const strip = (list: AgreementElement[]) =>
        list.filter((el) => el.id !== id)
      draft.header.elements = strip(draft.header.elements)
      draft.footer.elements = strip(draft.footer.elements)
      draft.pages.forEach((page) => {
        page.elements = strip(page.elements)
      })
    }),

  duplicateElement: (id) => {
    const loc = findElement(get().template, id)
    if (!loc) return
    const copy = deepClone(loc.element)
    copy.id = uuid()
    copy.position = {
      x: loc.element.position.x + 16,
      y: loc.element.position.y + 16
    }
    get().addElement(loc.region, loc.pageId, copy)
  },

  moveElementBy: (id, dx, dy) =>
    get().updateElement(
      id,
      (el) => ({
        ...el,
        position: {
          x: Math.max(0, el.position.x + dx),
          y: Math.max(0, el.position.y + dy)
        }
      }),
      { reflow: true }
    ),

  beginInteraction: () =>
    set({ interactionSnapshot: deepClone(get().template) }),

  endInteraction: (options = {}) => {
    const state = get()
    const snapshot = state.interactionSnapshot
    if (!snapshot) return
    const changed = JSON.stringify(snapshot) !== JSON.stringify(state.template)
    set({
      interactionSnapshot: null,
      past: changed
        ? [...state.past, snapshot].slice(-HISTORY_LIMIT)
        : state.past,
      future: changed ? [] : state.future
    })
    // Reflow inside the same history entry: undo returns straight to the snapshot.
    if (changed && options.reflow) {
      get().mutateTemplate(() => undefined, { record: false, reflow: true })
    }
  },

  addPageAfter: (pageId) =>
    get().mutateTemplate((draft) => {
      const idx = pageId
        ? draft.pages.findIndex((p) => p.id === pageId)
        : draft.pages.length - 1
      draft.pages.splice(idx + 1, 0, createEmptyPage())
    }),

  deletePage: (pageId) => {
    if (get().template.pages.length <= 1) return
    get().mutateTemplate((draft) => {
      draft.pages = draft.pages.filter((p) => p.id !== pageId)
    })
  },

  undo: () => {
    const state = get()
    if (state.past.length === 0) return
    const previous = state.past[state.past.length - 1]
    set({
      template: previous,
      past: state.past.slice(0, -1),
      future: [state.template, ...state.future],
      selection: sanitizeSelection(previous, state.selection),
      activePageId: sanitizeActivePage(previous, state.activePageId),
      editingElementId: null
    })
  },

  redo: () => {
    const state = get()
    if (state.future.length === 0) return
    const [next, ...rest] = state.future
    set({
      template: next,
      past: [...state.past, state.template].slice(-HISTORY_LIMIT),
      future: rest,
      selection: sanitizeSelection(next, state.selection),
      activePageId: sanitizeActivePage(next, state.activePageId),
      editingElementId: null
    })
  }
}))

/** Convenience selector: the currently selected element (or null). */
export const useSelectedElement = (): AgreementElement | null =>
  useEditorStore((state) =>
    state.selection
      ? (findElement(state.template, state.selection.elementId)?.element ??
        null)
      : null
  )

/** Stable empty array so the selector below never returns a fresh reference. */
const EMPTY_VARIABLES: CustomVariable[] = []

/** Convenience selector: the template's author-defined variables. */
export const useCustomVariables = (): CustomVariable[] =>
  useEditorStore((state) => state.template.variables ?? EMPTY_VARIABLES)
