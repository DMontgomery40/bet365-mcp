import type { NextConfig } from 'next'
import path from 'node:path'

const config: NextConfig = {
  turbopack: { root: path.resolve(import.meta.dirname) },
  outputFileTracingIncludes: {
    '/mcp': ['./skills/**/*'],
    '/mcp/[platform]': ['./skills/**/*'],
    '/mcp/**': ['./skills/**/*'],
  },
  // Corporate dev routes are only reachable through the internal ingress.
  poweredByHeader: false,
}

export default config
