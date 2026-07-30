/**
 * Collapsible section for the left panel. A clickable header toggles the body
 * open/closed (chevron rotates), with an optional item-count badge. Open state
 * is in-memory only — the editor keeps no built-in side effects.
 */
import React, { useState } from 'react'

import clsx from 'clsx'
import { MdChevronRight } from 'react-icons/md'

interface SidebarSectionProps {
  title: string
  /** Optional count shown as a badge on the right of the header. */
  count?: number
  defaultOpen?: boolean
  children: React.ReactNode
}

function SidebarSection({
  title,
  count,
  defaultOpen = true,
  children
}: SidebarSectionProps) {
  const [open, setOpen] = useState(defaultOpen)

  return (
    <div className="border-b border-gray-100 last:border-b-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-1 px-1.5 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500 hover:text-gray-700"
      >
        <MdChevronRight
          size={14}
          className={clsx(
            'shrink-0 text-gray-400 transition-transform',
            open && 'rotate-90'
          )}
        />
        <span className="flex-1 text-left">{title}</span>
        {typeof count === 'number' && (
          <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[9px] font-medium text-gray-400">
            {count}
          </span>
        )}
      </button>
      {open && <div className="px-1 pb-3">{children}</div>}
    </div>
  )
}

export default SidebarSection
