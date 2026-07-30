/**
 * Runtime-collection catalog — the list-shaped counterpart of variables.ts,
 * used by loopable text elements and tables. A collection is an array in the
 * runtime data. There are NO built-in collections: the host injects its own
 * (unique, dynamic) catalog via <AgreementEditor collections={…}> (typically
 * loaded from JSON). Until then the catalog is empty.
 */
import { RepeatConfig } from '../types/template.types'

export interface CollectionField {
  /** Path relative to one item, e.g. "name". */
  path: string
  label: string
  /** Sample values (one per sample item) used by Preview mode. */
  samples: string[]
}

export interface CollectionDefinition {
  /** Runtime path of the array, e.g. "loans". */
  path: string
  label: string
  fields: CollectionField[]
  /** How many sample items Preview should render. */
  sampleCount: number
}

/* ------------------------------------------------------------------ */
/* Catalog registry                                                     */
/* ------------------------------------------------------------------ */

let activeCollections: CollectionDefinition[] = []

/**
 * Installs the host's collection catalog. Passing nothing (or an empty array)
 * clears it — the editor keeps NO defaults of its own. Duplicate paths are
 * dropped so every collection is unique.
 */
export const setCollectionCatalog = (
  collections?: CollectionDefinition[]
): void => {
  const seen = new Set<string>()
  activeCollections = (collections ?? []).filter((c) => {
    if (!c.path || seen.has(c.path)) return false
    seen.add(c.path)
    return true
  })
}

export const getCollectionCatalog = (): CollectionDefinition[] =>
  activeCollections

export const findCollection = (
  path: string
): CollectionDefinition | undefined =>
  activeCollections.find((c) => c.path === path)

/* ------------------------------------------------------------------ */
/* Repeat resolution (Preview / canvas sample rendering)                */
/* ------------------------------------------------------------------ */

export const ordinal = (n: number): string => {
  const rem10 = n % 10
  const rem100 = n % 100
  if (rem10 === 1 && rem100 !== 11) return `${n}st`
  if (rem10 === 2 && rem100 !== 12) return `${n}nd`
  if (rem10 === 3 && rem100 !== 13) return `${n}rd`
  return `${n}th`
}

/** Sample value of an item field for Preview; unknown fields return undefined. */
export const collectionFieldSample = (
  collectionPath: string,
  fieldPath: string,
  itemIndex: number
): string | undefined => {
  const collection = findCollection(collectionPath)
  const field = collection?.fields.find((f) => f.path === fieldPath)
  if (!field) return undefined
  return field.samples[itemIndex % field.samples.length] ?? field.samples[0]
}

/**
 * Resolves one token of a repeated template for iteration `itemIndex`
 * (0-based): item fields, sequence variables, then the index/ordinal
 * built-ins. Returns undefined for tokens that are none of those (global
 * scalars — the caller decides how to render them).
 */
export const resolveRepeatToken = (
  repeat: RepeatConfig,
  token: string,
  itemIndex: number
): string | undefined => {
  const fromField = collectionFieldSample(repeat.collection, token, itemIndex)
  if (fromField !== undefined) return fromField
  const sequence = repeat.sequences.find((s) => s.name === token)
  if (sequence) return sequence.values[itemIndex] ?? ''
  if (token === 'index') return String(itemIndex + 1)
  if (token === 'ordinal') return ordinal(itemIndex + 1)
  return undefined
}

/** Repetitions Preview shows when nothing else says how many there are. */
const FALLBACK_PREVIEW_REPEATS = 3

/**
 * How many sample repetitions Preview should render for this config.
 *
 * A catalogued collection dictates the count. When the data path is NOT in the
 * catalog (host catalog not installed, or the author typed a path the backend
 * will supply at runtime) there is no sample array to measure, so we fall back
 * to what the author has already told us — their own min/max bounds and the
 * length of their sequence variables — instead of collapsing to a single
 * repetition, which made loops look broken in Preview.
 */
export const repeatSampleCount = (repeat: RepeatConfig): number => {
  const def = findCollection(repeat.collection)
  const sequenceLength = repeat.sequences.reduce(
    (longest, s) => Math.max(longest, s.values.length),
    0
  )
  let count = def
    ? def.sampleCount
    : Math.max(
        repeat.minCount,
        repeat.maxCount,
        sequenceLength,
        FALLBACK_PREVIEW_REPEATS
      )
  if (repeat.maxCount > 0) count = Math.min(count, repeat.maxCount)
  // minCount wins over both: "always render at least N" (e.g. blank rows).
  return Math.max(1, count, repeat.minCount)
}
