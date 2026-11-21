import type { PlatformProfile } from './types'
import { generic } from './generic'
import { claude } from './claude'
import { chatgpt } from './chatgpt'
import { grok } from './grok'

export const PLATFORMS: Record<PlatformProfile['id'], PlatformProfile> = { generic, claude, chatgpt, grok }

export const platformFor = (segment?: string): PlatformProfile | null =>
  !segment ? generic : segment === 'claude' || segment === 'chatgpt' || segment === 'grok' ? PLATFORMS[segment] : null

export const allRedirectUris = () => Object.values(PLATFORMS).flatMap((p) => p.oauthRedirectUris)

/**
 * Whether a request to this profile's endpoint is served cards. `clientShowsApps` is what the
 * request's own client capabilities say about MCP Apps, or undefined when it carries none
 * (`src/http/mcp.ts`). See `PlatformProfile.cardMode`.
 */
export const cardsFor = (platform: PlatformProfile, clientShowsApps: boolean | undefined): boolean =>
  platform.cardMode === 'negotiate' && clientShowsApps !== undefined ? clientShowsApps : platform.widgets === 'mcp-apps'
