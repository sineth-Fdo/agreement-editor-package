/**
 * Print preview: renders the exact same PageView components in preview mode —
 * variables resolved with sample data, hidden elements omitted, no editor
 * chrome. This is a faithful dress rehearsal for the future PDF renderer.
 *
 * CONTINUATION OF OVERSIZED CONTENT: static text is split in the template
 * itself (see useTextFlow), so Preview just renders the result. A REPEAT
 * element cannot be split that way — it expands from sample data here, while
 * the export hands the backend one `{{EL_x}}` token to expand from real data,
 * so a sample-sized split baked into the template would be wrong for every
 * document whose collection is a different length. Preview therefore draws the
 * remainder of such an element on the following pages itself, and the template
 * is left alone.
 */
import React, { useCallback, useMemo, useState } from 'react'

import { MdClose } from 'react-icons/md'

import {
  PreviewFlowReport,
  spillContinuations
} from '../../hooks/usePreviewFlow'
import { useEditorStore } from '../../store/editorStore'
import { AgreementElement, TemplatePage } from '../../types/template.types'
import { getContentSize } from '../../utils/templateUtils'
import PageView, { PageSpillIn } from '../Canvas/PageView'

type ReportMap = Record<string, PreviewFlowReport>

const EMPTY: PreviewFlowReport = { spills: [], relocations: [] }

/** Equality guard: without it every measurement would re-render, forever. */
const sameReport = (a: PreviewFlowReport, b: PreviewFlowReport): boolean =>
  a.spills.length === b.spills.length &&
  a.relocations.length === b.relocations.length &&
  a.spills.every((spill, i) => {
    const other = b.spills[i]
    return (
      spill.elementId === other.elementId &&
      Math.abs(spill.top - other.top) < 1 &&
      Math.abs(spill.height - other.height) < 1 &&
      spill.startStep === other.startStep &&
      spill.cuts.length === other.cuts.length &&
      spill.cuts.every((cut, c) => Math.abs(cut - other.cuts[c]) < 1)
    )
  }) &&
  a.relocations.every((moved, i) => {
    const other = b.relocations[i]
    return (
      moved.elementId === other.elementId &&
      moved.step === other.step &&
      moved.clipHeight === other.clipHeight &&
      Math.abs(moved.y - other.y) < 1
    )
  })

function PreviewModal() {
  const open = useEditorStore((s) => s.previewOpen)
  const template = useEditorStore((s) => s.template)
  const [reports, setReports] = useState<ReportMap>({})

  const contentHeight = getContentSize(template.pageSetup).height

  const report = useCallback(
    (pageId: string) => (next: PreviewFlowReport) => {
      setReports((prev) => {
        if (sameReport(prev[pageId] || EMPTY, next)) return prev
        return { ...prev, [pageId]: next }
      })
    },
    []
  )

  /**
   * Turns each page's overflow into the slices the following pages must draw,
   * and works out how many pages the deepest overflow needs.
   */
  const plan = useMemo(() => {
    const byPage = new Map<number, PageSpillIn[]>()
    const movedAway = new Map<number, Set<string>>()
    let lastPage = template.pages.length - 1

    const addTo = (target: number, item: PageSpillIn) => {
      const list = byPage.get(target) || []
      list.push(item)
      byPage.set(target, list)
      lastPage = Math.max(lastPage, target)
    }

    template.pages.forEach((page, index) => {
      const elementsById = new Map(page.elements.map((el) => [el.id, el]))
      const { spills, relocations } = reports[page.id] || EMPTY

      // Slices of content that continues past this page. `startStep` anchors
      // them to wherever the content actually began, which is not the authored
      // page when the element was pushed forward before it ran out of room.
      spills.forEach((spill) => {
        const element = elementsById.get(spill.elementId)
        if (!element) return
        spillContinuations(spill).forEach(({ step, top, clipHeight }) => {
          addTo(index + spill.startStep + step, {
            element,
            outerTop: 0,
            innerTop: top,
            clipHeight
          })
        })
      })

      // Whole elements the spill pushed onto a later page — a paragraph under
      // a loop belongs after its last item, not on top of it and not clipped
      // off the bottom of this page.
      relocations.forEach((moved) => {
        const element = elementsById.get(moved.elementId)
        if (!element) return
        addTo(index + moved.step, {
          element,
          outerTop: moved.y,
          innerTop: 0,
          clipHeight: moved.clipHeight
        })

        const hidden = movedAway.get(index) || new Set<string>()
        hidden.add(element.id)
        movedAway.set(index, hidden)
      })
    })

    return { byPage, movedAway, pageCount: lastPage + 1 }
  }, [template.pages, reports])

  /** Real pages, plus blank ones invented to hold an overflow that ran off the end. */
  const pages = useMemo<TemplatePage[]>(() => {
    const out = [...template.pages]
    while (out.length < plan.pageCount) {
      // A plain literal, not createEmptyPage(): that mints a uuid we would
      // immediately throw away, and random values generated during render are
      // the classic source of a server/client mismatch.
      out.push({ id: `preview-overflow-${out.length}`, elements: [] })
    }
    return out
  }, [template.pages, plan.pageCount])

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
          {pages.map((page, index) => (
            <PageView
              key={page.id}
              page={page}
              pageCount={pages.length}
              mode="preview"
              spillIn={plan.byPage.get(index)}
              movedAway={plan.movedAway.get(index)}
              onFlow={report(page.id)}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

export default PreviewModal
