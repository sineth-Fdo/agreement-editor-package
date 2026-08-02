/**
 * Runtime-collection catalog — the list-shaped counterpart of variables.ts,
 * used by loopable text elements and tables. A collection is an array in the
 * runtime data. There are NO built-in collections: the host injects its own
 * (unique, dynamic) catalog via <AgreementEditor collections={…}> (typically
 * loaded from JSON). Until then the catalog is empty.
 */
import { customVariableSample, getCustomVariables } from './customVariables'
import { withEmptyValue } from './emptyValues'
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
  /**
   * Singular name one item answers to, so a QUALIFIED token written inside a
   * loop over this collection addresses the current item: with
   * `path: 'guarantors', itemAlias: 'guarantor'`, `{{guarantor.name}}` is this
   * guarantor's name, not the global scalar of the same path. Defaults to the
   * collection path, its last segment and a naive singular of it — the alias
   * only has to be set when that guess is wrong ("people" -> "person").
   */
  itemAlias?: string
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

/* ------------------------------------------------------------------ */
/* Item addressing                                                      */
/* ------------------------------------------------------------------ */

const lastSegment = (path: string): string =>
  path.slice(path.lastIndexOf('.') + 1)

/**
 * Candidate singulars of a collection name. English is ambiguous here —
 * "clauses" drops one letter, "buses" drops two — so both readings are offered
 * and the caller keeps whichever matches a real field. `itemAlias` is the
 * escape hatch for the rest ("people" -> "person").
 */
const singulars = (word: string): string[] => {
  if (/ies$/i.test(word)) return [`${word.slice(0, -3)}y`]
  if (/ss$/i.test(word)) return [word]
  if (/es$/i.test(word)) return [word.slice(0, -1), word.slice(0, -2)]
  if (/s$/i.test(word)) return [word.slice(0, -1)]
  return [word]
}

/** Every prefix that means "the current item of this collection". */
const itemPrefixes = (
  collectionPath: string,
  def?: CollectionDefinition
): string[] => {
  const tail = lastSegment(collectionPath)
  const names = [collectionPath, tail]
    .concat(singulars(collectionPath), singulars(tail))
    .concat(def?.itemAlias ? [def.itemAlias] : [])
  return names.filter((n, i) => n !== '' && names.indexOf(n) === i)
}

/**
 * The ITEM-RELATIVE field a token addresses inside a loop over
 * `collectionPath`, or undefined when the token is not about the item at all.
 *
 * Authors do not write item-relative tokens — they pick "Guarantor Name" out
 * of the catalog they already know and get `{{guarantor.name}}`. Resolved as a
 * global scalar that prints the SAME name in every repetition, which reads as
 * "the loop is broken". So a token qualified by the collection's own name
 * (`guarantors.name`, `guarantor.name`) is item-relative, and the bare field
 * (`name`) still is. Anything else — `{{company.name}}` in a loop over
 * guarantors — is genuinely a document-wide scalar and stays one.
 *
 * The collection need not be catalogued: when the host supplies the array at
 * runtime only, a qualified token is still unambiguously about the item.
 */
export const itemFieldPath = (
  collectionPath: string,
  token: string
): string | undefined => {
  if (!collectionPath || !token) return undefined
  const def = findCollection(collectionPath)
  const hasField = (path: string): boolean =>
    !!def && def.fields.some((f) => f.path === path)

  if (hasField(token)) return token

  const qualified = itemPrefixes(collectionPath, def)
    .filter((name) => token.startsWith(`${name}.`))
    .map((name) => token.slice(name.length + 1))
    .find((rest) => rest !== '' && (!def || hasField(rest)))
  if (qualified !== undefined) return qualified

  // Uncatalogued collection: there is no field list to check against, and a
  // bare token can only be an item field (global data paths are dotted).
  if (!def && token.indexOf('.') === -1) return token
  return undefined
}

/**
 * Resolves one token of a repeated template for iteration `itemIndex`
 * (0-based): item fields, the author's sequence variables, then the
 * index/ordinal built-ins. Returns undefined for tokens that are none of those
 * (global scalars — the caller decides how to render them).
 *
 * Everything here is read AT `itemIndex`. A value that is missing for this
 * item goes through the document's empty-value rule, so a blank field prints
 * what the author chose ("Not Applicable") instead of collapsing the line.
 */
export const resolveRepeatToken = (
  repeat: RepeatConfig,
  token: string,
  itemIndex: number
): string | undefined => {
  const field = itemFieldPath(repeat.collection, token)
  const fromField =
    field === undefined
      ? undefined
      : collectionFieldSample(repeat.collection, field, itemIndex)
  if (fromField !== undefined) return withEmptyValue(token, fromField)
  // Element-local sequences: the pre-Variables-panel way of writing one value
  // per repetition, still resolved for documents that carry them.
  const sequence = repeat.sequences.find((s) => s.name === token)
  if (sequence) return withEmptyValue(token, sequence.values[itemIndex])
  if (token === 'index') return String(itemIndex + 1)
  if (token === 'ordinal') return ordinal(itemIndex + 1)
  // An author-defined variable is resolved AT this iteration, so a sequence
  // advances with the loop.
  const custom = customVariableSample(token, itemIndex)
  if (custom !== undefined) return withEmptyValue(token, custom)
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
  // Sequences live in the Variables panel now; element-local ones are still
  // measured so a document written before that keeps its repetition count.
  const sequenceLength = getCustomVariables()
    .filter((v) => v.kind === 'sequence' && v.scope === 'loop')
    .reduce(
      (longest, v) => Math.max(longest, (v.values || []).length),
      repeat.sequences.reduce(
        (longest, s) => Math.max(longest, s.values.length),
        0
      )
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
