/**
 * Properties of the line selected in the Template Builder.
 *
 * One case per row kind, using the same field primitives as the main
 * properties panel so the builder looks and behaves like the rest of the
 * editor. Slot-based kinds (`field`, `inline`, `rule`, …) appear here too:
 * duplicating a built-in as a starting point brings them along, and they must
 * stay editable rather than becoming read-only fossils.
 */
import React from 'react'

import { ColorField, NumberField, SelectField, TextField, ToggleField } from './fields'
import { SignatureRow } from '../../models/signatureTemplates'
import {
  SignatureField,
  SignatureTextStyle,
  TextAlign
} from '../../types/template.types'
import { rowLabel } from '../../utils/signatureBuilder'

interface Props {
  row: SignatureRow
  onPatch: (patch: Partial<SignatureRow>) => void
}

const FIELD_OPTIONS: { value: SignatureField; label: string }[] = [
  { value: 'name', label: 'Name' },
  { value: 'role', label: 'Role' },
  { value: 'title', label: 'Title' },
  { value: 'date', label: 'Date' },
  { value: 'signature', label: 'Signature' }
]

const ALIGN_OPTIONS = [
  { value: 'left', label: 'Left' },
  { value: 'center', label: 'Center' },
  { value: 'right', label: 'Right' },
  { value: 'justify', label: 'Justify' }
]

const CASE_OPTIONS = [
  { value: '', label: 'As written' },
  { value: 'uppercase', label: 'UPPERCASE' },
  { value: 'lowercase', label: 'lowercase' },
  { value: 'capitalize', label: 'Capitalise Each Word' }
]

const FONT_OPTIONS = [
  { value: '', label: 'Inherit' },
  { value: 'Arial, sans-serif', label: 'Arial' },
  { value: 'Georgia, serif', label: 'Georgia' },
  { value: '"Times New Roman", serif', label: 'Times New Roman' },
  { value: '"Courier New", monospace', label: 'Courier New' }
]

function SignatureRowInspector({ row, onPatch }: Props) {
  if (row.kind === 'text') {
    const style = row.style ?? {}
    // Undefined stays undefined: an unset property inherits the signature
    // element's own typography instead of freezing a value into the template.
    const patchStyle = (patch: Partial<typeof style>) =>
      onPatch({ style: { ...style, ...patch } })

    return (
      <>
        <ToggleField
          label="Bold"
          checked={!!style.bold}
          onChange={(v) => patchStyle({ bold: v || undefined })}
        />
        <ToggleField
          label="Italic"
          checked={!!style.italic}
          onChange={(v) => patchStyle({ italic: v || undefined })}
        />
        <ToggleField
          label="Underline"
          checked={!!style.underline}
          onChange={(v) => patchStyle({ underline: v || undefined })}
        />
        <SelectField
          label="Font"
          value={style.fontFamily ?? ''}
          options={FONT_OPTIONS}
          onChange={(v) => patchStyle({ fontFamily: v || undefined })}
        />
        <NumberField
          label="Size"
          value={style.fontSize ?? 13}
          min={6}
          max={72}
          onChange={(v) => patchStyle({ fontSize: v })}
        />
        <ColorField
          label="Colour"
          value={style.color}
          allowNone
          onChange={(v) => patchStyle({ color: v })}
        />
        <SelectField
          label="Align"
          value={style.align ?? ''}
          options={[{ value: '', label: 'Inherit' }, ...ALIGN_OPTIONS]}
          onChange={(v) => patchStyle({ align: (v || undefined) as TextAlign })}
        />
        {/* Applies to the resolved value of any variable on this line too, so
            "{{signer.name}}" can print as JOHN SMITH without the stored data
            changing. */}
        <SelectField
          label="Case"
          value={style.textTransform ?? ''}
          options={CASE_OPTIONS}
          onChange={(v) =>
            patchStyle({
              textTransform: (v || undefined) as SignatureTextStyle['textTransform']
            })
          }
        />
        <NumberField
          label="Line height"
          value={style.lineHeight ?? 1.35}
          min={0.8}
          max={3}
          step={0.05}
          onChange={(v) => patchStyle({ lineHeight: v })}
        />
        <NumberField
          label="Letter sp."
          value={style.letterSpacing ?? 0}
          min={-2}
          max={12}
          step={0.5}
          onChange={(v) => patchStyle({ letterSpacing: v || undefined })}
        />
        <NumberField
          label="Space above"
          value={style.spaceAbove ?? 0}
          min={0}
          max={120}
          onChange={(v) => patchStyle({ spaceAbove: v || undefined })}
        />
        <NumberField
          label="Space below"
          value={style.spaceBelow ?? 0}
          min={0}
          max={120}
          onChange={(v) => patchStyle({ spaceBelow: v || undefined })}
        />
      </>
    )
  }

  if (row.kind === 'divider') {
    return (
      <>
        <SelectField
          label="Style"
          value={row.line ?? 'solid'}
          options={[
            { value: 'solid', label: 'Solid ──────' },
            { value: 'dashed', label: 'Dashed - - - -' },
            { value: 'dotted', label: 'Dotted ·······' },
            { value: 'double', label: 'Double ══════' }
          ]}
          onChange={(v) =>
            onPatch({ line: v as NonNullable<typeof row.line> })
          }
        />
        <NumberField
          label="Thickness"
          value={row.thickness ?? 1}
          min={0.5}
          max={12}
          step={0.5}
          onChange={(v) => onPatch({ thickness: v })}
        />
        <ColorField
          label="Colour"
          value={row.color}
          allowNone
          onChange={(v) => onPatch({ color: v })}
        />
        <NumberField
          label="Width %"
          value={row.width ?? 100}
          min={1}
          max={100}
          onChange={(v) => onPatch({ width: v })}
        />
        <SelectField
          label="Align"
          value={row.align ?? 'left'}
          options={ALIGN_OPTIONS.slice(0, 3)}
          onChange={(v) => onPatch({ align: v as 'left' | 'center' | 'right' })}
        />
        <NumberField
          label="Space above"
          value={row.spaceAbove ?? 0}
          min={0}
          max={120}
          onChange={(v) => onPatch({ spaceAbove: v })}
        />
        <NumberField
          label="Space below"
          value={row.spaceBelow ?? 4}
          min={0}
          max={120}
          onChange={(v) => onPatch({ spaceBelow: v })}
        />
      </>
    )
  }

  if (row.kind === 'spacer') {
    return (
      <NumberField
        label="Height"
        value={row.height}
        min={0}
        max={200}
        onChange={(v) => onPatch({ height: v })}
      />
    )
  }

  if (row.kind === 'row') {
    return (
      <>
        <NumberField
          label="Gap"
          value={row.gap ?? 16}
          min={0}
          max={80}
          onChange={(v) => onPatch({ gap: v })}
        />
        <NumberField
          label="Columns"
          value={row.columns.length}
          min={1}
          max={4}
          onChange={(v) => {
            const columns = row.columns.slice(0, Math.max(1, v))
            while (columns.length < v) columns.push([])
            onPatch({ columns })
          }}
        />
        <p className="text-[10px] leading-snug text-gray-400">
          Removing a column removes the lines inside it.
        </p>
      </>
    )
  }

  if (row.kind === 'heading' || row.kind === 'caption') {
    return (
      <TextField
        label="Text"
        value={row.text}
        onChange={(v) => onPatch({ text: v })}
      />
    )
  }

  if (row.kind === 'field' || row.kind === 'inline') {
    return (
      <>
        {row.kind === 'inline' && (
          <TextField
            label="Label"
            value={row.label}
            onChange={(v) => onPatch({ label: v })}
          />
        )}
        <SelectField
          label="Slot"
          value={row.field}
          options={FIELD_OPTIONS}
          onChange={(v) => onPatch({ field: v as SignatureField })}
        />
        <p className="text-[10px] leading-snug text-gray-400">
          A slot is filled per signature block, from its own field bindings.
        </p>
      </>
    )
  }

  return (
    <p className="text-[10px] leading-snug text-gray-400">
      {rowLabel(row)} has no options of its own — it follows the template
      defaults.
    </p>
  )
}

export default SignatureRowInspector
