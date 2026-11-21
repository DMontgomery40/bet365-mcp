// The shape every tool shares, and the helpers that keep results honest: structured content
// for widgets and models, a short text summary, and errors that can't be mistaken for success.
import type * as z from 'zod'
import { Bet365Error, ERROR_CODES, isBet365Error, type ErrorCode } from '../canonical/errors'
import type { Availability, OddsFormat } from '../canonical/schemas'
import { config, getProviders } from '../config'
import { availability } from '../jurisdiction'
import type { Caller, Providers } from '../providers/types'
import type { Scope } from '../auth/scopes'
import type { PlatformProfile } from '../platforms/types'
import { oddsFormatOf } from '../oddsFormat'

export interface ToolContext {
  caller: Caller | null
  platform: PlatformProfile
  providers: Providers
  /** Client capabilities from the request envelope (2026-07-28), when the client sent them. */
  clientCapabilities?: { elicitation?: { form?: object; url?: object } } & Record<string, unknown>
  /** Answers to an earlier input-required round, and the state the server attached to it. */
  inputResponses?: Record<string, unknown>
  requestState?: string
  /** Filled by oddsFormatFor the first time a tool asks. */
  oddsFormat?: OddsFormat
}

export interface ToolResult {
  [key: string]: unknown
  content: { type: 'text'; text: string }[]
  structuredContent?: Record<string, unknown>
  isError?: boolean
  _meta?: Record<string, unknown>
}

/** An input-required round trip (MCP 2026-07-28): the client asks the user and calls again. */
export interface InputRequired {
  inputRequired: { inputRequests: Record<string, unknown>; requestState?: string }
}

export type Annotations = {
  title: string
  readOnlyHint: boolean
  destructiveHint: boolean
  idempotentHint: boolean
  openWorldHint: boolean
}

export interface ToolDef<I extends z.ZodObject = z.ZodObject> {
  name: string
  title: string
  description: string
  input: I
  output: z.ZodObject
  annotations: Omit<Annotations, 'title'>
  /** null: works logged out. Otherwise the OAuth scope the caller must hold. */
  scope: Scope | null
  /** Optional scope that unlocks more (e.g. personal promotions when signed in). */
  optionalAuth?: boolean
  widget?: string
  /** Only the widget can call it, never the model (MCP Apps `visibility: ["app"]`). */
  appOnly?: boolean
  /** Only listed on hosts that show no cards (`widgets: 'none'`), where its feature exists. */
  textHostsOnly?: boolean
  run: (args: z.infer<I>, ctx: ToolContext) => Promise<ToolResult | InputRequired>
}

export const defineTool = <I extends z.ZodObject>(def: ToolDef<I>) => def

export function ok(structured: Record<string, unknown>, text: string): ToolResult {
  return { content: [{ type: 'text', text }], structuredContent: structured }
}

/** Where an error's code, message and details travel for a card: in the result's `_meta`, vendor-prefixed. */
export const ERROR_META_KEY = 'com.bet365/error'

export function fail(e: unknown, platform?: PlatformProfile): ToolResult {
  if (!isBet365Error(e)) console.error('[bet365-mcp] tool error', e)
  const err = isBet365Error(e) ? e : new Bet365Error('UPSTREAM_UNAVAILABLE', 'Something went wrong on our side. Nothing was changed. Try again shortly.')
  // An error carries no structuredContent: a tool that declares an output schema must only ever
  // return structured content that matches it, and a client that checks would otherwise throw the
  // whole result away, error message included. The model reads the text; a card reads `_meta`.
  const link = typeof err.details?.appLink === 'string' && !err.message.includes(err.details.appLink) ? ` In bet365: ${err.details.appLink}` : ''
  const ids = Array.isArray(err.details?.selectionIds) && err.details.selectionIds.length ? ` Not found: ${err.details.selectionIds.join(', ')}.` : ''
  const result: ToolResult = {
    isError: true,
    content: [{ type: 'text', text: `${err.code}: ${err.message}${ids}${link}` }],
    _meta: { [ERROR_META_KEY]: { code: err.code, message: err.message, ...(err.details ?? {}) } },
  }
  // Some hosts start sign-in from a tool result rather than an HTTP 401 (see src/platforms).
  if ((err.code === 'NOT_SIGNED_IN' || err.code === 'INSUFFICIENT_SCOPE') && platform?.authChallengeInResult) {
    result._meta = { ...result._meta, ...platform.authChallengeInResult(err.code === 'INSUFFICIENT_SCOPE' ? 'insufficient_scope' : 'invalid_token') }
  }
  return result
}

export function requireCaller(ctx: ToolContext, scope: Scope): Caller {
  if (!ctx.caller) throw new Bet365Error('NOT_SIGNED_IN')
  if (!ctx.caller.scopes.includes(scope)) throw new Bet365Error('INSUFFICIENT_SCOPE', `${ERROR_CODES.INSUFFICIENT_SCOPE} (needs ${scope})`)
  return ctx.caller
}

/** Availability for this caller right now: the jurisdiction matrix plus the account's state. */
export async function availabilityFor(caller: Caller | null, providers: Providers = getProviders()): Promise<Availability> {
  if (!caller) return availability({ jurisdiction: null, locationVerified: false })
  const [account, location] = await Promise.all([providers.account.getAccount(caller), providers.location.getVerifiedLocation(caller)])
  const blocked =
    account.status === 'self_excluded' ? ERROR_CODES.SELF_EXCLUDED
    : account.status === 'timed_out' ? ERROR_CODES.TIMED_OUT
    : account.status === 'verification_required' ? ERROR_CODES.VERIFICATION_REQUIRED
    : account.status === 'restricted' || account.status === 'closed' ? ERROR_CODES.ACCOUNT_RESTRICTED
    : null
  // A verified location outside the account's jurisdiction wins: rules follow where the customer is.
  const jurisdiction = location.verified && location.jurisdiction ? location.jurisdiction : account.jurisdiction
  return availability({ jurisdiction, locationVerified: location.verified, accountBlocked: blocked, appLink: providers.account.links(caller).account })
}

/** The odds format this caller reads prices in (their account's; decimal when not signed in), looked up once per call. */
export async function oddsFormatFor(ctx: ToolContext): Promise<OddsFormat> {
  return (ctx.oddsFormat ??= await oddsFormatOf(ctx.caller, ctx.providers))
}

export const noteFor = (a: Availability) => (a.reasons.length ? ` ${a.reasons.join(' ')}` : '')

export { config }
