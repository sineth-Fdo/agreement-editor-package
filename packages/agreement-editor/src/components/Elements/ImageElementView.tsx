/**
 * Image / logo element. The editor embeds uploads as data-URLs for instant
 * feedback; swapping to an asset-service URL at save time only changes
 * `content.src`, nothing in the UI.
 */
import React from 'react'

import { MdImage } from 'react-icons/md'

import { useEditorStore } from '../../store/editorStore'
import { RenderMode } from '../../types/editor.types'
import { ImageElement } from '../../types/template.types'
import { deepClone } from '../../utils/deepClone'
import { elementStyleToCss } from '../../utils/styleUtils'

interface ImageElementViewProps {
  element: ImageElement
  mode: RenderMode
}

export const readImageFile = (
  file: File,
  onDone: (dataUrl: string) => void
): void => {
  const reader = new FileReader()
  reader.onload = () => {
    if (typeof reader.result === 'string') onDone(reader.result)
  }
  reader.readAsDataURL(file)
}

function ImageElementView({ element, mode }: ImageElementViewProps) {
  const css = elementStyleToCss(element.style)

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files && e.target.files[0]
    if (!file) return
    readImageFile(file, (dataUrl) => {
      useEditorStore.getState().updateElement(element.id, (el) => {
        const next = deepClone(el)
        if (next.type === 'image') next.content.src = dataUrl
        return next
      })
    })
  }

  if (element.content.src) {
    return (
      // Data-URL / arbitrary-host template assets — next/image gives no benefit here.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={element.content.src}
        alt={element.content.alt}
        draggable={false}
        className="h-full w-full"
        style={{ ...css, objectFit: element.content.objectFit }}
      />
    )
  }

  if (mode === 'preview') {
    return <div className="h-full w-full" style={css} />
  }

  return (
    <div
      className="flex h-full w-full flex-col items-center justify-center gap-1 border border-dashed border-gray-300 bg-gray-50 text-gray-400"
      style={css}
    >
      <MdImage size={22} />
      <label
        className="cursor-pointer rounded border border-gray-300 bg-white px-2 py-0.5 text-[11px] text-gray-600 hover:bg-gray-100"
        onPointerDown={(e) => e.stopPropagation()}
      >
        Upload image
        <input
          type="file"
          accept="image/*"
          className="hidden"
          onChange={onFileChange}
        />
      </label>
    </div>
  )
}

export default ImageElementView
