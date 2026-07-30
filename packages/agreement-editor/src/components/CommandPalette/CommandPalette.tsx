/**
 * Notion-style slash command palette. Opened with "/" (when not typing) or
 * Ctrl+/ anywhere. Fuzzy-searches the element registry and inserts the
 * chosen element on the active page at the next free spot.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react'

import clsx from 'clsx'
import { MdSearch } from 'react-icons/md'

import {
  ElementDefinition,
  searchElementDefinitions
} from '../../models/elementRegistry'
import { useEditorStore } from '../../store/editorStore'
import { getNextInsertY } from '../../utils/templateUtils'

/** Inserts a registry entry on the active page (shared with Sidebar). */
export const insertDefinition = (def: ElementDefinition): void => {
  const store = useEditorStore.getState()
  if (def.isPageBreak) {
    store.addPageAfter(store.activePageId)
    return
  }
  if (!def.create) return
  const element = def.create()
  const page = store.template.pages.find((p) => p.id === store.activePageId)
  element.position = { x: 0, y: page ? getNextInsertY(page) : 0 }
  store.addElement('page', store.activePageId, element)
}

function CommandPalette() {
  const open = useEditorStore((s) => s.commandPaletteOpen)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const results = useMemo(() => searchElementDefinitions(query), [query])

  useEffect(() => {
    if (open) {
      setQuery('')
      setActiveIndex(0)
      // Focus after the portal mounts.
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  // Keep the active row scrolled into view during keyboard navigation.
  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const row = list.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)
    row?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  if (!open) return null

  const close = () => useEditorStore.getState().setCommandPaletteOpen(false)

  const choose = (def: ElementDefinition) => {
    insertDefinition(def)
    close()
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((i) => Math.min(results.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (results[activeIndex]) choose(results[activeIndex])
    }
  }

  // Group consecutive results by category for section headers.
  let lastCategory = ''

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-24">
      <button
        type="button"
        aria-label="Close palette"
        tabIndex={-1}
        className="absolute inset-0 cursor-default bg-black/20"
        onMouseDown={close}
      />
      <div
        className="relative w-[420px] overflow-hidden rounded-lg border border-gray-200 bg-white shadow-2xl"
        role="dialog"
        aria-label="Insert element"
      >
        <div className="flex items-center gap-2 border-b border-gray-100 px-3">
          <MdSearch className="text-gray-400" size={16} />
          <input
            ref={inputRef}
            className="h-10 w-full bg-transparent text-sm text-gray-800 placeholder-gray-400 focus:outline-none"
            placeholder="Search elements… (paragraph, table, signature…)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
          />
          <kbd className="rounded border border-gray-200 bg-gray-50 px-1 text-[10px] text-gray-400">
            esc
          </kbd>
        </div>

        <div ref={listRef} className="max-h-80 overflow-y-auto py-1">
          {results.length === 0 && (
            <div className="px-3 py-6 text-center text-xs text-gray-400">
              No elements match “{query}”
            </div>
          )}
          {results.map((def, index) => {
            const header = def.category !== lastCategory ? def.category : null
            lastCategory = def.category
            const Icon = def.icon
            return (
              <React.Fragment key={def.id}>
                {header && (
                  <div className="px-3 pb-0.5 pt-2 text-[10px] font-semibold uppercase tracking-wide text-gray-400">
                    {header}
                  </div>
                )}
                <button
                  type="button"
                  data-index={index}
                  className={clsx(
                    'flex w-full items-center gap-2.5 px-3 py-1.5 text-left',
                    index === activeIndex ? 'bg-blue-50' : 'hover:bg-gray-50'
                  )}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => choose(def)}
                >
                  <span className="flex h-7 w-7 flex-none items-center justify-center rounded border border-gray-200 bg-white text-gray-500">
                    <Icon size={15} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-medium text-gray-800">
                      {def.label}
                    </span>
                    <span className="block truncate text-[10px] text-gray-400">
                      {def.description}
                    </span>
                  </span>
                </button>
              </React.Fragment>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export default CommandPalette
