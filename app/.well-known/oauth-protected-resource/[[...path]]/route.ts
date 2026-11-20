// RFC 9728 protected resource metadata for each MCP endpoint (/mcp, /mcp/claude, ...).
import { protectedResourceMetadata } from '@/src/auth/devServer'
export const dynamic = 'force-dynamic'
export async function GET(_req: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  return protectedResourceMetadata('/' + ((await params).path ?? ['mcp']).join('/'))
}
