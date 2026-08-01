/**
 * Signature block configuration and grid arithmetic — the pure half.
 *
 * A signature area is a SEQUENCE OF GROUPS sharing one grid. Each group has
 * its own layout, its own binding and its own counts, and they run into one
 * another: with three columns, "BORROWER 1-2" leaves a free cell and
 * "COBORROWER 1" takes it rather than starting a fresh row.
 *
 * MIN/MAX, per group:
 *
 *  - `minBlocks` is a FLOOR that renders whether or not there is data behind
 *    it. On a signing form the blank ones are the point: somebody signs them
 *    by hand. min = 1 means "there is always at least one borrower line".
 *  - `maxBlocks` is a CEILING, and 0 means "no limit", exactly as
 *    `RepeatConfig.maxCount` behaves. min 1 / max 2 with one record renders
 *    one block; with two or twenty it renders two.
 *
 * So a group renders `clamp(dataItems, min, max)` blocks, and any block past
 * the data is deliberately EMPTY rather than a repeat of an earlier
 * signatory — see `signatureRows.ts`, where values stop at `dataItems`.
 */
import { v4 as uuid } from 'uuid'

import {
  SignatureBlockConfig,
  SignatureFieldBindings,
  SignatureGroupConfig
} from '../types/template.types'

/** Stored groups arrive half-formed from older documents and hand edits. */
type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? Partial<T[K]> : T[K] }

/** Beyond this, blocks are too narrow to sign on at A4 width. */
export const MAX_SIGNATURE_COLUMNS = 6

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value))

const whole = (value: unknown, fallback: number): number => {
  const n = Math.round(Number(value))
  return Number.isFinite(n) ? n : fallback
}

/**
 * Forces one group into a renderable shape.
 *
 * The template id is KEPT even when nothing answers to it right now — a
 * document-scoped layout mid-load, or a host catalog registered after first
 * render. Substituting one here would turn "not chosen yet" into a permanent,
 * wrong answer the first time any property was edited.
 */
export const normalizeSignatureGroup = (
  group: DeepPartial<SignatureGroupConfig> | undefined,
  index = 0
): SignatureGroupConfig => {
  const minBlocks = clamp(whole(group?.minBlocks, 1), 0, 100)
  const rawMax = whole(group?.maxBlocks, 0)
  // 0 keeps its "no limit" meaning; anything else must leave room for the
  // blocks the author already asked for.
  const maxBlocks = rawMax <= 0 ? 0 : Math.max(rawMax, minBlocks)

  return {
    id: group?.id || uuid(),
    label: typeof group?.label === 'string' ? group.label : `SIGNATORY ${index + 1}`,
    templateId: (group?.templateId || '').trim(),
    minBlocks,
    maxBlocks,
    loop: {
      enabled: !!group?.loop?.enabled,
      collection: group?.loop?.collection ?? ''
    },
    fields: { ...(group?.fields ?? {}) },
    hidden: group?.hidden === true ? true : undefined
  }
}

/** The shape a pre-groups document stored: one flat block config. */
interface LegacySignatureConfig {
  templateId?: string
  minBlocks?: number
  maxBlocks?: number
  loop?: { enabled?: boolean; collection?: string }
  fields?: SignatureFieldBindings
}

/**
 * Forces a configuration into a renderable shape.
 *
 * Applied on read as well as on write, so a hand-edited or older document can
 * never put the canvas into a state with no columns to lay out. A document
 * written before groups existed carried its layout and counts on the config
 * itself; that becomes a single group here, so nothing has to be migrated on
 * disk and an old template keeps rendering exactly as it did.
 */
export const normalizeSignatureConfig = (
  config: Partial<SignatureBlockConfig> | undefined
): SignatureBlockConfig => {
  const legacy = config as LegacySignatureConfig | undefined
  const rawGroups = Array.isArray(config?.groups)
    ? config.groups
    : legacy &&
        (legacy.templateId !== undefined ||
          legacy.minBlocks !== undefined ||
          legacy.loop !== undefined ||
          legacy.fields !== undefined)
      ? [
          {
            id: 'group-1',
            label: 'SIGNATORY',
            templateId: legacy.templateId,
            minBlocks: legacy.minBlocks,
            maxBlocks: legacy.maxBlocks,
            loop: legacy.loop,
            fields: legacy.fields
          }
        ]
      : []

  return {
    columns: clamp(whole(config?.columns, 2), 1, MAX_SIGNATURE_COLUMNS),
    gap: clamp(whole(config?.gap, 24), 0, 200),
    groups: rawGroups.map((group, index) =>
      normalizeSignatureGroup(group, index)
    )
  }
}

/** A fresh group: one blank line to sign, no layout until the author picks one. */
export const defaultSignatureGroup = (
  label = 'SIGNATORY',
  index = 0
): SignatureGroupConfig =>
  normalizeSignatureGroup(
    {
      label,
      templateId: '',
      minBlocks: 1,
      maxBlocks: 0,
      loop: { enabled: false, collection: '' },
      fields: {}
    },
    index
  )

/**
 * A fresh block: two columns and one group, so the element is immediately
 * meaningful but claims no layout the author has not chosen.
 */
export const defaultSignatureConfig = (): SignatureBlockConfig =>
  normalizeSignatureConfig({
    columns: 2,
    gap: 24,
    groups: [defaultSignatureGroup()]
  })

/**
 * How many blocks one group renders.
 *
 * `availableItems` is how many records its bound collection actually has.
 * Unbound, a group is a static form of exactly `minBlocks` slots.
 */
export const signatureGroupCount = (
  group: SignatureGroupConfig,
  availableItems: number
): number => {
  if (group.hidden) return 0
  const min = Math.max(0, group.minBlocks)
  const cap = group.maxBlocks > 0 ? group.maxBlocks : Number.POSITIVE_INFINITY

  if (!group.loop.enabled || !group.loop.collection) {
    return Math.min(min, cap)
  }
  const items = Math.max(0, Math.floor(availableItems))
  // The floor still applies: a group with no data yet keeps its blank lines,
  // which is what makes a printed form signable.
  return Math.min(Math.max(min, items), cap)
}

/** One group's place in the shared grid. */
export interface SignatureGroupPlan {
  group: SignatureGroupConfig
  /** Blocks this group contributes. */
  count: number
  /** How many of those have data behind them; the rest render blank. */
  dataItems: number
  /** Index of this group's first block within the whole grid. */
  offset: number
}

/**
 * Lays every group out in document order.
 *
 * `offset` is what makes the grid continuous: it is only used for ordering
 * here, and the flex container does the rest — a group starts in the next
 * free cell, never on a forced new row.
 */
export const signatureGroupPlans = (
  config: SignatureBlockConfig,
  itemsOf: (group: SignatureGroupConfig) => number
): SignatureGroupPlan[] => {
  let offset = 0
  return config.groups
    .filter((group) => !group.hidden)
    .map((group) => {
      const available = Math.max(0, Math.floor(itemsOf(group)))
      const count = signatureGroupCount(group, available)
      const bound = group.loop.enabled && !!group.loop.collection
      const plan: SignatureGroupPlan = {
        group,
        count,
        dataItems: bound ? Math.min(available, count) : 0,
        offset
      }
      offset += count
      return plan
    })
}

/** Total blocks in the grid. */
export const signatureBlockCount = (plans: SignatureGroupPlan[]): number =>
  plans.reduce((total, plan) => total + plan.count, 0)

/** Rows the grid needs for `count` blocks. */
export const signatureRowCount = (count: number, columns: number): number =>
  columns < 1 || count <= 0 ? 0 : Math.ceil(count / columns)

/**
 * Width of one block as a CSS value, gaps accounted for.
 *
 * A percentage rather than a pixel width so the grid keeps filling the element
 * as it is resized, which is what keeps blocks inside its bounds.
 */
export const signatureBlockWidth = (columns: number, gap: number): string => {
  const cols = Math.max(1, columns)
  if (cols === 1) return '100%'
  return `calc((100% - ${gap * (cols - 1)}px) / ${cols})`
}
