/**
 * Left panel with two tabs:
 *  - Elements: the draggable element palette (from the element registry).
 *  - Variables: author-defined variables (create / edit / remove). This is the
 *    single place custom variables live; inserting one into text is still done
 *    with the inline picker ("{{" or Ctrl+/).
 */
import React, { useState } from 'react'

import clsx from 'clsx'

import PaletteItem from './PaletteItem'
import SidebarSection from './SidebarSection'
import VariableManager from './VariableManager'
import {
  ElementCategory,
  getElementDefinitions
} from '../../models/elementRegistry'
import { insertDefinition } from '../CommandPalette/CommandPalette'

const CATEGORY_ORDER: ElementCategory[] = ['Basic', 'Layout']

function Sidebar({ width }: { width?: number }) {
  const [tab, setTab] = useState<'elements' | 'variables'>('elements')
  const definitions = getElementDefinitions()

  return (
    <aside
      style={{ width }}
      className="flex w-52 flex-none flex-col overflow-x-hidden border-r border-gray-200 bg-white"
    >
      <div className="flex border-b border-gray-200">
        {(['elements', 'variables'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={clsx(
              'flex-1 py-2 text-xs font-medium capitalize',
              tab === t
                ? 'border-b-2 border-blue-500 text-blue-600'
                : 'text-gray-500 hover:text-gray-700'
            )}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'elements' ? (
          <div className="px-2 py-2">
            <p className="mb-2 rounded bg-gray-50 px-2 py-1 text-[10px] leading-snug text-gray-400">
              Tip: press <kbd className="font-sans font-medium">/</kbd> for the
              search palette, or{' '}
              <kbd className="font-sans font-medium">Ctrl</kbd>+
              <kbd className="font-sans font-medium">/</kbd> inside text to
              insert a variable
            </p>
            {CATEGORY_ORDER.map((category) => {
              const entries = definitions.filter((d) => d.category === category)
              if (entries.length === 0) return null
              return (
                <SidebarSection
                  key={category}
                  title={category}
                  count={entries.length}
                >
                  <div className="grid grid-cols-2 gap-1.5">
                    {entries.map((def) => (
                      <PaletteItem
                        key={def.id}
                        icon={def.icon}
                        label={def.label}
                        payload={{
                          kind: 'palette-element',
                          presetId: def.id,
                          elementType: def.isPageBreak ? 'pageBreak' : undefined
                        }}
                        onClick={() => insertDefinition(def)}
                      />
                    ))}
                  </div>
                </SidebarSection>
              )
            })}
          </div>
        ) : (
          <VariableManager />
        )}
      </div>
    </aside>
  )
}

export default Sidebar
