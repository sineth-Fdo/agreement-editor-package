import type { Metadata } from 'next'
import Link from 'next/link'

import 'agreement-editor/styles.css'
import './globals.css'

export const metadata: Metadata = {
  title: 'Agreement Editor - demo',
  description:
    'Reference host application for agreement-editor: template designer, draft persistence and the agreement.html + agreement.json export bundle.'
}

export default function RootLayout({
  children
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body className="flex h-screen flex-col overflow-hidden bg-gray-50 text-gray-900 antialiased">
        <header className="flex h-16 flex-none items-center gap-6 border-b border-gray-200 bg-white px-5">
          <span className="text-sm font-semibold tracking-tight">
            agreement-editor
          </span>
          <nav className="flex items-center gap-1 text-sm">
            <Link
              href="/"
              className="rounded px-2.5 py-1.5 text-gray-600 hover:bg-gray-100 hover:text-gray-900"
            >
              Overview
            </Link>
            <Link
              href="/editor"
              className="rounded px-2.5 py-1.5 text-gray-600 hover:bg-gray-100 hover:text-gray-900"
            >
              Editor
            </Link>
          </nav>
          <span className="ml-auto rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-medium text-gray-500">
            demo host
          </span>
        </header>
        <main className="min-h-0 flex-1">{children}</main>
      </body>
    </html>
  )
}
