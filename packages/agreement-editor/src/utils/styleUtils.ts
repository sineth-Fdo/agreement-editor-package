import { CSSProperties } from 'react'

import { ElementStyle } from '../types/template.types'

/**
 * Single mapping from the persisted ElementStyle JSON to CSS. The future
 * print renderer implements the same mapping, guaranteeing WYSIWYG.
 */
export const elementStyleToCss = (style: ElementStyle): CSSProperties => ({
  fontFamily: style.fontFamily,
  fontSize: style.fontSize,
  fontWeight: style.fontWeight,
  fontStyle: style.fontStyle,
  textDecoration: style.textDecoration,
  color: style.color,
  backgroundColor: style.backgroundColor,
  textAlign: style.textAlign,
  lineHeight: style.lineHeight,
  padding: style.padding,
  borderWidth: style.borderWidth,
  borderStyle: style.borderStyle === 'none' ? undefined : style.borderStyle,
  borderColor: style.borderColor,
  borderRadius: style.borderRadius,
  opacity: style.opacity,
  transform: style.rotation ? `rotate(${style.rotation}deg)` : undefined
})
