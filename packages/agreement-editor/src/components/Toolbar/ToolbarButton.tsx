import React from 'react'

import clsx from 'clsx'
import { IconType } from 'react-icons'

interface ToolbarButtonProps {
  icon: IconType
  label: string
  onClick: () => void
  active?: boolean
  disabled?: boolean
  /**
   * Formatting buttons must not steal focus: taking it would collapse the
   * text selection in the contentEditable, so the command would have nothing
   * to format. preventDefault on mousedown keeps the selection; click fires
   * regardless.
   */
  preserveFocus?: boolean
}

function ToolbarButton({
  icon: Icon,
  label,
  onClick,
  active,
  disabled,
  preserveFocus
}: ToolbarButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onMouseDown={preserveFocus ? (e) => e.preventDefault() : undefined}
      onClick={onClick}
      className={clsx(
        'flex h-7 w-7 items-center justify-center rounded transition-colors',
        active
          ? 'bg-blue-100 text-blue-700'
          : 'text-gray-600 hover:bg-gray-100',
        disabled && 'cursor-not-allowed opacity-35 hover:bg-transparent'
      )}
    >
      <Icon size={17} />
    </button>
  )
}

export default ToolbarButton
