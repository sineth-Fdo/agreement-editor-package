/**
 * A signature layout drawn from its definition — the ONE design-time renderer.
 *
 * The picker's cards, the Template Builder's editing canvas and the builder's
 * preview pane all render through `SignatureRowPreview`, so a custom template
 * needs no preview code of its own and none of the three can disagree about
 * what a template looks like. Values are design-time: a variable shows its
 * catalog LABEL, a bound slot shows the slot's name — never business data.
 */
import React from 'react'

import { SignatureRow, SignatureTemplateDefinition } from '../../models/signatureTemplates'
import { SignatureField } from '../../types/template.types'
import {
  dividerCss,
  runCss,
  textRowCss,
  tokenDesignLabel
} from '../../utils/signatureRows'
import { splitIntoChunks } from '../../utils/variableUtils'

/** Wording for a slot the block's own bindings will fill at render time. */
const SLOT_LABEL: Record<SignatureField, string> = {
  name: 'Name',
  role: 'Role',
  title: 'Title',
  date: 'Date',
  signature: 'Signature'
}

export type SignatureTemplateDefaults = SignatureTemplateDefinition['defaults']

interface RowProps {
  row: SignatureRow
  defaults: SignatureTemplateDefaults
  /** Base font size the template's relative sizes are measured against. */
  fontSize: number
}

export function SignatureRowPreview({ row, defaults, fontSize }: RowProps) {
  const captionSize = Math.max(7, fontSize * (defaults?.captionScale ?? 0.85))

  switch (row.kind) {
    case 'spacer':
      return <div style={{ height: row.height }} />
    case 'rule':
      return (
        <div
          style={{
            borderBottom: `${defaults?.ruleWidth ?? 1}px solid currentColor`,
            width: '100%',
            marginBottom: 4
          }}
        />
      )
    case 'divider':
      return <div style={dividerCss(row)} />
    case 'heading':
      return (
        <div style={{ fontWeight: 600, letterSpacing: '0.04em' }}>
          {row.text}
        </div>
      )
    case 'caption':
      return <div style={{ fontSize: captionSize, opacity: 0.7 }}>{row.text}</div>
    case 'field':
      return (
        <div style={{ minHeight: fontSize * 1.3, opacity: 0.5 }}>
          {SLOT_LABEL[row.field]}
        </div>
      )
    case 'inline':
      return (
        <div
          style={{
            display: 'flex',
            alignItems: 'baseline',
            gap: 6,
            fontSize: captionSize,
            minHeight: captionSize * 1.4
          }}
        >
          <span style={{ opacity: 0.7 }}>{row.label}:</span>
          <span
            style={{
              flex: 1,
              borderBottom: '1px solid currentColor',
              opacity: 0.45
            }}
          />
        </div>
      )
    case 'text':
      return (
        <div
          style={{
            minHeight: fontSize,
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            ...textRowCss(row.style)
          }}
        >
          {row.runs.map((run, runIndex) =>
            splitIntoChunks(run.text).map((chunk, chunkIndex) =>
              chunk.kind === 'token' && chunk.path ? (
                <span
                  // eslint-disable-next-line react/no-array-index-key
                  key={`${runIndex}-${chunkIndex}`}
                  className="rounded-sm bg-indigo-100 px-0.5 text-indigo-800"
                  title={chunk.path}
                  style={runCss(run)}
                >
                  {tokenDesignLabel(chunk.path)}
                </span>
              ) : (
                <span
                  // eslint-disable-next-line react/no-array-index-key
                  key={`${runIndex}-${chunkIndex}`}
                  style={runCss(run)}
                >
                  {chunk.value}
                </span>
              )
            )
          )}
        </div>
      )
    case 'row':
      return (
        <div
          style={{
            display: 'flex',
            gap: row.gap ?? 16,
            alignItems: 'flex-start',
            width: '100%'
          }}
        >
          {row.columns.map((column, columnIndex) => (
            // eslint-disable-next-line react/no-array-index-key
            <div key={columnIndex} style={{ flex: 1, minWidth: 0 }}>
              {column.map((child, childIndex) => (
                <SignatureRowPreview
                  // eslint-disable-next-line react/no-array-index-key
                  key={childIndex}
                  row={child}
                  defaults={defaults}
                  fontSize={fontSize}
                />
              ))}
            </div>
          ))}
        </div>
      )
    default:
      // Unknown kind (a newer editor wrote this template) — skip the line
      // rather than break the card.
      return null
  }
}

interface Props {
  definition: SignatureTemplateDefinition
  /** Rendered width in px before scaling. */
  width?: number
  /** Shrinks the whole block so a full layout fits a card. */
  scale?: number
  fontSize?: number
}

function SignatureTemplatePreview({
  definition,
  width = 200,
  scale = 1,
  fontSize = 12
}: Props) {
  const align = definition.defaults?.align ?? 'left'
  return (
    <div style={{ width: width * scale, overflow: 'hidden' }}>
      <div
        className="pointer-events-none text-gray-600"
        style={{
          width,
          fontSize,
          lineHeight: 1.35,
          textAlign: align,
          transform: scale === 1 ? undefined : `scale(${scale})`,
          transformOrigin: 'top left'
        }}
      >
        {definition.rows.map((row, index) => (
          <SignatureRowPreview
            // eslint-disable-next-line react/no-array-index-key
            key={index}
            row={row}
            defaults={definition.defaults}
            fontSize={fontSize}
          />
        ))}
      </div>
    </div>
  )
}

export default SignatureTemplatePreview
