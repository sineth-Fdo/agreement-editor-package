/**
 * Signature block view — canvas and Preview, one code path.
 *
 * A signature area is a SEQUENCE OF GROUPS sharing one grid. Every group's
 * blocks go into the SAME flex container in document order, which is what
 * makes the grid continuous: with three columns, "BORROWER 1-2" leaves one
 * free cell and "COBORROWER 1" takes it rather than starting a fresh row.
 *
 * The visual structure of each block comes from the template registry
 * (declarative rows), so this component never hardcodes a layout and a new
 * format — host registered or built by the author — needs no change here.
 * Values come from the variable/collection system: sample data in Preview,
 * and field labels on the canvas so the author can see the shape of the block
 * without business data being written into the template.
 */
import React from 'react'

import {
  findSignatureTemplate,
  signatureTemplateTokens,
  SignatureRow,
  SignatureTemplateDefinition
} from '../../models/signatureTemplates'
import { RenderMode } from '../../types/editor.types'
import {
  SignatureElement,
  SignatureField,
  SignatureGroupConfig
} from '../../types/template.types'
import {
  dividerCss,
  runCss,
  SignatureValueContext,
  signatureDataItems,
  signatureFieldValue,
  signatureTokenValue,
  textRowCss
} from '../../utils/signatureRows'
import {
  normalizeSignatureConfig,
  signatureBlockCount,
  signatureBlockWidth,
  signatureGroupPlans
} from '../../utils/signatureLayout'
import { elementStyleToCss } from '../../utils/styleUtils'
import { splitIntoChunks } from '../../utils/variableUtils'

interface Props {
  element: SignatureElement
  mode: RenderMode
}

/** Human wording for an unbound row, so the canvas reads as a form. */
const FIELD_LABEL: Record<SignatureField, string> = {
  name: 'Name',
  role: 'Role',
  title: 'Title',
  date: 'Date',
  signature: 'Signature'
}

type TemplateDefaults = NonNullable<SignatureTemplateDefinition['defaults']>

/**
 * Everything a group reads from its collection: the paths its slots are bound
 * to, plus the tokens its template writes into its own text.
 */
export const groupPaths = (group: SignatureGroupConfig): string[] => {
  const template = findSignatureTemplate(group.templateId)
  const bound = Object.values(group.fields).filter(
    (path): path is string => !!path
  )
  return template ? bound.concat(signatureTemplateTokens(template)) : bound
}

function SignatureElementView({ element, mode }: Props) {
  const config = normalizeSignatureConfig(element.content)

  /**
   * How far each group is allowed to grow.
   *
   * The CANVAS never grows: it renders exactly `minBlocks`, because it is a
   * design surface and the author is laying out a skeleton, not previewing a
   * data set. Preview grows to however many collection items actually carry a
   * value for something the group reads — so binding a variable is what makes
   * the extra blocks appear, and `maxBlocks` caps how far that goes.
   */
  const plans = signatureGroupPlans(config, (group) =>
    mode === 'edit' ? 0 : signatureDataItems(group, groupPaths(group))
  )
  const total = signatureBlockCount(plans)

  const css = elementStyleToCss(element.style)
  const fontSize = element.style.fontSize ?? 14
  const blockWidth = signatureBlockWidth(config.columns, config.gap)

  const renderRow = (
    row: SignatureRow,
    ctx: SignatureValueContext,
    defaults: TemplateDefaults,
    key: number
  ): React.ReactNode => {
    const captionSize = Math.max(8, fontSize * (defaults.captionScale ?? 0.85))

    switch (row.kind) {
      case 'spacer':
        return <div key={key} style={{ height: row.height }} />
      case 'rule':
        return (
          <div
            key={key}
            style={{
              borderBottom: `${defaults.ruleWidth ?? 1}px solid currentColor`,
              width: '100%',
              marginBottom: 4
            }}
          />
        )
      case 'heading':
        return (
          <div key={key} style={{ fontWeight: 600, letterSpacing: '0.04em' }}>
            {row.text}
          </div>
        )
      case 'caption':
        return (
          <div key={key} style={{ fontSize: captionSize, opacity: 0.7 }}>
            {row.text}
          </div>
        )
      case 'field': {
        const value = signatureFieldValue(row.field, ctx)
        return (
          <div
            key={key}
            style={{
              minHeight: fontSize * 1.3,
              opacity: value ? 1 : 0.45,
              wordBreak: 'break-word'
            }}
          >
            {value || FIELD_LABEL[row.field]}
          </div>
        )
      }
      case 'inline': {
        const value = signatureFieldValue(row.field, ctx)
        return (
          <div
            key={key}
            style={{
              display: 'flex',
              alignItems: 'baseline',
              gap: 6,
              fontSize: captionSize,
              minHeight: captionSize * 1.4
            }}
          >
            <span style={{ opacity: 0.7 }}>{row.label}:</span>
            {value ? (
              <span style={{ wordBreak: 'break-word' }}>{value}</span>
            ) : (
              <span
                style={{
                  flex: 1,
                  borderBottom: '1px solid currentColor',
                  opacity: 0.45
                }}
              />
            )}
          </div>
        )
      }
      case 'divider':
        return <div key={key} style={dividerCss(row)} />
      case 'text':
        return (
          <div
            key={key}
            style={{
              minHeight: fontSize * 0.8,
              wordBreak: 'break-word',
              // Enter inside the builder's editor stores a newline in the run,
              // so it has to render as one here and in the export.
              whiteSpace: 'pre-wrap',
              ...textRowCss(row.style)
            }}
          >
            {row.runs.map((run, runIndex) =>
              splitIntoChunks(run.text).map((chunk, chunkIndex) => {
                const value =
                  chunk.kind === 'token' && chunk.path
                    ? signatureTokenValue(chunk.path, ctx)
                    : chunk.value
                // On the canvas a token stays visibly a token — the author is
                // looking at structure, not at data.
                const isChip = chunk.kind === 'token' && mode === 'edit'
                return (
                  <span
                    // eslint-disable-next-line react/no-array-index-key
                    key={`${runIndex}-${chunkIndex}`}
                    className={
                      isChip
                        ? 'rounded-sm bg-indigo-100 px-0.5 text-indigo-800'
                        : undefined
                    }
                    title={isChip ? chunk.path : undefined}
                    style={runCss(run)}
                  >
                    {value}
                  </span>
                )
              })
            )}
          </div>
        )
      case 'row':
        return (
          <div
            key={key}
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
                {column.map((child, childIndex) =>
                  renderRow(child, ctx, defaults, childIndex)
                )}
              </div>
            ))}
          </div>
        )
      default:
        return null
    }
  }

  /** Every block of every group, flattened into one grid. */
  const blocks = plans.flatMap((plan) => {
    const template = findSignatureTemplate(plan.group.templateId)
    const defaults: TemplateDefaults = template?.defaults ?? {}
    const align = element.style.textAlign ?? defaults.align ?? 'left'
    const captionSize = Math.max(8, fontSize * (defaults.captionScale ?? 0.85))

    return Array.from({ length: plan.count }, (_v, index) => {
      const ctx: SignatureValueContext = {
        group: plan.group,
        index,
        dataItems: plan.dataItems,
        mode
      }
      return (
        <div
          key={`${plan.group.id}-${index}`}
          style={{
            width: blockWidth,
            textAlign: align,
            // Blocks must not spill out of the element's box when it is
            // resized narrow, so they shrink and wrap rather than overflow.
            minWidth: 0
          }}
        >
          {template ? (
            template.rows.map((row, i) => renderRow(row, ctx, defaults, i))
          ) : (
            // A group whose layout is missing keeps its PLACE in the grid, so
            // the groups after it do not silently shuffle up a cell.
            <span
              className={
                mode === 'edit'
                  ? 'rounded border border-dashed border-gray-300 px-1 text-gray-400'
                  : undefined
              }
              style={{ fontSize: captionSize }}
            >
              {mode === 'edit'
                ? `${plan.group.label}: no template`
                : ' '}
            </span>
          )}
        </div>
      )
    })
  })

  return (
    <div
      style={{
        ...css,
        width: '100%',
        // height:auto so a grown grid reports its real height to the preview
        // flow, which is what places following elements after it.
        height: mode === 'edit' ? '100%' : 'auto',
        minHeight: mode === 'edit' ? undefined : element.size.height,
        overflow: mode === 'edit' ? 'hidden' : 'visible',
        display: 'flex',
        flexWrap: 'wrap',
        gap: config.gap,
        alignContent: 'flex-start'
      }}
    >
      {total === 0
        ? mode === 'edit' && (
            <div style={{ fontSize: fontSize * 0.85, opacity: 0.45 }}>
              {config.groups.length === 0
                ? 'Add a signatory group'
                : 'Every group is hidden or set to no blocks'}
            </div>
          )
        : blocks}
    </div>
  )
}

export default SignatureElementView
