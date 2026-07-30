import Link from 'next/link'

/**
 * Server component on purpose: it proves the package can be imported for its
 * TYPES from the server tree, while everything interactive stays behind the
 * `'use client'` boundary at /editor.
 */
export default function OverviewPage() {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-6 py-12">
        <h1 className="text-2xl font-semibold tracking-tight">
          Agreement Editor — reference host
        </h1>
        <p className="mt-3 text-sm leading-6 text-gray-600">
          A minimal Next.js App Router app embedding{' '}
          <code className="rounded bg-gray-100 px-1.5 py-0.5 text-[13px]">
            agreement-editor
          </code>
          . The package renders the designer; this app owns every side effect —
          draft autosave, saving to an API and downloading the export bundle.
        </p>

        <Link
          href="/editor"
          className="mt-6 inline-flex items-center rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800"
        >
          Open the editor →
        </Link>

        <h2 className="mt-12 text-sm font-semibold tracking-tight">
          What to look at
        </h2>
        <dl className="mt-4 space-y-4 text-sm">
          {[
            [
              'app/editor/page.tsx',
              'The full props API: initialTemplate, variables, collections, toolbar, onChange / onSave / onExport / onSelectionChange / onPreviewChange, plus the imperative ref handle.'
            ],
            [
              'app/api/templates/route.ts',
              'A stand-in backend. Note it imports the package with `import type` only — the package is a client boundary.'
            ],
            [
              'lib/templateApi.ts',
              'Host-owned persistence: localStorage drafts, API calls, file downloads. None of this lives in the package.'
            ],
            [
              'data/variables.json · data/collections.json',
              'The catalogs your project supplies. The package ships no variables of its own.'
            ],
            [
              'app/layout.tsx',
              "Imports agreement-editor/styles.css — the zero-config styling path for apps that don't compile the library with their own Tailwind."
            ]
          ].map(([file, description]) => (
            <div key={file}>
              <dt className="font-medium text-gray-900">
                <code className="text-[13px]">{file}</code>
              </dt>
              <dd className="mt-0.5 leading-6 text-gray-600">{description}</dd>
            </div>
          ))}
        </dl>

        <h2 className="mt-12 text-sm font-semibold tracking-tight">
          Export contract
        </h2>
        <p className="mt-3 text-sm leading-6 text-gray-600">
          Export produces two files. <strong>agreement.html</strong> is the
          layout, with dynamic parts reduced to opaque tokens like{' '}
          <code className="rounded bg-gray-100 px-1.5 py-0.5 text-[13px]">
            {'{{B9313AA001}}'}
          </code>{' '}
          — variable names never appear in it.{' '}
          <strong>agreement.json</strong> is the manifest defining every token.
          Your renderer scans the HTML for tokens, resolves each against the
          manifest plus runtime data, and returns the same HTML — no re-layout.
        </p>
      </div>
    </div>
  )
}
