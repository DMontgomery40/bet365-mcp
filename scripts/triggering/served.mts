// What each endpoint serves a host, read from the server through the real MCP client, as the tests
// read it: the server instructions and, for every tool the endpoint lists, its name, title, served
// description and input schema. Used by `dump.mts` to write test/triggering/served/*.json and by
// test/triggering.test.ts to check those files are current.
//
// The client is a 2026-07-28 one with that lab's default card support: it declares MCP Apps where
// the profile serves cards by default (`widgets: 'mcp-apps'`: Claude, ChatGPT, Gemini, /mcp) and declares
// none where it does not (Grok), so each endpoint lists the tools a host with its default gets.
//
// The modules are imported when called, not at the top, so whoever calls this sets the environment
// first (`PUBLIC_BASE_URL`, and the memory store) and the server reads it.
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'

export const LABS = ['claude', 'chatgpt', 'grok', 'gemini', 'generic'] as const
export type Lab = (typeof LABS)[number]

/** The MCP Apps capability a client declares to be served cards (docs/research/mcp-protocol.md, C12). */
const MCP_APPS = { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } }

export interface ServedTool {
  name: string
  title: string
  description: string
  inputSchema: Record<string, unknown>
}

export interface Served {
  lab: Lab
  endpoint: string
  /** Whether the client declared MCP Apps, and whether this endpoint then served cards. */
  clientDeclaresMcpApps: boolean
  cards: boolean
  instructions: string
  tools: ServedTool[]
}

export async function served(lab: Lab): Promise<Served> {
  const { handleMcp } = await import('../../src/http/mcp')
  const { PLATFORMS } = await import('../../src/platforms')
  const { sign } = await import('../../src/auth/tokens')
  const { config } = await import('../../src/config')
  const platform = PLATFORMS[lab]
  const endpoint = lab === 'generic' ? '/mcp' : `/mcp/${lab}`
  const resource = lab === 'generic' ? config.mcpUrl : `${config.mcpUrl}/${lab}`
  // Grok's endpoint needs sign-in for every request, tools/list included; a short-lived development
  // token for that endpoint stands in for a signed-in customer. Listing reads no account.
  const token = platform.auth === 'required' ? sign({ typ: 'access', sub: 'triggering-dump', scope: '', aud: resource, iss: config.baseUrl, client_id: 'triggering-dump' }, 300) : undefined
  const fetchImpl = async (input: string | URL | Request, init?: RequestInit) => {
    const req = new Request(input, init)
    if (token) req.headers.set('authorization', `Bearer ${token}`)
    return handleMcp(req, platform)
  }
  const declares = platform.widgets === 'mcp-apps'
  const client = new Client({ name: 'triggering-dump', version: '1.0.0' }, { capabilities: declares ? MCP_APPS : {}, versionNegotiation: { mode: 'auto' } } as never)
  await client.connect(new StreamableHTTPClientTransport(new URL(`${config.baseUrl}${endpoint}`), { fetch: fetchImpl as never }))
  try {
    const tools = (await client.listTools()).tools.map((t) => ({ name: t.name, title: t.title ?? t.annotations?.title ?? t.name, description: t.description ?? '', inputSchema: t.inputSchema as Record<string, unknown> }))
    return { lab, endpoint, clientDeclaresMcpApps: declares, cards: !!client.getServerCapabilities()?.extensions, instructions: client.getInstructions() ?? '', tools }
  } finally {
    await client.close()
  }
}

/** The file's text: two-space JSON with a final newline, so a re-run on unchanged code changes nothing. */
export const servedJson = (s: Served) => `${JSON.stringify(s, null, 2)}\n`
