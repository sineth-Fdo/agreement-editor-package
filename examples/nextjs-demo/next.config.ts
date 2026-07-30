import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // The workspace symlinks agreement-editor to ../../packages/…,
  // which lives outside this app's root. Tracing it keeps `next build`
  // (standalone output, server bundling) resolving the same files as `dev`.
  outputFileTracingRoot: new URL('../..', import.meta.url).pathname
}

export default nextConfig
