import type { PlatformProfile } from './types'
import { generic } from './generic'
import { claude } from './claude'
import { chatgpt } from './chatgpt'
import { grok } from './grok'
import { gemini } from './gemini'

export const PLATFORMS: Record<PlatformProfile['id'], PlatformProfile> = { generic, claude, chatgpt, grok, gemini }

export const platformFor = (segment?: string): PlatformProfile | null =>
  !segment ? generic : segment !== 'generic' && segment in PLATFORMS ? PLATFORMS[segment as PlatformProfile['id']] : null

export const allRedirectUris = () => Object.values(PLATFORMS).flatMap((p) => p.oauthRedirectUris)

/**
 * Whether a request to this profile's endpoint is served cards. `clientShowsApps` is what the
 * request's own client capabilities say about MCP Apps, or undefined when it carries none
 * (`src/http/mcp.ts`). See `PlatformProfile.cardMode`.
 */
export const cardsFor = (platform: PlatformProfile, clientShowsApps: boolean | undefined): boolean =>
  platform.cardMode === 'negotiate' && clientShowsApps !== undefined ? clientShowsApps : platform.widgets === 'mcp-apps'
