/**
 * Maps a template element to its visual component. This is the ONLY place
 * that knows every element type — adding a new type means one factory branch,
 * one view component and one case here.
 */
import React from 'react'

import ImageElementView from './ImageElementView'
import SignatureElementView from './SignatureElementView'
import TableElementView from './TableElementView'
import TextElementView from './TextElementView'
import VariableElementView from './VariableElementView'
import { RenderMode } from '../../types/editor.types'
import { AgreementElement } from '../../types/template.types'

export interface ElementViewProps<
  T extends AgreementElement = AgreementElement
> {
  element: T
  mode: RenderMode
}

function ElementRenderer({ element, mode }: ElementViewProps) {
  switch (element.type) {
    case 'text':
    case 'heading':
    case 'paragraph':
      return <TextElementView element={element} mode={mode} />
    case 'variable':
      return <VariableElementView element={element} mode={mode} />
    case 'image':
      return <ImageElementView element={element} mode={mode} />
    case 'table':
      return <TableElementView element={element} mode={mode} />
    case 'signature':
      return <SignatureElementView element={element} mode={mode} />
    default:
      return null
  }
}

export default ElementRenderer
