import type { NextConfig } from 'next'
import path from 'node:path'

const config: NextConfig = {
  turbopack: { root: path.resolve(import.meta.dirname) },
  // Corporate dev routes are only reachable through the internal ingress.
  poweredByHeader: false,
}

export default config
