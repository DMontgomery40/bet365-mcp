// `/mcp`: the generic MCP Streamable HTTP endpoint (`generic` profile). Exports GET, POST, DELETE,
// and OPTIONS so every method passes through `handleMcp` (Origin check, CORS, auth): POST carries
// JSON-RPC requests; GET and DELETE receive `405 Method Not Allowed` from the stateless SDK handler
// (https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http#earlier-streamable-http-revisions).
import { handleMcp } from '@/src/http/mcp'
import { generic } from '@/src/platforms/generic'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const handle = (req: Request) => handleMcp(req, generic)
export { handle as GET, handle as POST, handle as DELETE, handle as OPTIONS }
