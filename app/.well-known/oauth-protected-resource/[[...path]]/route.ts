// Protected Resource Metadata (RFC 9728) for each MCP endpoint, named in `WWW-Authenticate` challenges;
// stays active with `AUTH_ISSUER` set. Behaviour and references are in `src/auth/devServer.ts`.
import { protectedResourceMetadata } from '@/src/auth/devServer'
export const dynamic = 'force-dynamic'
export async function GET(_req: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  return protectedResourceMetadata('/' + ((await params).path ?? ['mcp']).join('/'))
}
