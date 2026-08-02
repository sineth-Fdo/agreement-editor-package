/**
 * Every variable path the document actually references, in document order.
 *
 * The empty-value panel is built on this rather than on the catalog: an author
 * setting "print Not Applicable where the NIC is missing" is thinking about
 * the variables THIS agreement uses, and a list of every path the host
 * published (hundreds, mostly unused here) would bury them.
 *
 * The walk covers every surface a token can be written into — text runs, table
 * cells, standalone variable elements, dynamic image paths, signature field
 * bindings and the lines of the signature layouts those blocks use.
 */
import { findSignatureTemplate, signatureTemplateTokens } from '../models/signatureTemplates'
import {
  AgreementElement,
  AgreementTemplate,
  TableRow,
  TextRun
} from '../types/template.types'
import { normalizeSignatureConfig } from './signatureLayout'
import { splitIntoChunks } from './variableUtils'

/** Where a path was found — shown as a hint next to the variable. */
export interface UsedVariable {
  path: string
  /** Element types that reference it, e.g. ["paragraph", "signature"]. */
  usedIn: string[]
  /** True when at least one occurrence sits inside a repeating element. */
  inLoop: boolean
}

const collector = () => {
  const order: string[] = []
  const byPath = new Map<string, UsedVariable>()
  return {
    add(path: string, elementType: string, inLoop: boolean): void {
      if (!path) return
      let entry = byPath.get(path)
      if (!entry) {
        entry = { path, usedIn: [], inLoop: false }
        byPath.set(path, entry)
        order.push(path)
      }
      if (entry.usedIn.indexOf(elementType) === -1) entry.usedIn.push(elementType)
      if (inLoop) entry.inLoop = true
    },
    result(): UsedVariable[] {
      return order.map((p) => byPath.get(p) as UsedVariable)
    }
  }
}

type Collector = ReturnType<typeof collector>

const fromRuns = (
  runs: TextRun[],
  add: (path: string) => void
): void =>
  runs.forEach((run) =>
    splitIntoChunks(run.text).forEach((chunk) => {
      if (chunk.kind === 'token' && chunk.path) add(chunk.path)
    })
  )

const fromRows = (rows: TableRow[], add: (path: string) => void): void =>
  rows.forEach((row) => {
    row.cells.forEach((cell) => fromRuns(cell.runs || [], add))
    if (row.children) fromRows(row.children, add)
  })

const fromElement = (el: AgreementElement, into: Collector): void => {
  const inLoop = el.type !== 'table' && !!(el as { repeat?: { enabled?: boolean } }).repeat?.enabled
  const add = (path: string): void => into.add(path, el.type, inLoop)

  switch (el.type) {
    case 'text':
    case 'heading':
    case 'paragraph':
      fromRuns(el.content.runs, add)
      return
    case 'table':
      fromRows(el.content.rows, (path) => into.add(path, el.type, false))
      return
    case 'variable':
      add(el.content.path)
      return
    case 'image':
      if (el.content.sourceType === 'dynamic') add(el.content.path || '')
      return
    case 'signature': {
      const config = normalizeSignatureConfig(el.content)
      config.groups.forEach((group) => {
        const looping = !!group.loop.enabled && !!group.loop.collection
        const addHere = (path: string): void =>
          into.add(path, el.type, looping)
        Object.values(group.fields).forEach((path) => {
          if (path) addHere(path)
        })
        const definition = findSignatureTemplate(group.templateId)
        if (definition)
          signatureTemplateTokens(definition).forEach((path) => {
            // Position tokens are facts about the block, not data.
            if (path !== 'label' && path !== 'index' && path !== 'ordinal')
              addHere(path)
          })
      })
      return
    }
    default:
  }
}

export const usedVariables = (template: AgreementTemplate): UsedVariable[] => {
  const into = collector()
  const walk = (elements: AgreementElement[]): void =>
    elements.forEach((el) => fromElement(el, into))
  walk(template.header.elements)
  template.pages.forEach((page) => walk(page.elements))
  walk(template.footer.elements)
  return into.result()
}
