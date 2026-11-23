// `/mcp/claude`, `/mcp/chatgpt`, `/mcp/grok`, `/mcp/gemini`: one Streamable HTTP endpoint per host
// profile so a single deployment can apply host-specific auth challenges, `_meta` keys, and widget
// settings while RFC 8707 audience binding pins each access token to one endpoint URL
// (https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#token-handling).
import { handleMcp } from '@/src/http/mcp'
import { platformFor } from '@/src/platforms'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

async function handle(req: Request, { params }: { params: Promise<{ platform: string }> }) {
  const platform = platformFor((await params).platform)
  if (!platform) return new Response('Unknown platform. Use /mcp, /mcp/claude, /mcp/chatgpt, /mcp/grok or /mcp/gemini.', { status: 404 })
  return handleMcp(req, platform)
}
export { handle as GET, handle as POST, handle as DELETE, handle as OPTIONS }
