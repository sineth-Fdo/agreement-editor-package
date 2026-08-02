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
import { DEFAULT_EMPTY_RULE } from '../models/emptyValues'
import { EditorSelection, Region, SnapGuides } from '../types/editor.types'
import {
  AgreementElement,
  AgreementTemplate,
  CustomVariable,
  ElementStyle,
  EmptyValueRule,
  SignatureTemplateDefinition,
  TextRun
} from '../types/template.types'
import { deepClone } from '../utils/deepClone'
import { reflowTemplate } from '../utils/pagination'
import {
  isTextElement,
  joinRuns,
  runsTextLength,
  splitRunsAt,
  trimFlowStart
} from '../utils/textFlow'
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
  /**
   * Where to put the caret when an element next enters edit mode, instead of
   * the usual "at the end".
   *
   * Set when typing overflows a page: the text under the caret has just moved
   * to the continuation, so the caret has to follow it there or the user would
   * be left typing at the bottom of the previous page.
   */
  pendingCaret: { elementId: string; offset: number } | null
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
  /** Document-wide "what shows where there is no value". */
  setEmptyValueDefault: (rule: EmptyValueRule) => void
  /** Per-variable override; passing undefined drops it back to the default. */
  setEmptyValueOverride: (path: string, rule: EmptyValueRule | undefined) => void
  saveSignatureTemplate: (definition: SignatureTemplateDefinition) => void
  removeSignatureTemplate: (id: string, replacementId?: string) => void
  addElement: (
    region: Region,
    pageId: string | null,
    element: AgreementElement
  ) => void
  deleteElement: (id: string) => void
  duplicateElement: (id: string) => void
  moveElementBy: (id: string, dx: number, dy: number) => void

  /**
   * Move the tail of an overflowing paragraph onto the next page, or pull a
   * continuation back into its head. Driven by measurement (`useTextFlow`),
   * never called directly by a user gesture — hence `record: false`: page
   * fragmentation is a consequence of an edit, not an edit of its own, and it
   * must not add history entries the user has to undo one by one.
   */
  splitTextFlow: (id: string, offset: number, fittedHeight: number) => void
  /**
   * Split while the user is typing in the element.
   *
   * `runs` come from the live contentEditable, which React deliberately does
   * not re-render mid-keystroke, so the template has not seen them yet — the
   * caller passes them in rather than the store reading stale content.
   * `caretAtEnd` says the user is typing at the end of the text, which is the
   * case where the characters under the caret are the ones being moved — so
   * editing follows them to the continuation. A caret in the middle stays put:
   * the text around it did not move.
   */
  splitTextFlowWhileEditing: (
    id: string,
    runs: TextRun[],
    offset: number,
    fittedHeight: number,
    caretAtEnd: boolean
  ) => void
  rejoinTextFlow: (id: string) => void
  /**
   * Size a flowed element to the height its text actually renders at, moving
   * whatever sits below it on the same page by the difference. A continuation
   * is created before its height can be measured, so this is what settles the
   * guess — and what keeps the next page from overlapping or gapping.
   */
  fitTextHeight: (id: string, height: number) => void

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
  pendingCaret: null,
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

  setEmptyValueDefault: (rule) =>
    get().mutateTemplate((draft) => {
      draft.emptyValues = { ...draft.emptyValues, default: rule }
    }),

  setEmptyValueOverride: (path, rule) =>
    get().mutateTemplate((draft) => {
      if (!path) return
      // Setting the first override also settles the document default, so the
      // policy is never half-defined in the stored template.
      const policy = draft.emptyValues ?? { default: DEFAULT_EMPTY_RULE }
      const byPath = { ...policy.byPath }
      if (rule) byPath[path] = rule
      else delete byPath[path]
      draft.emptyValues = {
        default: policy.default,
        byPath: Object.keys(byPath).length > 0 ? byPath : undefined
      }
    }),

  /**
   * Adds or replaces an author-built signature layout, as ONE undo step.
   *
   * The id is stable across edits, so every block already using the template
   * follows the change — that is what makes it reusable. `version` is bumped
   * so a later migration can tell layouts apart. Editing is safe here because
   * these templates live in THIS document: no other agreement can see them.
   */
  saveSignatureTemplate: (definition) =>
    get().mutateTemplate((draft) => {
      if (!draft.signatureTemplates) draft.signatureTemplates = []
      const list = draft.signatureTemplates
      const index = list.findIndex((t) => t.id === definition.id)
      if (index === -1) {
        list.push({ ...definition, version: definition.version ?? 1 })
      } else {
        list[index] = {
          ...definition,
          version: (list[index].version ?? 1) + 1
        }
      }
    }),

  /**
   * Deletes one, clearing every block that used it in the same mutation.
   *
   * Removing the definition alone would leave dangling `templateId`s pointing
   * at a layout the document no longer contains. The default replacement is
   * NO template, which renders as "choose one" — substituting some other
   * layout would silently put different wording into a signed agreement.
   */
  removeSignatureTemplate: (id, replacementId = '') =>
    get().mutateTemplate((draft) => {
      if (draft.signatureTemplates)
        draft.signatureTemplates = draft.signatureTemplates.filter(
          (t) => t.id !== id
        )
      // Every GROUP of every signature area, since each carries its own
      // layout — one deleted template can leave several groups dangling.
      const reassign = (elements: AgreementElement[]) =>
        elements.forEach((el) => {
          if (el.type !== 'signature' || !Array.isArray(el.content.groups))
            return
          el.content.groups.forEach((group) => {
            if (group.templateId === id) group.templateId = replacementId
          })
        })
      reassign(draft.header.elements)
      reassign(draft.footer.elements)
      draft.pages.forEach((page) => reassign(page.elements))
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

  splitTextFlow: (id, offset, fittedHeight) => {
    get().mutateTemplate(
      (draft) => {
        const pageIndex = draft.pages.findIndex((p) =>
          p.elements.some((el) => el.id === id)
        )
        if (pageIndex === -1) return
        const head = draft.pages[pageIndex].elements.find((el) => el.id === id)
        if (!head || !isTextElement(head)) return

        const [keep, moved] = splitRunsAt(head.content.runs, offset)
        const tail = trimFlowStart(moved)
        if (runsTextLength(tail) === 0) return

        head.content.runs = keep
        head.size.height = Math.max(1, fittedHeight)

        // Reuse the existing continuation if there is one, so a re-split after
        // an edit does not orphan elements or churn ids the host may have
        // stored against.
        const existingId = head.continuesTo
        const existing = existingId
          ? draft.pages
              .flatMap((p) => p.elements)
              .find((el) => el.id === existingId)
          : undefined

        if (existing && isTextElement(existing)) {
          existing.content.runs = joinRuns(tail, existing.content.runs)
          return
        }

        const continuation = deepClone(head)
        continuation.id = uuid()
        continuation.content.runs = tail
        // y = 0 IS the printable top: page element coordinates are relative to
        // the body box, which already starts below the margins and the header
        // band (see PageView). It is not the physical top of the sheet.
        continuation.position = { x: head.position.x, y: 0 }
        // A continuation is not "an element that starts a page" — inheriting
        // the flag would push it forward again on every reflow, forever.
        continuation.pageBreakBefore = undefined
        continuation.continuesTo = undefined
        continuation.continuedFrom = head.id
        head.continuesTo = continuation.id

        if (pageIndex === draft.pages.length - 1)
          draft.pages.push(createEmptyPage())
        const next = draft.pages[pageIndex + 1]

        // The continuation takes the top of the page, so whatever was already
        // there moves down by its height — otherwise it would be rendered
        // underneath existing content. Reflow then cascades anything that no
        // longer fits, which keeps document order intact.
        const displacement = continuation.size.height
        next.elements.forEach((el) => {
          el.position.y += displacement
        })
        next.elements.push(continuation)
      },
      // record: false — see the interface. reflow settles the geometry of
      // whatever the new element displaced.
      { record: false, reflow: true }
    )
  },

  splitTextFlowWhileEditing: (id, runs, offset, fittedHeight, caretAtEnd) => {
    // MAX_SAFE_INTEGER = "the end": placeCaretAt clamps past-the-end offsets to
    // the last character, which is exactly where continuous typing resumes.
    const CARET_END = Number.MAX_SAFE_INTEGER
    let handoff: { elementId: string; offset: number } | null = null

    get().mutateTemplate(
      (draft) => {
        const pageIndex = draft.pages.findIndex((p) =>
          p.elements.some((el) => el.id === id)
        )
        if (pageIndex === -1) return
        const head = draft.pages[pageIndex].elements.find((el) => el.id === id)
        if (!head || !isTextElement(head)) return

        const [keep, moved] = splitRunsAt(runs, offset)
        const tail = trimFlowStart(moved)
        if (runsTextLength(tail) === 0) return

        head.content.runs = keep
        head.size.height = Math.max(1, fittedHeight)

        const existing = head.continuesTo
          ? draft.pages
              .flatMap((p) => p.elements)
              .find((el) => el.id === head.continuesTo)
          : undefined

        if (existing && isTextElement(existing)) {
          existing.content.runs = joinRuns(tail, existing.content.runs)
          if (caretAtEnd) {
            // The moved text was prepended, so "the end" is inside the text
            // that just arrived, not the end of the whole continuation.
            handoff = { elementId: existing.id, offset: runsTextLength(tail) }
          }
          return
        }

        const continuation = deepClone(head)
        continuation.id = uuid()
        continuation.content.runs = tail
        continuation.position = { x: head.position.x, y: 0 }
        continuation.pageBreakBefore = undefined
        continuation.continuesTo = undefined
        continuation.continuedFrom = head.id
        head.continuesTo = continuation.id

        if (pageIndex === draft.pages.length - 1)
          draft.pages.push(createEmptyPage())
        const next = draft.pages[pageIndex + 1]
        const displacement = continuation.size.height
        next.elements.forEach((el) => {
          el.position.y += displacement
        })
        next.elements.push(continuation)

        if (caretAtEnd) handoff = { elementId: continuation.id, offset: CARET_END }
      },
      { record: false, reflow: true }
    )

    // Typing continues on the next page, exactly where the text went.
    if (handoff) {
      set({
        editingElementId: (handoff as { elementId: string }).elementId,
        pendingCaret: handoff
      })
    }
  },

  fitTextHeight: (id, height) => {
    get().mutateTemplate(
      (draft) => {
        const page = draft.pages.find((p) =>
          p.elements.some((el) => el.id === id)
        )
        const target = page?.elements.find((el) => el.id === id)
        if (!page || !target) return

        const next = Math.max(1, Math.round(height))
        const delta = next - target.size.height
        if (delta === 0) return

        const bottom = target.position.y + target.size.height
        target.size.height = next
        // Strictly below its old bottom edge: elements BESIDE it (a two-column
        // layout) keep their position, matching how the preview flow reasons.
        page.elements.forEach((el) => {
          if (el !== target && el.position.y >= bottom) el.position.y += delta
        })
      },
      { record: false, reflow: true }
    )
  },

  rejoinTextFlow: (id) => {
    get().mutateTemplate(
      (draft) => {
        const all = draft.pages.flatMap((p) => p.elements)
        const head = all.find((el) => el.id === id)
        if (!head || !head.continuesTo || !isTextElement(head)) return
        const tail = all.find((el) => el.id === head.continuesTo)
        if (!tail || !isTextElement(tail)) return

        head.content.runs = joinRuns(head.content.runs, tail.content.runs)
        // The tail's own continuation (a 3+ page flow) is inherited, so a
        // chain collapses one link at a time instead of losing its end.
        head.continuesTo = tail.continuesTo
        const inherited = tail.continuesTo
          ? all.find((el) => el.id === tail.continuesTo)
          : undefined
        if (inherited) inherited.continuedFrom = head.id

        draft.pages.forEach((page) => {
          page.elements = page.elements.filter((el) => el.id !== tail.id)
        })
      },
      { record: false, reflow: true }
    )
  },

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
