/**
 * Host catalogs, DERIVED from the demo's fake database (`data/db.json`).
 *
 * This is the shape of the real integration: your backend already has the
 * runtime data for an agreement — a customer row, a loan row, arrays of
 * guarantors and installments — and the editor needs two views of it:
 *
 *   variables   scalar paths ({{customer.name}}), one sample each,
 *   collections array paths ({{guarantors}}), one sample COLUMN per field.
 *
 * Deriving both from one object is what keeps them honest: every path in the
 * picker exists in the data, and Preview shows the real row values, so a loop
 * over `guarantors` shows four different guarantors instead of the same one
 * four times.
 *
 * The mapping is mechanical: top-level objects become variable groups,
 * top-level arrays become collections. Only the labels are hand-written.
 */
import type { CollectionDefinition, VariableGroup } from 'agreement-editor'

import db from '@/data/db.json'

/** Words the automatic Title Case gets wrong. */
const LABELS: Record<string, string> = {
  nic: 'NIC',
  dateOfBirth: 'Date of Birth',
  accountNo: 'Account No.',
  registrationNo: 'Registration No.',
  no: 'No.',
  dueDate: 'Due Date',
  emi: 'EMI',
  amountInWords: 'Amount in Words',
  collaterals: 'Collateral',
  installments: 'Installment Schedule'
}

/**
 * Singular of a collection name, when the editor's own guess would be wrong.
 * It is what lets an author write `{{clause.title}}` inside a loop over
 * `clauses` and get THIS clause.
 */
const ITEM_ALIAS: Record<string, string> = {
  clauses: 'clause',
  collaterals: 'collateral',
  witnesses: 'witness'
}

const titleCase = (key: string): string =>
  key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/^./, (c) => c.toUpperCase())

const label = (key: string): string => LABELS[key] ?? titleCase(key)

type Row = Record<string, string>

const isRow = (value: unknown): value is Row =>
  !!value &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  Object.values(value).every((v) => typeof v === 'string')

const isTable = (value: unknown): value is Row[] =>
  Array.isArray(value) && value.every(isRow)

const data = db as unknown as Record<string, unknown>

/** Column names across every row, in first-seen order. */
const columns = (rows: Row[]): string[] =>
  rows.reduce<string[]>((acc, row) => {
    Object.keys(row).forEach((key) => {
      if (acc.indexOf(key) === -1) acc.push(key)
    })
    return acc
  }, [])

/** Top-level objects -> scalar variables, one group per entity. */
export const variableCatalog: VariableGroup[] = Object.entries(data)
  .filter((entry): entry is [string, Row] => isRow(entry[1]))
  .map(([entity, row]) => ({
    name: label(entity),
    variables: Object.entries(row).map(([field, sample]) => ({
      path: `${entity}.${field}`,
      label: `${label(entity)} ${label(field)}`,
      sample
    }))
  }))

/**
 * Top-level arrays -> collections. `samples` is the column: Preview reads
 * index N of it for repetition N, which is exactly the row the backend will
 * substitute at that position.
 */
export const collectionCatalog: CollectionDefinition[] = Object.entries(data)
  .filter((entry): entry is [string, Row[]] => isTable(entry[1]))
  .map(([path, rows]) => ({
    path,
    label: label(path),
    itemAlias: ITEM_ALIAS[path],
    sampleCount: rows.length,
    fields: columns(rows).map((field) => ({
      path: field,
      label: label(field),
      samples: rows.map((row) => row[field] ?? '')
    }))
  }))
