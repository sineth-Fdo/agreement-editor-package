import { NextResponse } from 'next/server'

import type {
  AgreementTemplate,
  HtmlExportResult
} from 'agreement-editor'

/**
 * Stand-in for the real backend, so the demo's Save / Export buttons hit a
 * server instead of only the browser.
 *
 * NOTE the import above is `import type` — the package is a `'use client'`
 * module, so a server file may borrow its types but must never call its
 * functions. Rendering a final agreement is the backend's job anyway: it
 * takes `bundle.html` (opaque {{TOKENS}} only) plus `bundle.manifest` and
 * substitutes runtime data. See the package README, "Export (backend
 * contract)".
 */

interface StoredTemplate {
  id: string
  name: string
  version: number
  savedAt: string
  template: AgreementTemplate
}

/** In-memory only — resets on every server restart. Use a DB for real. */
const templates = new Map<string, StoredTemplate>()

export async function GET() {
  const list = [...templates.values()].map(({ template: _t, ...meta }) => meta)
  return NextResponse.json({ templates: list })
}

export async function POST(request: Request) {
  const body = (await request.json()) as
    | { kind: 'save'; template: AgreementTemplate }
    | { kind: 'export'; bundle: HtmlExportResult }

  if (body.kind === 'save') {
    const { template } = body
    templates.set(template.id, {
      id: template.id,
      name: template.name,
      version: template.version,
      savedAt: new Date().toISOString(),
      template
    })
    return NextResponse.json({
      ok: true,
      id: template.id,
      version: template.version
    })
  }

  // kind === 'export': what a render service would receive.
  const { manifest, html } = body.bundle
  return NextResponse.json({
    ok: true,
    code: manifest.code,
    version: manifest.version,
    htmlBytes: html.length,
    placeholders: {
      variables: Object.keys(manifest.variables).length,
      elements: Object.keys(manifest.elements).length,
      rules: Object.keys(manifest.rules).length
    }
  })
}
