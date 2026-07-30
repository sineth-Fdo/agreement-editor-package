import React from 'react'

import { ColorField, NumberField, SelectField } from './fields'
import Section from './Section'
import { useEditorStore } from '../../store/editorStore'
import { AgreementElement, BorderStyle } from '../../types/template.types'

function AppearanceSection({ element }: { element: AgreementElement }) {
  const apply = useEditorStore((s) => s.updateSelectedStyle)
  const { style } = element

  return (
    <Section title="Appearance">
      <ColorField
        label="Background"
        value={style.backgroundColor}
        allowNone
        onChange={(c) => apply({ backgroundColor: c })}
      />
      <NumberField
        label="Padding"
        value={style.padding || 0}
        min={0}
        onChange={(v) => apply({ padding: v })}
      />
      <NumberField
        label="Margin"
        value={style.margin || 0}
        min={0}
        onChange={(v) => apply({ margin: v })}
      />
      <SelectField
        label="Border"
        value={style.borderStyle || 'none'}
        onChange={(v) => apply({ borderStyle: v as BorderStyle })}
        options={['none', 'solid', 'dashed', 'dotted'].map((s) => ({
          value: s,
          label: s
        }))}
      />
      {style.borderStyle && style.borderStyle !== 'none' && (
        <>
          <NumberField
            label="Border width"
            value={style.borderWidth || 1}
            min={0}
            max={10}
            onChange={(v) => apply({ borderWidth: v })}
          />
          <ColorField
            label="Border colour"
            value={style.borderColor}
            onChange={(c) => apply({ borderColor: c })}
          />
          <NumberField
            label="Radius"
            value={style.borderRadius || 0}
            min={0}
            onChange={(v) => apply({ borderRadius: v })}
          />
        </>
      )}
      <NumberField
        label="Opacity"
        value={style.opacity === undefined ? 1 : style.opacity}
        min={0}
        max={1}
        step={0.05}
        onChange={(v) => apply({ opacity: v })}
      />
      <NumberField
        label="Rotation °"
        value={style.rotation || 0}
        min={-180}
        max={180}
        onChange={(v) => apply({ rotation: v })}
      />
    </Section>
  )
}

export default AppearanceSection
