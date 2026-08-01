/**
 * Signature template chooser.
 *
 * Cards show a real miniature of each layout, drawn from the same declarative
 * rows the canvas renders — picking by name alone tells the author nothing
 * about what they are choosing.
 *
 * Two sections, one interface. Host-registered layouts are code and cannot be
 * edited in place; "My templates" are this document's own and can be edited or
 * removed. A signatory group never knows the difference: it stores a
 * `templateId` and the registry resolves it.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react'

import { MdAdd, MdClose, MdDelete, MdEdit } from 'react-icons/md'

import SignatureTemplatePreview from './SignatureTemplatePreview'
import SignatureTemplateBuilder from './SignatureTemplateBuilder'
import {
  createSignatureTemplateDraft,
  duplicateSignatureTemplate,
  getSignatureTemplates,
  signatureTemplateSource,
  SignatureTemplateDefinition
} from '../../models/signatureTemplates'
import { useEditorStore } from '../../store/editorStore'
import { AgreementTemplate } from '../../types/template.types'

interface Props {
  selectedId: string
  onSelect: (id: string) => void
  onClose: () => void
}

/** How many signatory groups in the document use a template id. */
export const countSignatureTemplateUsage = (
  template: AgreementTemplate,
  templateId: string
): number => {
  let n = 0
  // Counted per GROUP: one signature area can use the same layout for its
  // borrowers and its witnesses, and both would break.
  const scan = (elements: AgreementTemplate['pages'][number]['elements']) =>
    elements.forEach((el) => {
      if (el.type !== 'signature' || !Array.isArray(el.content.groups)) return
      el.content.groups.forEach((group) => {
        if (group.templateId === templateId) n += 1
      })
    })
  scan(template.header.elements)
  scan(template.footer.elements)
  template.pages.forEach((page) => scan(page.elements))
  return n
}

function SignatureTemplatePicker({ selectedId, onSelect, onClose }: Props) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const saveTemplate = useEditorStore((s) => s.saveSignatureTemplate)
  const removeTemplate = useEditorStore((s) => s.removeSignatureTemplate)
  const template = useEditorStore((s) => s.template)
  // Re-read on every render: saving in the builder rewrites the document's
  // list, and the registry is refreshed from it during <AgreementEditor>'s
  // render — so the new card appears without any local copy to keep in sync.
  const templates = getSignatureTemplates()

  /**
   * null = closed. `apply` marks a brand-new or duplicated layout, which the
   * block adopts on save; editing one it already uses must not silently
   * re-point the block at something else.
   */
  const [building, setBuilding] = useState<{
    definition: SignatureTemplateDefinition
    apply: boolean
  } | null>(null)

  // The package ships no layouts, so there is no "built-in" section: every
  // card is either the host's or this document's own.
  const sections = useMemo(() => {
    const mine: SignatureTemplateDefinition[] = []
    const provided: SignatureTemplateDefinition[] = []
    templates.forEach((definition) => {
      if (signatureTemplateSource(definition.id) === 'document')
        mine.push(definition)
      else provided.push(definition)
    })
    return { mine, provided }
  }, [templates])

  // Focus moves into the dialog so the keyboard is usable immediately, and
  // Escape closes it — the same contract as the other editor modals. While
  // the builder is open it owns Escape, so this stands down.
  useEffect(() => {
    if (building) return undefined
    dialogRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [onClose, building])

  const startNew = () =>
    setBuilding({ definition: createSignatureTemplateDraft(), apply: true })

  /**
   * Editing a HOST-registered template copies it into the document first.
   * That tier is code the application supplies, so rewriting it in place
   * would change a layout the author does not own and could not be undone by
   * reloading. The author's own templates edit in place.
   */
  const startEdit = (definition: SignatureTemplateDefinition) => {
    if (signatureTemplateSource(definition.id) === 'document') {
      setBuilding({ definition, apply: false })
      return
    }
    setBuilding({
      definition: duplicateSignatureTemplate(
        definition,
        `${definition.name} copy`,
        templates.map((t) => t.id)
      ),
      apply: true
    })
  }

  const handleDelete = (definition: SignatureTemplateDefinition) => {
    const uses = countSignatureTemplateUsage(template, definition.id)
    const message = uses
      ? `“${definition.name}” is used by ${uses} signatory group${
          uses === 1 ? '' : 's'
        }. Delete it and leave ${
          uses === 1 ? 'that group' : 'those groups'
        } with no layout until you choose another?`
      : `Delete “${definition.name}”?`
    // eslint-disable-next-line no-alert
    if (!window.confirm(message)) return
    // Reassignment happens inside the same mutation, so no block is ever left
    // pointing at a template that no longer exists.
    removeTemplate(definition.id)
  }

  const card = (definition: SignatureTemplateDefinition, mine: boolean) => {
    const isSelected = definition.id === selectedId
    return (
      <div key={definition.id} className="relative">
        <button
          type="button"
          aria-pressed={isSelected}
          className={`flex w-full flex-col gap-2 rounded-md border p-2 text-left transition ${
            isSelected
              ? 'border-blue-500 ring-1 ring-blue-400'
              : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
          }`}
          onClick={() => onSelect(definition.id)}
        >
          <div className="h-28 overflow-hidden rounded border border-gray-100 bg-gray-50 p-1">
            <SignatureTemplatePreview
              definition={definition}
              width={200}
              scale={0.72}
              fontSize={12}
            />
          </div>
          <div>
            <div className="text-xs font-medium text-gray-800">
              {definition.name}
              {isSelected && (
                <span className="ml-1 text-[10px] font-normal text-blue-600">
                  current
                </span>
              )}
            </div>
            <div className="text-[10px] leading-snug text-gray-500">
              {definition.description}
            </div>
          </div>
        </button>

        <div className="absolute right-1 top-1 flex gap-0.5">
          <button
            type="button"
            title={mine ? 'Edit template' : 'Duplicate and edit'}
            aria-label={mine ? `Edit ${definition.name}` : `Duplicate ${definition.name}`}
            className="rounded bg-white/90 p-1 text-gray-400 shadow-sm hover:text-blue-600"
            onClick={() => startEdit(definition)}
          >
            <MdEdit size={12} />
          </button>
          {mine && (
            <button
              type="button"
              title="Delete template"
              aria-label={`Delete ${definition.name}`}
              className="rounded bg-white/90 p-1 text-gray-400 shadow-sm hover:text-red-600"
              onClick={() => handleDelete(definition)}
            >
              <MdDelete size={12} />
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center bg-gray-900/60 p-6"
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) onClose()
        }}
      >
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="Select signature template"
          tabIndex={-1}
          className="max-h-full w-full max-w-2xl overflow-auto rounded-lg bg-white shadow-xl outline-none"
        >
          <div className="flex items-center justify-between border-b border-gray-200 px-4 py-2.5">
            <h2 className="text-sm font-medium text-gray-800">
              Select signature template
            </h2>
            <button
              type="button"
              title="Close (Esc)"
              aria-label="Close"
              className="rounded p-1 text-gray-400 hover:bg-gray-100"
              onClick={onClose}
            >
              <MdClose size={16} />
            </button>
          </div>

          {sections.provided.length > 0 && (
            <div className="px-4 pb-2 pt-3">
              <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-gray-400">
                Provided by this application
              </h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {sections.provided.map((definition) => card(definition, false))}
              </div>
            </div>
          )}

          <div className="px-4 pb-3 pt-3">
            <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-gray-400">
              My templates
            </h3>
            {sections.mine.length === 0 ? (
              <p className="rounded border border-dashed border-gray-200 px-3 py-5 text-center text-[11px] text-gray-400">
                No signature templates yet. Build one below — it becomes
                available to every signature block in this document.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {sections.mine.map((definition) => card(definition, true))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-gray-200 px-4 py-2">
            <button
              type="button"
              className="flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"
              onClick={startNew}
            >
              <MdAdd size={14} /> Create new template
            </button>
            <button
              type="button"
              className="rounded border border-gray-200 px-3 py-1 text-xs text-gray-600 hover:bg-gray-50"
              onClick={onClose}
            >
              Cancel
            </button>
          </div>
        </div>
      </div>

      {building && (
        <SignatureTemplateBuilder
          initial={building.definition}
          existing={templates}
          onCancel={() => setBuilding(null)}
          onSave={(definition) => {
            // ONE history entry for the whole build; the registry is refreshed
            // from the document during the next render.
            saveTemplate(definition)
            const { apply } = building
            setBuilding(null)
            if (apply) onSelect(definition.id)
          }}
        />
      )}
    </>
  )
}

export default SignatureTemplatePicker
