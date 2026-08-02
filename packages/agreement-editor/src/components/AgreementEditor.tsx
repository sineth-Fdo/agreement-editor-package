'use client'

/**
 * Agreement Designer shell — composes the Word-like layout (toolbar / element
 * palette / page canvas / properties panel) and exposes the PUBLIC EMBEDDING
 * API so the designer can be dropped into any host application:
 *
 *   <AgreementEditor
 *     initialTemplate={templateFromApi}
 *     variables={projectVariableCatalog}
 *     onChange={(t) => persistDraft(t)}
 *     onSave={(t) => api.saveTemplate(t)}
 *     onExport={(bundle) => api.renderAgreement(bundle)}
 *   />
 *
 * CONTRACT: the component has NO built-in side effects — it never touches
 * localStorage and never downloads files. Every outward behaviour is a
 * callback the HOST provides; when onSave / onExport are missing, their
 * toolbar buttons are hidden and Ctrl+S is a no-op. "New template" and
 * undo/redo stay built in because they only reset internal editor state (the
 * resulting template is reported through onChange like any other edit).
 * See this project's page.tsx for the reference host wiring. An imperative
 * handle (ref) covers host-driven flows (wizards, external Save buttons, …).
 *
 * NOTE: the editor state lives in a module-level zustand store, so mount at
 * most ONE <AgreementEditor> at a time.
 */
import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef
} from 'react'

import clsx from 'clsx'

import Canvas from './Canvas/Canvas'
import CommandPalette from './CommandPalette/CommandPalette'
import PanelResizer from './PanelResizer'
import PreviewModal from './Preview/PreviewModal'
import PropertiesPanel from './Properties/PropertiesPanel'
import Sidebar from './Sidebar/Sidebar'
import Toolbar, { ToolbarFeatures } from './Toolbar/Toolbar'
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts'
import { usePanelWidths } from '../hooks/usePanelWidths'
import {
  CollectionDefinition,
  setCollectionCatalog
} from '../models/collections'
import { PROPERTIES_WIDTH, SIDEBAR_WIDTH } from '../models/constants'
import { setCustomVariables } from '../models/customVariables'
import { setEmptyValuePolicy } from '../models/emptyValues'
import { setDocumentSignatureTemplates } from '../models/signatureTemplates'
import { setVariableCatalog, VariableGroup } from '../models/variables'
import { useEditorStore } from '../store/editorStore'
import { AgreementElement, AgreementTemplate } from '../types/template.types'
import { deepClone } from '../utils/deepClone'
import { exportTemplateToHtml, HtmlExportResult } from '../utils/htmlExport'
import { migrateTemplate } from '../utils/persistence'
import { createEmptyTemplate, findElement } from '../utils/templateUtils'

export interface AgreementEditorProps {
  /**
   * Template to open on mount (deep-cloned, so the host's object is never
   * mutated; old schema versions are migrated). Re-mount with a React `key`
   * or use the ref handle to switch templates later.
   */
  initialTemplate?: AgreementTemplate
  /** Host project's runtime-variable catalog (defaults to the built-in demo catalog). */
  variables?: VariableGroup[]
  /** Host project's runtime-collection catalog (Repeat bindings). */
  collections?: CollectionDefinition[]
  /**
   * Fired after EVERY template change: edits, moves, undo/redo, loads, New.
   * This is where the host persists its working draft.
   */
  onChange?: (template: AgreementTemplate) => void
  /**
   * Save button / Ctrl+S handler (receives the template after its version
   * bump). WITHOUT this prop there is no Save button and Ctrl+S does nothing
   * — the component itself never persists or downloads anything.
   */
  onSave?: (template: AgreementTemplate) => void
  /**
   * Export button handler (receives the render bundle: HTML + variable
   * manifest). WITHOUT this prop there is no Export button — the component
   * itself never downloads anything.
   */
  onExport?: (bundle: HtmlExportResult) => void
  /** Fired when the selected element changes (null = nothing selected). */
  onSelectionChange?: (element: AgreementElement | null) => void
  /** Fired when the sample-data preview opens or closes. */
  onPreviewChange?: (open: boolean) => void
  /**
   * Show/hide document-level toolbar actions. Defaults to true, but the
   * Save/Export buttons additionally require their callbacks to exist.
   */
  toolbar?: Partial<ToolbarFeatures>
  /**
   * Root css classes. Defaults to a full-viewport layout minus this app's
   * 4rem top bar — pass e.g. "h-full" or "h-[600px]" when embedding.
   */
  className?: string
}

/** Imperative API for host-driven flows (external Save buttons, wizards…). */
export interface AgreementEditorHandle {
  getTemplate: () => AgreementTemplate
  setTemplate: (template: AgreementTemplate) => void
  newTemplate: () => void
  exportHtml: () => HtmlExportResult
  openPreview: () => void
  undo: () => void
  redo: () => void
}

const AgreementEditor = forwardRef<AgreementEditorHandle, AgreementEditorProps>(
  (props, ref) => {
    const {
      initialTemplate,
      variables,
      collections,
      onChange,
      onSave,
      onExport,
      onSelectionChange,
      onPreviewChange,
      toolbar,
      className
    } = props

    // Callbacks live in refs so the store subscription below never has to be
    // re-created when the host passes new inline closures each render.
    const callbacks = useRef({ onChange, onSelectionChange, onPreviewChange })
    callbacks.current = { onChange, onSelectionChange, onPreviewChange }

    // Resizable side panels, bounded so the canvas always keeps its middle.
    const shellRef = useRef<HTMLDivElement>(null)
    const panels = usePanelWidths(shellRef)

    // Install the host catalogs during render, BEFORE children read them.
    useMemo(() => setVariableCatalog(variables), [variables])
    useMemo(() => setCollectionCatalog(collections), [collections])

    // Author-defined variables live in the template; keep the module-level
    // registry in sync so pure utils (preview, export) see the latest edits.
    const customVariables = useEditorStore((s) => s.template.variables)
    useMemo(() => setCustomVariables(customVariables), [customVariables])

    // Same contract for "what shows where there is no value": the policy is
    // the author's, stored in the template, read by every pure resolver.
    const emptyValues = useEditorStore((s) => s.template.emptyValues)
    useMemo(() => setEmptyValuePolicy(emptyValues), [emptyValues])

    // Same contract for signature layouts the author built in this document:
    // they are template DATA, mirrored into the registry so the canvas, the
    // Preview and the export engine all resolve the same definitions.
    const docSignatureTemplates = useEditorStore(
      (s) => s.template.signatureTemplates
    )
    useMemo(
      () => setDocumentSignatureTemplates(docSignatureTemplates),
      [docSignatureTemplates]
    )

    // Mount-only by design: switching templates mid-session is done via the
    // ref handle or by re-mounting with a React key.
    useEffect(() => {
      if (initialTemplate) {
        useEditorStore
          .getState()
          .loadTemplate(migrateTemplate(deepClone(initialTemplate)))
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    // Pure pass-through notifications — no side effects of our own.
    useEffect(() => {
      const unsubscribe = useEditorStore.subscribe((state, previous) => {
        if (
          state.template !== previous.template &&
          callbacks.current.onChange
        ) {
          callbacks.current.onChange(state.template)
        }
        if (
          state.selection !== previous.selection &&
          callbacks.current.onSelectionChange
        ) {
          const location = state.selection
            ? findElement(state.template, state.selection.elementId)
            : null
          callbacks.current.onSelectionChange(
            location ? location.element : null
          )
        }
        if (
          state.previewOpen !== previous.previewOpen &&
          callbacks.current.onPreviewChange
        ) {
          callbacks.current.onPreviewChange(state.previewOpen)
        }
      })
      return unsubscribe
    }, [])

    const handleSave = useCallback(() => {
      if (!onSave) return
      useEditorStore.getState().mutateTemplate(
        (d) => {
          d.version += 1
        },
        { record: false }
      )
      onSave(useEditorStore.getState().template)
    }, [onSave])

    const handleExport = useCallback(() => {
      if (!onExport) return
      onExport(exportTemplateToHtml(useEditorStore.getState().template))
    }, [onExport])

    const handleNew = useCallback(() => {
      if (
        // eslint-disable-next-line no-alert
        window.confirm('Start a new template? Unsaved changes will be lost.')
      ) {
        // Internal state reset only — the host sees it through onChange.
        useEditorStore.getState().newTemplate()
      }
    }, [])

    useImperativeHandle(
      ref,
      () => ({
        getTemplate: () => useEditorStore.getState().template,
        setTemplate: (template) =>
          useEditorStore
            .getState()
            .loadTemplate(migrateTemplate(deepClone(template))),
        newTemplate: () =>
          useEditorStore.getState().loadTemplate(createEmptyTemplate()),
        exportHtml: () =>
          exportTemplateToHtml(useEditorStore.getState().template),
        openPreview: () => useEditorStore.getState().setPreviewOpen(true),
        undo: () => useEditorStore.getState().undo(),
        redo: () => useEditorStore.getState().redo()
      }),
      []
    )

    useKeyboardShortcuts(handleSave)

    // Save/Export need both the feature flag AND a host callback to appear.
    const features: ToolbarFeatures = {
      newTemplate: true,
      save: true,
      exportHtml: true,
      preview: true,
      importTemplate: true,
      ...toolbar
    }
    features.save = features.save && !!onSave
    features.exportHtml = features.exportHtml && !!onExport

    return (
      <div
        className={clsx(
          'flex flex-col overflow-hidden bg-gray-100 text-gray-800',
          className || 'h-[calc(100vh-4rem)]'
        )}
      >
        <Toolbar
          onSave={handleSave}
          onExport={handleExport}
          onNew={handleNew}
          features={features}
        />
        <div ref={shellRef} className="flex min-h-0 flex-1">
          <Sidebar width={panels.sidebar} />
          <PanelResizer
            side="left"
            label="Resize sidebar"
            width={panels.sidebar}
            min={SIDEBAR_WIDTH.min}
            max={panels.maxFor('sidebar')}
            onResize={(w) => panels.setWidth('sidebar', w)}
            onReset={() => panels.reset('sidebar')}
          />
          <Canvas />
          <PanelResizer
            side="right"
            label="Resize properties panel"
            width={panels.properties}
            min={PROPERTIES_WIDTH.min}
            max={panels.maxFor('properties')}
            onResize={(w) => panels.setWidth('properties', w)}
            onReset={() => panels.reset('properties')}
          />
          <PropertiesPanel width={panels.properties} />
        </div>
        <PreviewModal />
        <CommandPalette />
      </div>
    )
  }
)

AgreementEditor.displayName = 'AgreementEditor'

export default AgreementEditor
