import React from 'react'

import { ColorField, NumberField, SelectField } from './fields'
import Section from './Section'
import { FONT_FAMILIES, FONT_SIZES } from '../../models/constants'
import { useEditorStore } from '../../store/editorStore'
import { AgreementElement, TextAlign } from '../../types/template.types'

function TypographySection({ element }: { element: AgreementElement }) {
  const apply = useEditorStore((s) => s.updateSelectedStyle)
  const { style } = element

  return (
    <Section title="Typography">
      <SelectField
        label="Font"
        value={style.fontFamily || 'Arial'}
        onChange={(v) => apply({ fontFamily: v })}
        options={FONT_FAMILIES.map((f) => ({ value: f, label: f }))}
      />
      <SelectField
        label="Size"
        value={String(style.fontSize || 14)}
        onChange={(v) => apply({ fontSize: Number(v) })}
        options={FONT_SIZES.map((s) => ({
          value: String(s),
          label: `${s} px`
        }))}
      />
      <NumberField
        label="Line height"
        value={style.lineHeight || 1.4}
        min={0.8}
        max={4}
        step={0.1}
        onChange={(v) => apply({ lineHeight: v })}
      />
      <SelectField
        label="Align"
        value={style.textAlign || 'left'}
        onChange={(v) => apply({ textAlign: v as TextAlign })}
        options={['left', 'center', 'right', 'justify'].map((a) => ({
          value: a,
          label: a
        }))}
      />
      <ColorField
        label="Colour"
        value={style.color}
        onChange={(c) => apply({ color: c })}
      />
      <ColorField
        label="Highlight"
        value={style.highlightColor}
        allowNone
        onChange={(c) => apply({ highlightColor: c })}
      />
    </Section>
  )
}

export default TypographySection
