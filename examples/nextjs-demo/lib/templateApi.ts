import type {
  AgreementTemplate,
  HtmlExportResult
} from 'agreement-editor'

/** Everything the host owns: drafts, saving, downloads. None of it is in the package. */

const DRAFT_KEY = 'nextjs-demo:agreement-draft'

export const writeDraft = (template: AgreementTemplate): void => {
  try {
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify(template))
  } catch {
    // Quota exceeded (templates with large embedded images) — drafts are
    // best-effort; Save still reaches the API.
  }
}

export const readDraftRaw = (): unknown => {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY)
    return raw ? JSON.parse(raw) : undefined
  } catch {
    return undefined
  }
}

export const clearDraft = (): void => {
  try {
    window.localStorage.removeItem(DRAFT_KEY)
  } catch {
    /* ignore */
  }
}

export interface SaveResponse {
  ok: true
  id: string
  version: number
}

export const saveTemplate = async (
  template: AgreementTemplate
): Promise<SaveResponse> => {
  const res = await fetch('/api/templates', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ kind: 'save', template })
  })
  if (!res.ok) throw new Error(`Save failed (${res.status})`)
  return res.json()
}

export interface ExportResponse {
  ok: true
  code: string
  version: number
  htmlBytes: number
  placeholders: { variables: number; elements: number; rules: number }
}

export const sendExport = async (
  bundle: HtmlExportResult
): Promise<ExportResponse> => {
  const res = await fetch('/api/templates', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ kind: 'export', bundle })
  })
  if (!res.ok) throw new Error(`Export failed (${res.status})`)
  return res.json()
}

export const downloadFile = (
  filename: string,
  content: string,
  mime: string
): void => {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export const safeFileName = (name: string): string =>
  name.replace(/[^\w-]+/g, '_') || 'agreement'
