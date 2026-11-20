// /mcp/claude, /mcp/chatgpt, /mcp/grok: the same server shaped to each platform's rules.
import { handleMcp } from '@/src/http/mcp'
import { platformFor } from '@/src/platforms'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

async function handle(req: Request, { params }: { params: Promise<{ platform: string }> }) {
  const platform = platformFor((await params).platform)
  if (!platform) return new Response('Unknown platform. Use /mcp, /mcp/claude, /mcp/chatgpt or /mcp/grok.', { status: 404 })
  return handleMcp(req, platform)
}
export { handle as GET, handle as POST, handle as DELETE, handle as OPTIONS }
