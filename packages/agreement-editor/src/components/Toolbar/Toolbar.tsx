/**
 * Word-style command bar. Formatting commands write to the selected
 * element's persisted `style` (there is no transient formatting state —
 * the template JSON is always the single source of truth).
 */
import React, { useRef } from 'react'

import {
  MdFormatAlignCenter,
  MdFormatAlignJustify,
  MdFormatAlignLeft,
  MdFormatAlignRight,
  MdFormatBold,
  MdFormatColorText,
  MdFormatItalic,
  MdFormatUnderlined,
  MdHighlight,
  MdImage,
  MdKeyboardCommandKey,
  MdNoteAdd,
  MdOutlineFileDownload,
  MdOutlineFileUpload,
  MdRedo,
  MdSave,
  MdTableChart,
  MdUndo,
  MdVerticalAlignBottom,
  MdVerticalAlignTop,
  MdVisibility
} from 'react-icons/md'

import ColorPickerButton from './ColorPickerButton'
import ToolbarButton from './ToolbarButton'
import ToolbarSelect from './ToolbarSelect'
import ZoomControl from './ZoomControl'
import { FONT_FAMILIES, FONT_SIZES } from '../../models/constants'
import { createElement } from '../../models/elementFactory'
import { useEditorStore, useSelectedElement } from '../../store/editorStore'
import {
  ElementStyle,
  ElementType,
  TextAlign
} from '../../types/template.types'
import {
  importHtmlToTemplate,
  importTemplateJson
} from '../../utils/importTemplate'
import { getNextInsertY } from '../../utils/templateUtils'

function Divider() {
  return <div className="mx-1 h-5 w-px bg-gray-200" />
}

const TEXTUAL = ['text', 'heading', 'paragraph', 'variable', 'table']

/** Which document-level actions the host application wants in the toolbar. */
export interface ToolbarFeatures {
  newTemplate: boolean
  save: boolean
  exportHtml: boolean
  preview: boolean
  /** Import a saved template JSON or convert an existing HTML file. */
  importTemplate?: boolean
}

interface ToolbarProps {
  onSave: () => void
  onExport: () => void
  onNew: () => void
  features: ToolbarFeatures
}

function Toolbar({ onSave, onExport, onNew, features }: ToolbarProps) {
  const importInputRef = useRef<HTMLInputElement>(null)
  const templateName = useEditorStore((s) => s.template.name)
  const headerEnabled = useEditorStore((s) => s.template.header.enabled)
  const footerEnabled = useEditorStore((s) => s.template.footer.enabled)
  const canUndo = useEditorStore((s) => s.past.length > 0)
  const canRedo = useEditorStore((s) => s.future.length > 0)
  const selected = useSelectedElement()

  const style = selected ? selected.style : null
  const canFormatText = !!selected && TEXTUAL.indexOf(selected.type) !== -1
  /** A text element is in inline edit mode -> format the SELECTION, not the element. */
  const isTextEditing = useEditorStore((s) => s.editingElementId !== null)
  const apply = (patch: Partial<ElementStyle>) =>
    useEditorStore.getState().updateSelectedStyle(patch)

  /**
   * While editing, character commands go to the browser selection via
   * execCommand (runs are serialised back on blur — see TextElementView);
   * otherwise they style the whole selected element as before.
   */
  const execSelection = (command: string, value?: string) => {
    document.execCommand('styleWithCSS', false, 'true')
    document.execCommand(command, false, value)
  }

  const toggleMark = (command: string, patch: Partial<ElementStyle>) => {
    if (isTextEditing) execSelection(command)
    else apply(patch)
  }

  const insertOnActivePage = (type: ElementType) => {
    const store = useEditorStore.getState()
    const element = createElement(type)
    const page = store.template.pages.find((p) => p.id === store.activePageId)
    element.position = { x: 0, y: page ? getNextInsertY(page) : 0 }
    store.addElement('page', store.activePageId, element)
  }

  /** Import: template JSON re-opens exactly; HTML is converted best-effort. */
  const handleImportFile = (file: File) => {
    const reader = new FileReader()
    reader.onload = () => {
      const text = String(reader.result || '')
      const isHtml =
        /\.html?$/i.test(file.name) || text.trimStart().startsWith('<')
      const template = isHtml
        ? importHtmlToTemplate(text)
        : importTemplateJson(text)
      if (!template) {
        // eslint-disable-next-line no-alert
        window.alert('Could not read that file as a template.')
        return
      }
      useEditorStore.getState().loadTemplate(template)
    }
    reader.readAsText(file)
  }

  const alignButtons: {
    align: TextAlign
    icon: typeof MdFormatAlignLeft
    label: string
  }[] = [
    { align: 'left', icon: MdFormatAlignLeft, label: 'Align left' },
    { align: 'center', icon: MdFormatAlignCenter, label: 'Align center' },
    { align: 'right', icon: MdFormatAlignRight, label: 'Align right' },
    { align: 'justify', icon: MdFormatAlignJustify, label: 'Justify' }
  ]

  return (
    <div className="flex flex-wrap items-center gap-0.5 border-b border-gray-200 bg-white px-2 py-1">
      <input
        value={templateName}
        onChange={(e) =>
          useEditorStore.getState().setTemplateName(e.target.value)
        }
        className="mr-1 h-7 w-44 rounded border border-transparent bg-transparent px-1.5 text-sm font-medium text-gray-800 hover:border-gray-200 focus:border-blue-400 focus:outline-none"
        aria-label="Template name"
      />
      {features.newTemplate && (
        <ToolbarButton icon={MdNoteAdd} label="New template" onClick={onNew} />
      )}
      {features.importTemplate !== false && (
        <>
          <ToolbarButton
            icon={MdOutlineFileUpload}
            label="Import template JSON or HTML"
            onClick={() => importInputRef.current?.click()}
          />
          <input
            ref={importInputRef}
            type="file"
            accept=".json,.html,.htm,application/json,text/html"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files && e.target.files[0]
              e.target.value = ''
              if (file) handleImportFile(file)
            }}
          />
        </>
      )}
      {features.save && (
        <ToolbarButton icon={MdSave} label="Save (Ctrl+S)" onClick={onSave} />
      )}
      {features.exportHtml && (
        <ToolbarButton
          icon={MdOutlineFileDownload}
          label="Export agreement.html + agreement.json"
          onClick={onExport}
        />
      )}
      <ToolbarButton
        icon={MdKeyboardCommandKey}
        label="Insert element… ( / or Ctrl+/ )"
        onClick={() => useEditorStore.getState().setCommandPaletteOpen(true)}
      />
      {features.preview && (
        <ToolbarButton
          icon={MdVisibility}
          label="Preview with sample data"
          onClick={() => useEditorStore.getState().setPreviewOpen(true)}
        />
      )}
      <Divider />

      <ToolbarButton
        icon={MdUndo}
        label="Undo (Ctrl+Z)"
        disabled={!canUndo}
        onClick={() => useEditorStore.getState().undo()}
      />
      <ToolbarButton
        icon={MdRedo}
        label="Redo (Ctrl+Y)"
        disabled={!canRedo}
        onClick={() => useEditorStore.getState().redo()}
      />
      <Divider />

      <ZoomControl />
      <Divider />

      <ToolbarSelect
        title="Font family"
        width={120}
        disabled={!canFormatText}
        value={(style && style.fontFamily) || 'Arial'}
        onChange={(v) => apply({ fontFamily: v })}
        options={FONT_FAMILIES.map((f) => ({ value: f, label: f }))}
      />
      <ToolbarSelect
        title="Font size"
        width={56}
        disabled={!canFormatText}
        value={String((style && style.fontSize) || 14)}
        onChange={(v) => apply({ fontSize: Number(v) })}
        options={FONT_SIZES.map((s) => ({
          value: String(s),
          label: String(s)
        }))}
      />
      <Divider />

      <ToolbarButton
        icon={MdFormatBold}
        label="Bold (whole element, or selection while editing)"
        disabled={!canFormatText}
        active={!isTextEditing && !!style && style.fontWeight === 'bold'}
        preserveFocus
        onClick={() =>
          toggleMark('bold', {
            fontWeight: style && style.fontWeight === 'bold' ? 'normal' : 'bold'
          })
        }
      />
      <ToolbarButton
        icon={MdFormatItalic}
        label="Italic (whole element, or selection while editing)"
        disabled={!canFormatText}
        active={!isTextEditing && !!style && style.fontStyle === 'italic'}
        preserveFocus
        onClick={() =>
          toggleMark('italic', {
            fontStyle:
              style && style.fontStyle === 'italic' ? 'normal' : 'italic'
          })
        }
      />
      <ToolbarButton
        icon={MdFormatUnderlined}
        label="Underline (whole element, or selection while editing)"
        disabled={!canFormatText}
        active={
          !isTextEditing && !!style && style.textDecoration === 'underline'
        }
        preserveFocus
        onClick={() =>
          toggleMark('underline', {
            textDecoration:
              style && style.textDecoration === 'underline'
                ? 'none'
                : 'underline'
          })
        }
      />
      <ColorPickerButton
        icon={MdFormatColorText}
        label="Text colour"
        disabled={!canFormatText}
        preserveFocus
        value={style ? style.color : undefined}
        onChange={(c) => {
          if (isTextEditing) execSelection('foreColor', c || '#111827')
          else apply({ color: c })
        }}
      />
      <ColorPickerButton
        icon={MdHighlight}
        label="Highlight"
        disabled={!canFormatText}
        allowNone
        preserveFocus
        value={style ? style.highlightColor : undefined}
        onChange={(c) => {
          if (isTextEditing) execSelection('hiliteColor', c || 'transparent')
          else apply({ highlightColor: c })
        }}
      />
      <Divider />

      {alignButtons.map(({ align, icon, label }) => (
        <ToolbarButton
          key={align}
          icon={icon}
          label={label}
          disabled={!canFormatText}
          active={!!style && style.textAlign === align}
          onClick={() => apply({ textAlign: align })}
        />
      ))}
      <Divider />

      <ToolbarButton
        icon={MdImage}
        label="Insert image"
        onClick={() => insertOnActivePage('image')}
      />
      <ToolbarButton
        icon={MdTableChart}
        label="Insert table"
        onClick={() => insertOnActivePage('table')}
      />
      <Divider />

      <ToolbarButton
        icon={MdVerticalAlignTop}
        label={headerEnabled ? 'Hide header' : 'Show header'}
        active={headerEnabled}
        onClick={() =>
          useEditorStore.getState().mutateTemplate((d) => {
            d.header.enabled = !d.header.enabled
          })
        }
      />
      <ToolbarButton
        icon={MdVerticalAlignBottom}
        label={footerEnabled ? 'Hide footer' : 'Show footer'}
        active={footerEnabled}
        onClick={() =>
          useEditorStore.getState().mutateTemplate((d) => {
            d.footer.enabled = !d.footer.enabled
          })
        }
      />
    </div>
  )
}

export default Toolbar
