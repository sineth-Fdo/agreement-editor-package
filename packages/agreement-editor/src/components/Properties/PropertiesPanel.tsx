/**
 * Right panel: document settings when nothing is selected, otherwise the
 * selected element's properties, composed from small focused sections.
 */
import React, { useMemo } from 'react'

import { MdContentCopy, MdDeleteOutline } from 'react-icons/md'

import AdvancedSection from './AdvancedSection'
import AppearanceSection from './AppearanceSection'
import ContentSection from './ContentSection'
import PageSettings from './PageSettings'
import PositionSection from './PositionSection'
import RepeatSection from './RepeatSection'
import RulesSection from './RulesSection'
import SignatureSection from './SignatureSection'
import TableSection from './TableSection'
import TextSelectionPanel from './TextSelectionPanel'
import TypographySection from './TypographySection'
import VisibilitySection from './VisibilitySection'
import { useTextSelectionState } from '../../hooks/useTextSelectionState'
import { VariableGroup } from '../../models/variables'
import { useEditorStore, useSelectedElement } from '../../store/editorStore'
import { TextElement } from '../../types/template.types'
import { loopVariableGroups } from '../../utils/loopVariables'
import { findElement } from '../../utils/templateUtils'

const TEXT_TYPES = ['text', 'heading', 'paragraph']

const TYPE_LABELS: Record<string, string> = {
  text: 'Text',
  heading: 'Heading',
  paragraph: 'Paragraph',
  variable: 'Variable',
  image: 'Image',
  table: 'Table'
}

/** Types with no meaningful typography of their own. */
const NO_TYPOGRAPHY = ['image']

/** `width` comes from the shell's resize handles; the class is the fallback. */
function PropertiesPanel({ width }: { width?: number }) {
  const element = useSelectedElement()
  // While editing text with a live selection, the panel becomes a styling tool
  // for JUST that selection (element props return the moment it collapses).
  const textSelection = useTextSelectionState()
  // The element being edited (may differ from the selected one). Its loop
  // tokens (sequences, item fields, index/ordinal) must be offered in the
  // "Change variable" dropdown too, not just the host catalog. Select the
  // stable element reference, then derive the groups (a fresh array in the
  // selector would break useSyncExternalStore).
  const editingElement = useEditorStore((s) => {
    if (!s.editingElementId) return null
    const loc = findElement(s.template, s.editingElementId)
    return loc ? loc.element : null
  })
  const editingExtraGroups = useMemo<VariableGroup[]>(
    () =>
      editingElement && TEXT_TYPES.indexOf(editingElement.type) !== -1
        ? loopVariableGroups(editingElement as TextElement)
        : [],
    [editingElement]
  )

  return (
    <aside
      style={{ width }}
      className="flex w-72 flex-none flex-col overflow-x-hidden border-l border-gray-200 bg-white"
    >
      <div className="min-h-0 flex-1 overflow-y-auto">
        {textSelection.active ? (
          <TextSelectionPanel
            selectedText={textSelection.text}
            tokenPath={textSelection.tokenPath}
            extraGroups={editingExtraGroups}
          />
        ) : !element ? (
          <PageSettings />
        ) : (
          <div>
            <div className="flex items-center justify-between border-b border-gray-100 px-3 py-2">
              <span className="text-xs font-medium text-gray-700">
                {TYPE_LABELS[element.type] || element.type}
              </span>
              <div className="flex gap-1">
                <button
                  type="button"
                  title="Duplicate (Ctrl+D)"
                  className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                  onClick={() =>
                    useEditorStore.getState().duplicateElement(element.id)
                  }
                >
                  <MdContentCopy size={14} />
                </button>
                <button
                  type="button"
                  title="Delete (Del)"
                  className="rounded p-1 text-gray-400 hover:bg-red-50 hover:text-red-500"
                  onClick={() =>
                    useEditorStore.getState().deleteElement(element.id)
                  }
                >
                  <MdDeleteOutline size={15} />
                </button>
              </div>
            </div>

            <ContentSection element={element} />
            {element.type === 'table' && <TableSection element={element} />}
            {element.type === 'signature' && (
              <SignatureSection element={element} />
            )}
            {(element.type === 'text' ||
              element.type === 'heading' ||
              element.type === 'paragraph') && (
              <RepeatSection element={element} />
            )}
            <PositionSection element={element} />
            {NO_TYPOGRAPHY.indexOf(element.type) === -1 && (
              <TypographySection element={element} />
            )}
            <AppearanceSection element={element} />
            <RulesSection element={element} />
            <VisibilitySection element={element} />
            <AdvancedSection element={element} />
          </div>
        )}
      </div>
    </aside>
  )
}

export default PropertiesPanel
