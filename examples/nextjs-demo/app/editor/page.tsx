'use client'

/**
 * Reference host wiring for <AgreementEditor> — the FULL props API.
 *
 * The editor is deliberately "dumb": it never touches localStorage and never
 * downloads a file. Draft autosave, saving to the API, export downloads and
 * status reporting all live in THIS page, exactly where your own app would
 * put its backend calls.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'

import {
  AgreementEditor,
  migrateTemplate,
  type AgreementEditorHandle,
  type AgreementElement,
  type AgreementTemplate,
  type CollectionDefinition,
  type HtmlExportResult,
  type VariableGroup
} from 'agreement-editor'

import collectionCatalog from '@/data/collections.json'
import variableCatalog from '@/data/variables.json'
import {
  downloadFile,
  readDraftRaw,
  safeFileName,
  saveTemplate,
  sendExport,
  writeDraft
} from '@/lib/templateApi'

const AUTOSAVE_MS = 600

/** Drafts on disk may predate the current schema — migrate before mounting. */
const readDraft = (): AgreementTemplate | undefined => {
  const parsed = readDraftRaw() as AgreementTemplate | undefined
  if (!parsed || parsed.schemaVersion !== 1 || !Array.isArray(parsed.pages)) {
    return undefined
  }
  return migrateTemplate(parsed)
}

interface HostStatus {
  templateName: string
  pageCount: number
  draftSavedAt: string | null
  serverMessage: string | null
  selectedType: string | null
  previewOpen: boolean
}

export default function EditorPage() {
  const editorRef = useRef<AgreementEditorHandle>(null)
  const autosaveTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  // Read the draft lazily and only in the browser: on the server render this
  // is `undefined`, and the editor reads `initialTemplate` in its mount
  // effect, so there is no hydration mismatch.
  const [initialTemplate] = useState<AgreementTemplate | undefined>(() =>
    typeof window === 'undefined' ? undefined : readDraft()
  )

  // Deliberately NOT derived from `initialTemplate`. That is undefined on the
  // server but holds the draft on the client's first render, so seeding the
  // status bar from it makes the server's HTML and the client's first paint
  // disagree — a hydration mismatch on this footer's text. The draft's real
  // values arrive in the effect below, after hydration.
  const [status, setStatus] = useState<HostStatus>({
    templateName: 'Untitled Agreement',
    pageCount: 1,
    draftSavedAt: null,
    serverMessage: null,
    selectedType: null,
    previewOpen: false
  })

  useEffect(() => {
    if (!initialTemplate) return
    setStatus((s) => ({
      ...s,
      templateName: initialTemplate.name,
      pageCount: initialTemplate.pages.length
    }))
  }, [initialTemplate])

  useEffect(() => () => clearTimeout(autosaveTimer.current), [])

  /** onChange fires on every edit / move / undo / load — debounce the draft write. */
  const handleChange = useCallback((template: AgreementTemplate) => {
    clearTimeout(autosaveTimer.current)
    autosaveTimer.current = setTimeout(() => {
      writeDraft(template)
      setStatus((s) => ({
        ...s,
        draftSavedAt: new Date().toLocaleTimeString(),
        templateName: template.name,
        pageCount: template.pages.length
      }))
    }, AUTOSAVE_MS)
  }, [])

  /** Save button / Ctrl+S — persist to the API and keep a local copy. */
  const handleSave = useCallback(async (template: AgreementTemplate) => {
    writeDraft(template)
    setStatus((s) => ({ ...s, serverMessage: 'Saving…' }))
    try {
      const res = await saveTemplate(template)
      setStatus((s) => ({
        ...s,
        draftSavedAt: new Date().toLocaleTimeString(),
        serverMessage: `Saved to API — v${res.version}`
      }))
    } catch (error) {
      setStatus((s) => ({
        ...s,
        serverMessage: error instanceof Error ? error.message : 'Save failed'
      }))
    }
  }, [])

  /**
   * Export button — the backend contract is TWO files: agreement.html (layout
   * with opaque {{TOKENS}}) and agreement.json (the manifest). The demo posts
   * them to /api/templates AND downloads them so you can inspect both.
   */
  const handleExport = useCallback(async (bundle: HtmlExportResult) => {
    const base = safeFileName(bundle.manifest.metadata.name)
    downloadFile(`${base}.agreement.html`, bundle.html, 'text/html')
    downloadFile(
      `${base}.agreement.json`,
      JSON.stringify(bundle.manifest, null, 2),
      'application/json'
    )
    try {
      const res = await sendExport(bundle)
      setStatus((s) => ({
        ...s,
        serverMessage: `Exported ${res.code} — ${res.placeholders.variables} variables, ${res.placeholders.elements} elements, ${res.placeholders.rules} rules`
      }))
    } catch (error) {
      setStatus((s) => ({
        ...s,
        serverMessage: error instanceof Error ? error.message : 'Export failed'
      }))
    }
  }, [])

  const handleSelectionChange = useCallback(
    (element: AgreementElement | null) => {
      setStatus((s) => ({ ...s, selectedType: element?.type ?? null }))
    },
    []
  )

  const handlePreviewChange = useCallback((open: boolean) => {
    setStatus((s) => ({ ...s, previewOpen: open }))
  }, [])

  return (
    <div className="flex h-full flex-col">
      <AgreementEditor
        ref={editorRef}
        className="min-h-0 flex-1"
        initialTemplate={initialTemplate}
        variables={variableCatalog as VariableGroup[]}
        collections={collectionCatalog as CollectionDefinition[]}
        toolbar={{
          newTemplate: true,
          save: true,
          exportHtml: true,
          preview: true,
          importTemplate: true
        }}
        onChange={handleChange}
        onSave={handleSave}
        onExport={handleExport}
        onSelectionChange={handleSelectionChange}
        onPreviewChange={handlePreviewChange}
      />

      {/* Host status bar — every value here comes from an editor callback. */}
      <footer className="flex h-8 flex-none items-center gap-4 border-t border-gray-200 bg-white px-3 text-[11px] text-gray-500">
        <span className="font-medium text-gray-700">{status.templateName}</span>
        <span>
          {status.pageCount} page{status.pageCount === 1 ? '' : 's'}
        </span>
        <span>
          {status.draftSavedAt
            ? `Draft saved ${status.draftSavedAt}`
            : 'Not saved yet'}
        </span>
        <span>
          {status.selectedType
            ? `Selected: ${status.selectedType}`
            : 'Nothing selected'}
        </span>
        {status.previewOpen && <span className="text-blue-600">Previewing…</span>}
        {status.serverMessage && (
          <span className="text-emerald-600">{status.serverMessage}</span>
        )}
        <span className="flex-1" />
        {/* Imperative handle: drive the editor from your own chrome. */}
        <button
          type="button"
          className="rounded border border-gray-200 px-2 py-0.5 hover:bg-gray-50"
          onClick={() => editorRef.current?.openPreview()}
        >
          Preview
        </button>
        <button
          type="button"
          className="rounded border border-gray-200 px-2 py-0.5 hover:bg-gray-50"
          onClick={() => editorRef.current?.undo()}
        >
          Undo
        </button>
        <button
          type="button"
          className="rounded border border-gray-200 px-2 py-0.5 hover:bg-gray-50"
          onClick={() => editorRef.current?.redo()}
        >
          Redo
        </button>
      </footer>
    </div>
  )
}
