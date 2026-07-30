/**
 * Collapsible properties section. The header toggles the body open/closed
 * (chevron rotates); open state is in-memory only. API stays a simple
 * `title` + `children`, with an optional `defaultOpen` for sections that
 * should start collapsed.
 */
import React, { useState } from 'react'

import clsx from 'clsx'
import { MdChevronRight } from 'react-icons/md'

interface SectionProps {
  title: string
  defaultOpen?: boolean
  children: React.ReactNode
}

function Section({ title, defaultOpen = true, children }: SectionProps) {
  const [open, setOpen] = useState(defaultOpen)

  return (
    <div className="border-b border-gray-100">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-1 px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wide text-gray-400 hover:text-gray-600"
      >
        <MdChevronRight
          size={14}
          className={clsx('shrink-0 transition-transform', open && 'rotate-90')}
        />
        <span className="flex-1 text-left">{title}</span>
      </button>
      {open && (
        <div className="flex flex-col gap-1.5 px-3 pb-3">{children}</div>
      )}
    </div>
  )
}

export default Section
