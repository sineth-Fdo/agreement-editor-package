/**
 * text / heading / paragraph view — rich text as styled runs.
 *
 * Editing model: double-click enters inline edit mode. The runs are rendered
 * into an uncontrolled contentEditable (React never re-renders it
 * mid-keystroke); toolbar formatting applies to the CURRENT SELECTION via
 * document.execCommand (the browser splits text nodes and keeps the caret);
 * blur serialises the DOM back to runs (utils/richText.ts) and commits ONE
 * undo step. HTML never reaches the template JSON.
 *
 * Inline {{variable}} tokens stay plain text inside runs and are rendered as
 * highlighted chips in display mode.
 */
import React, { useEffect, useMemo, useRef } from 'react'

import { MdRepeat } from 'react-icons/md'

import {
  findCollection,
  repeatSampleCount,
  resolveRepeatToken
} from '../../models/collections'
import { FLOW_ATTR, useTypingFlow } from '../../hooks/useTextFlow'
import { VariableGroup } from '../../models/variables'
import { useEditorStore } from '../../store/editorStore'
import { RenderMode } from '../../types/editor.types'
import { RepeatConfig, TextElement, TextRun } from '../../types/template.types'
import { deepClone } from '../../utils/deepClone'
import { loopVariableGroups } from '../../utils/loopVariables'
import { handleTokenAwarePaste } from '../../utils/plainTextPaste'
import { domToRuns, marksToCss, runsToEditableHtml } from '../../utils/richText'
import { selectChip } from '../../utils/selectionFormat'
import { placeCaretAt } from '../../utils/textMeasure'
import { elementStyleToCss } from '../../utils/styleUtils'
import { isVariablePickerShortcut } from '../../utils/variableShortcut'
import {
  resolveTextWithSamples,
  splitIntoChunks
} from '../../utils/variableUtils'
import {
  InlineVariablePicker,
  useInlineVariablePicker
} from '../VariablePicker/InlineVariablePicker'

interface TextElementViewProps {
  element: TextElement
  mode: RenderMode
}

const activeRepeat = (element: TextElement): RepeatConfig | null =>
  element.repeat && element.repeat.enabled && element.repeat.collection
    ? element.repeat
    : null

/** Resolves one repetition of the template text with sample data. */
const resolveRepeatText = (
  repeat: RepeatConfig,
  text: string,
  itemIndex: number
): string =>
  splitIntoChunks(text)
    .map((chunk) => {
      if (chunk.kind !== 'token' || !chunk.path) return chunk.value
      const local = resolveRepeatToken(repeat, chunk.path, itemIndex)
      return local !== undefined ? local : resolveTextWithSamples(chunk.value)
    })
    .join('')

/* ------------------------------------------------------------------ */
/* Atomic variable-chip helpers (edit mode)                             */
/* ------------------------------------------------------------------ */

const isTokenChip = (node: Node | null): node is HTMLElement =>
  node instanceof HTMLElement && node.classList.contains('ae-token')

/** The variable chip immediately before a collapsed caret, or null. */
const tokenBeforeCaret = (): HTMLElement | null => {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return null
  const { anchorNode, anchorOffset } = sel
  if (!anchorNode) return null
  if (anchorNode.nodeType === Node.TEXT_NODE) {
    return anchorOffset === 0 && isTokenChip(anchorNode.previousSibling)
      ? (anchorNode.previousSibling as HTMLElement)
      : null
  }
  const prev = anchorNode.childNodes[anchorOffset - 1]
  return isTokenChip(prev) ? prev : null
}

/** The variable chip immediately after a collapsed caret, or null. */
const tokenAfterCaret = (): HTMLElement | null => {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return null
  const { anchorNode, anchorOffset } = sel
  if (!anchorNode) return null
  if (anchorNode.nodeType === Node.TEXT_NODE) {
    return anchorOffset === (anchorNode.nodeValue || '').length &&
      isTokenChip(anchorNode.nextSibling)
      ? (anchorNode.nextSibling as HTMLElement)
      : null
  }
  const next = anchorNode.childNodes[anchorOffset]
  return isTokenChip(next) ? next : null
}

/** Removes a chip and drops the caret where it was. */
const removeChip = (chip: HTMLElement): void => {
  const parent = chip.parentNode
  const next = chip.nextSibling
  chip.remove()
  const sel = window.getSelection()
  if (!sel || !parent) return
  const range = document.createRange()
  if (next) {
    range.setStartBefore(next)
    range.collapse(true)
  } else {
    range.selectNodeContents(parent)
    range.collapse(false)
  }
  sel.removeAllRanges()
  sel.addRange(range)
}

/** Chip styling + a stronger selection highlight, scoped to the editable. */
const CHIP_STYLES = `
[data-editing-editable]::selection,[data-editing-editable] ::selection{background:#bfdbfe}
.ae-token{display:inline-flex;align-items:center;gap:1px;padding:0 3px 0 6px;margin:0 1px;border-radius:4px;background:#e0e7ff;color:#3730a3;font-size:.85em;line-height:1.5;white-space:nowrap;user-select:none;vertical-align:baseline}
.ae-token-label{pointer-events:none}
.ae-token-x{display:inline-flex;align-items:center;justify-content:center;width:13px;height:13px;border:none;border-radius:3px;background:transparent;color:#6366f1;font-size:12px;line-height:1;cursor:pointer;opacity:0;transition:opacity .1s}
.ae-token:hover .ae-token-x{opacity:1}
.ae-token-x:hover{background:#c7d2fe;color:#3730a3}
`

function TextElementView({ element, mode }: TextElementViewProps) {
  const isEditing =
    useEditorStore((s) => s.editingElementId === element.id) && mode === 'edit'
  const editableRef = useRef<HTMLDivElement>(null)
  // A loop paragraph's own tokens (item fields, index/ordinal, sequences) are
  // offered in their own sections, above the host catalog.
  const pickerExtraGroups = useMemo<VariableGroup[]>(
    () => loopVariableGroups(element),
    [element]
  )
  // Typing "{{" (or Ctrl+/) while editing opens the searchable variable picker.
  const picker = useInlineVariablePicker(editableRef, pickerExtraGroups)
  // Text that outgrows the page while being typed flows to the next page
  // immediately, instead of waiting for blur to commit.
  const typingFlow = useTypingFlow(editableRef, element, isEditing)

  useEffect(() => {
    const node = editableRef.current
    if (!isEditing || !node) return
    node.innerHTML = runsToEditableHtml(element.content.runs)
    node.focus()
    // Selection formatting should produce styled <span>s, not <font> tags.
    try {
      document.execCommand('styleWithCSS', false, 'true')
    } catch {
      /* older engines — tag-based output is handled by domToRuns too */
    }
    // Normally the caret goes to the end, like Word does when entering a
    // field. The exception is a page overflow that just moved the text the
    // user was typing into THIS element — then the caret follows it here, to
    // the position the store worked out.
    const { pendingCaret } = useEditorStore.getState()
    if (pendingCaret && pendingCaret.elementId === element.id) {
      useEditorStore.setState({ pendingCaret: null })
      placeCaretAt(node, pendingCaret.offset)
      return
    }

    const range = document.createRange()
    range.selectNodeContents(node)
    range.collapse(false)
    const selection = window.getSelection()
    if (selection) {
      selection.removeAllRanges()
      selection.addRange(range)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditing])

  const commit = () => {
    const node = editableRef.current
    const store = useEditorStore.getState()
    const runs: TextRun[] = node ? domToRuns(node) : element.content.runs
    const grownHeight = node
      ? Math.max(element.size.height, Math.ceil(node.scrollHeight))
      : element.size.height
    store.setEditing(null)
    if (
      JSON.stringify(runs) === JSON.stringify(element.content.runs) &&
      grownHeight === element.size.height
    )
      return
    store.updateElement(
      element.id,
      (el) => {
        const next = deepClone(el)
        if (
          next.type === 'text' ||
          next.type === 'heading' ||
          next.type === 'paragraph'
        ) {
          next.content.runs = runs
        }
        next.size.height = grownHeight
        return next
      },
      { reflow: true }
    )
  }

  const css: React.CSSProperties = {
    ...elementStyleToCss(element.style),
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    width: '100%',
    height: '100%'
  }

  if (isEditing) {
    return (
      // key forces a FRESH DOM node per mode. Reusing one div for edit and
      // display would leave the user-typed text nodes (which React doesn't
      // know about) in the DOM next to the rendered content.
      <>
        <style>{CHIP_STYLES}</style>
        <div
          key="editor"
          ref={editableRef}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label="Edit text"
          tabIndex={0}
          data-editing-editable="true"
          data-editing-id={element.id}
          className="cursor-text outline-none ring-1 ring-blue-400"
          style={{ ...css, overflow: 'visible' }}
          // Paste keeps the text and the variables, never the formatting:
          // without this the source's inline styles reach domToRuns on blur
          // and become permanent run marks.
          onPaste={handleTokenAwarePaste}
          onPointerDown={(e) => {
            e.stopPropagation()
            const target = e.target as HTMLElement
            // Clicking a chip's × removes the whole token; preventDefault keeps
            // focus/caret in the editable instead of the (contenteditable=false)
            // button.
            if (target.closest('.ae-token-x')) {
              e.preventDefault()
              const chip = target.closest('.ae-token')
              if (chip instanceof HTMLElement) removeChip(chip)
              return
            }
            // Clicking a chip body selects the whole chip, so the right panel
            // switches to its styling + change-variable controls.
            const chip = target.closest('.ae-token')
            if (chip instanceof HTMLElement) {
              e.preventDefault()
              editableRef.current?.focus()
              selectChip(chip)
            }
          }}
          onBlur={(e) => {
            // Clicking the picker or the selection styling panel steals focus
            // momentarily — don't commit / exit edit mode.
            if (
              e.relatedTarget instanceof HTMLElement &&
              e.relatedTarget.closest(
                '[data-variable-picker],[data-selection-panel]'
              )
            )
              return
            picker.close()
            commit()
          }}
          onInput={() => {
            picker.handleInput()
            typingFlow()
          }}
          onKeyDown={(e) => {
            e.stopPropagation()
            // Ctrl+/ while editing opens the variable picker. It simply types
            // "{{" so the normal trigger/filter flow takes over; the modal
            // then owns search + keyboard navigation.
            if (isVariablePickerShortcut(e)) {
              e.preventDefault()
              document.execCommand('insertText', false, '{{')
              picker.handleInput()
              return
            }
            // A variable chip deletes as one unit, not character by character.
            if (e.key === 'Backspace') {
              const chip = tokenBeforeCaret()
              if (chip) {
                e.preventDefault()
                removeChip(chip)
                return
              }
            }
            if (e.key === 'Delete') {
              const chip = tokenAfterCaret()
              if (chip) {
                e.preventDefault()
                removeChip(chip)
                return
              }
            }
            if (e.key === 'Escape') (e.target as HTMLElement).blur()
          }}
        />
        <InlineVariablePicker picker={picker} />
      </>
    )
  }

  const elementHighlight = element.style.highlightColor
  const repeat = activeRepeat(element)

  // Preview + repeat: expand the template once per sample collection item —
  // item fields, sequences and index/ordinal resolve per iteration.
  if (mode === 'preview' && repeat) {
    const count = repeatSampleCount(repeat)
    return (
      // height:auto — the expanded repetitions decide how tall this is, and
      // usePreviewFlow pushes the elements below it down by the difference.
      <div
        key="display"
        style={{ ...css, height: 'auto', overflow: 'visible' }}
      >
        {Array.from({ length: count }, (_v, i) => i).map((i) => (
          <React.Fragment key={i}>
            {element.content.runs.map((run, runIndex) => (
              <span
                // eslint-disable-next-line react/no-array-index-key
                key={runIndex}
                style={{
                  backgroundColor: elementHighlight,
                  ...marksToCss(run.marks)
                }}
              >
                {resolveRepeatText(repeat, run.text, i)}
              </span>
            ))}
            {i < count - 1 ? repeat.separator || '\n' : ''}
          </React.Fragment>
        ))}
      </div>
    )
  }

  const repeatCollection = repeat ? findCollection(repeat.collection) : null
  // Repeat toggled on but never bound to a data path: it silently does NOT
  // repeat (here, in Preview or in the export), so flag it on the canvas.
  const repeatUnbound =
    mode === 'edit' && !!element.repeat?.enabled && !element.repeat.collection

  return (
    <div
      key="display"
      // The box the text flows in — useTextFlow measures THIS node, not the
      // positioned wrapper, whose height is the authored one and so can never
      // show an overflow.
      {...{ [FLOW_ATTR]: element.id }}
      style={{
        ...css,
        overflow: 'hidden',
        position: repeat || repeatUnbound ? 'relative' : undefined
      }}
    >
      {repeat && (
        <span className="pointer-events-none absolute -top-4 left-0 flex items-center gap-1 rounded-t bg-indigo-500 px-1.5 py-px text-[9px] font-medium text-white">
          <MdRepeat size={10} />
          repeats ·{' '}
          {repeatCollection ? repeatCollection.label : repeat.collection}
        </span>
      )}
      {repeatUnbound && (
        <span className="pointer-events-none absolute -top-4 left-0 flex items-center gap-1 rounded-t bg-red-500 px-1.5 py-px text-[9px] font-medium text-white">
          <MdRepeat size={10} />
          repeat needs a data path
        </span>
      )}
      {element.content.runs.map((run, runIndex) => {
        const runCss = marksToCss(run.marks)
        if (mode === 'preview') {
          return (
            // eslint-disable-next-line react/no-array-index-key
            <span
              key={runIndex}
              style={{
                backgroundColor: elementHighlight,
                ...runCss
              }}
            >
              {resolveTextWithSamples(run.text)}
            </span>
          )
        }
        return splitIntoChunks(run.text).map((chunk, chunkIndex) =>
          chunk.kind === 'token' ? (
            <span
              // eslint-disable-next-line react/no-array-index-key
              key={`${runIndex}-${chunkIndex}`}
              className="rounded-sm bg-indigo-100 px-0.5 text-indigo-800"
              style={runCss}
              title={chunk.path}
            >
              {chunk.value}
            </span>
          ) : (
            <span
              // eslint-disable-next-line react/no-array-index-key
              key={`${runIndex}-${chunkIndex}`}
              style={{
                backgroundColor: elementHighlight,
                ...runCss
              }}
            >
              {chunk.value}
            </span>
          )
        )
      })}
    </div>
  )
}

export default TextElementView
