// The website is invite-only until bet365 approves putting its name on a public page.
// SITE_INVITES (or ROOM_INVITES, shared with the team's other demos) maps invite keys to names.
// The MCP endpoints, OAuth and the bet confirmation pages stay open: AI platforms call them.
export const COOKIE = 'site_invite'

export function inviteName(key: string | undefined | null): string | null {
  if (!key) return null
  try {
    const invites = JSON.parse(process.env.SITE_INVITES || process.env.ROOM_INVITES || '{}') as Record<string, string>
    return Object.hasOwn(invites, key) ? invites[key] : null
  } catch {
    return null
  }
}

export const isOpenPath = (path: string) =>
  path === '/mcp' || path.startsWith('/mcp/') || path.startsWith('/.well-known/') || path.startsWith('/oauth/') || path.startsWith('/confirm/') || path.startsWith('/join/') || path === '/api/health'
