// /mcp: the standard endpoint for any MCP host.
import { handleMcp } from '@/src/http/mcp'
import { generic } from '@/src/platforms/generic'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const handle = (req: Request) => handleMcp(req, generic)
export { handle as GET, handle as POST, handle as DELETE, handle as OPTIONS }
