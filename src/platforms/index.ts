import type { PlatformProfile } from './types'
import { generic } from './generic'
import { claude } from './claude'
import { chatgpt } from './chatgpt'
import { grok } from './grok'

export const PLATFORMS: Record<PlatformProfile['id'], PlatformProfile> = { generic, claude, chatgpt, grok }

export const platformFor = (segment?: string): PlatformProfile | null =>
  !segment ? generic : segment === 'claude' || segment === 'chatgpt' || segment === 'grok' ? PLATFORMS[segment] : null

export const allRedirectUris = () => Object.values(PLATFORMS).flatMap((p) => p.oauthRedirectUris)
