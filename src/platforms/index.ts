import type { PlatformProfile } from './types.js'
import { generic } from './generic.js'
import { claude } from './claude.js'
import { chatgpt } from './chatgpt.js'
import { grok } from './grok.js'

export const PLATFORMS: Record<PlatformProfile['id'], PlatformProfile> = { generic, claude, chatgpt, grok }

export const platformFor = (segment?: string): PlatformProfile | null =>
  !segment ? generic : segment === 'claude' || segment === 'chatgpt' || segment === 'grok' ? PLATFORMS[segment] : null

export const allRedirectUris = () => Object.values(PLATFORMS).flatMap((p) => p.oauthRedirectUris)
