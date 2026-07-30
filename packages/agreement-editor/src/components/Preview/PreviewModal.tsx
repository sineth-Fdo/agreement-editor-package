/**
 * Print preview: renders the exact same PageView components in preview mode —
 * variables resolved with sample data, hidden elements omitted, no editor
 * chrome. This is a faithful dress rehearsal for the future PDF renderer.
 */
import React from 'react'

import { MdClose } from 'react-icons/md'

import { useEditorStore } from '../../store/editorStore'
import PageView from '../Canvas/PageView'

function PreviewModal() {
  const open = useEditorStore((s) => s.previewOpen)
  const template = useEditorStore((s) => s.template)

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-gray-900/80">
      <div className="flex items-center justify-between bg-gray-900 px-4 py-2 text-white">
        <div className="text-sm">
          <span className="font-medium">{template.name}</span>
          <span className="ml-2 text-xs text-gray-400">
            Preview with sample data · v{template.version}
          </span>
        </div>
        <button
          type="button"
          title="Close preview (Esc)"
          className="rounded p-1 hover:bg-gray-700"
          onClick={() => useEditorStore.getState().setPreviewOpen(false)}
        >
          <MdClose size={18} />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto flex w-fit flex-col items-center gap-6 py-8">
          {template.pages.map((page) => (
            <PageView
              key={page.id}
              page={page}
              pageCount={template.pages.length}
              mode="preview"
            />
          ))}
        </div>
      </div>
    </div>
  )
}

export default PreviewModal
