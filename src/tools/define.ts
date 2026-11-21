// Shared MCP tool contract and result helpers (`ok`, `fail`, `requireCaller`). Defines each tool's
// Zod input/output schemas, `ToolAnnotations` hints, OAuth scope, optional MCP Apps card binding,
// dual `content` / `structuredContent` results, `isError` tool errors, and 2026-07-28 MRTR
// (`input_required`) round-trip types.
// - Structured content & outputSchema: https://modelcontextprotocol.io/specification/2026-07-28/server/tools#structured-content
// - Tool errors (`isError`): https://modelcontextprotocol.io/specification/2026-07-28/server/tools#error-handling
// - Tool annotations: https://modelcontextprotocol.io/specification/2026-07-28/schema#toolannotations
// - Input-required round trips (MRTR):
//   https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/mrtr#server-requirements-basic-workflow
import type * as z from 'zod'
import { Bet365Error, ERROR_CODES, isBet365Error, type ErrorCode } from '../canonical/errors'
import { AmountTooLargeError } from '../canonical/price'
import type { Availability, Capability, OddsFormat } from '../canonical/schemas'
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
  /**
   * Whether this request is being served cards: the profile's `cardMode` and `widgets` applied to
   * what the request's client declared (`cardsFor` in `src/platforms/index.ts`), set by
   * `src/server.ts`. Read this, not `platform.widgets`. Undefined only where a tool is run outside
   * the server (tests); `cardsOf` then falls back to the profile's default.
   */
  cards?: boolean
  /**
   * True when this request is served cards only as the profile's default: the endpoint negotiates
   * (`cardMode: 'negotiate'`) and the request said nothing about MCP Apps, as 2025-era clients
   * don't. Such a client may not show cards, so what the customer must see goes in the text too.
   * Set by `src/server.ts`.
   */
  cardsByDefault?: boolean
  /** Per-request client capabilities from `_meta["io.modelcontextprotocol/clientCapabilities"]` (2026-07-28). */
  clientCapabilities?: { elicitation?: { form?: object; url?: object } } & Record<string, unknown>
  /** Untrusted client answers from an earlier `input_required` round trip, plus the echoed `requestState`. */
  inputResponses?: Record<string, unknown>
  requestState?: string
  /** Filled by oddsFormatFor the first time a tool asks. */
  oddsFormat?: OddsFormat
}

/**
 * MCP `CallToolResult`. `content` is prose for the model and text-only hosts; `structuredContent`
 * is typed JSON matching the tool's `outputSchema` (validated by the SDK before sending, and used
 * by MCP Apps cards); `isError: true` reports a tool failure to the model; `_meta` carries
 * vendor-prefixed metadata outside `outputSchema` (https://modelcontextprotocol.io/specification/2026-07-28/basic#_meta).
 */
export interface ToolResult {
  [key: string]: unknown
  content: { type: 'text'; text: string }[]
  structuredContent?: Record<string, unknown>
  isError?: boolean
  _meta?: Record<string, unknown>
}

/**
 * Internal shape converted by `src/server.ts` into the SDK's `InputRequiredResult`
 * (`resultType: "input_required"`): the host gathers input and retries `tools/call` with
 * `inputResponses` and the echoed `requestState`.
 */
export interface InputRequired {
  inputRequired: { inputRequests: Record<string, unknown>; requestState?: string }
}

/**
 * MCP `ToolAnnotations`: untrusted hints that describe behavior and enforce nothing on the server.
 * Hosts use them for user confirmation prompts (e.g. Claude auto-allows read-only tools and
 * prompts on destructive ones by default; ChatGPT requires explicit booleans; Claude Code may
 * repeat `idempotentHint` or `readOnlyHint` calls after a dropped connection; see
 * docs/research/mcp-protocol.md, A11, F-A7, F-A8, F-O5).
 */
export type Annotations = {
  title: string
  readOnlyHint: boolean
  destructiveHint: boolean
  idempotentHint: boolean
  openWorldHint: boolean
}

/**
 * What a tool's description says, kept as separate parts so each lab's profile can assemble them
 * in the form that lab documents (`PlatformProfile.describe`; the rules each follows are beside
 * each renderer in `src/platforms/`). Models read these: plain words, in the customer's own terms,
 * saying what the tool really returns and no more (docs/research/tool-descriptions.md, "What this
 * means for a sports connector"; docs/research/tool-selection-evidence.md, "What the evidence
 * supports"). No emphatic or comparative wording, nothing about other connectors.
 */
export interface ToolGuide {
  /** What the tool returns, in the customer's nouns, as one sentence that leads with the words a customer would search with. */
  returns: string
  /** When to use it: the words that follow "Use this when", naming the situations and the words a customer uses. */
  when: string
  /** Two or three short things a customer might say that call for it. */
  examples: readonly string[]
  /** How it behaves, where using it right depends on that: what it takes, approvals, what it never does. One or two sentences. */
  caveats?: string
  /** What it is not for or does not cover, as the words after "not for", with where that belongs in general terms. */
  notFor: string
  /** What to call next within this server, as a sentence. */
  next?: string
}

export interface ToolDef<I extends z.ZodObject = z.ZodObject> {
  name: string
  title: string
  /** The description's parts, rendered per lab by the profile's `describe`. Every tool here has one. */
  guide?: ToolGuide
  /** A ready-written description, served as it is on every endpoint: the fallback for a tool written without a `guide`. */
  description?: string
  input: I
  output: z.ZodObject
  annotations: Omit<Annotations, 'title'>
  /** null: works logged out. Otherwise the OAuth scope checked at HTTP 401/403 and in `requireCaller`. */
  scope: Scope | null
  /**
   * Scopes a particular call needs beyond `scope`, read from its arguments (an alert about a bet
   * also needs `bets:read`). Written once and used twice: `src/http/mcp.ts` calls it on the raw,
   * unvalidated arguments for the pre-SDK 403 step-up check, so it may only compare values; the
   * tool calls it again on validated arguments before `requireCaller`.
   */
  extraScopes?: (args: Partial<z.infer<I>>) => Scope[]
  /** Optional scope that unlocks more (e.g. personal promotions when signed in; ChatGPT `noauth` + `oauth2`). */
  optionalAuth?: boolean
  widget?: string
  /**
   * Only the MCP Apps card can call it, never the model (`_meta.ui.visibility: ["app"]`;
   * https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L395-L402).
   * Enforced by the host; the server still verifies caller tokens and scopes itself.
   */
  appOnly?: boolean
  /** Only listed on a request served no cards (`ToolContext.cards` false), where its feature exists. */
  textHostsOnly?: boolean
  run: (args: z.infer<I>, ctx: ToolContext) => Promise<ToolResult | InputRequired>
}

/**
 * A tool that changes something can fail after it has done so (the change saved, the read-back
 * failed). So an unexpected error from one is never reported as "nothing was changed": it says it
 * may or may not have gone through. Errors the tools raise themselves (`Bet365Error`) say what they
 * mean and pass through as they are. Read-only tools keep `fail()`'s definite wording.
 */
const MAYBE_CHANGED = 'Something went wrong on our side, so this may or may not have gone through. Check before trying again.'

/**
 * A stake or a return too large to work out to the cent says so with its own code: retrying the
 * same slip can't help, a smaller stake or fewer legs can.
 */
const TOO_LARGE = 'The stake or the number of legs is too large to work out an exact return. Use a smaller stake or fewer legs.'
const tooLarge = (e: unknown) => (e instanceof AmountTooLargeError ? new Bet365Error('STAKE_TOO_HIGH', TOO_LARGE) : e)

export const defineTool = <I extends z.ZodObject>(def: ToolDef<I>): ToolDef<I> =>
  def.annotations.readOnlyHint
    ? def
    : {
        ...def,
        run: async (args, ctx) => {
          try {
            return await def.run(args, ctx)
          } catch (raw) {
            const e = tooLarge(raw)
            if (isBet365Error(e)) throw e
            console.error('[bet365-mcp] tool error', e)
            throw new Bet365Error('UPSTREAM_UNAVAILABLE', MAYBE_CHANGED)
          }
        },
      }

/**
 * Builds a successful `CallToolResult`. `content` is a concise prose summary with IDs in
 * `[brackets]` for the model and text-only hosts; `structuredContent` holds the data matching
 * `outputSchema` for cards and typed consumers. This deliberately diverges from MCP's
 * backwards-compatibility SHOULD of echoing serialized JSON in `content` (docs/research/mcp-protocol.md, A9).
 */
export function ok(structured: Record<string, unknown>, text: string): ToolResult {
  return { content: [{ type: 'text', text }], structuredContent: structured }
}

/**
 * Reverse-DNS vendor `_meta` key for structured error details read by MCP Apps cards. Uses
 * `com.bet365/` per MCP `_meta` rules; nothing is invented under MCP's reserved prefixes.
 */
export const ERROR_META_KEY = 'com.bet365/error'

/**
 * Turns a business error into an HTTP 200 `CallToolResult` with `isError: true` so the model can
 * read the reason and recover (https://modelcontextprotocol.io/specification/2026-07-28/schema#calltoolresult-iserror);
 * JSON-RPC protocol errors are for malformed requests and unknown tools.
 */
export function fail(raw: unknown, platform?: PlatformProfile, challenge?: { resourceMetadataUrl: string; scopes: readonly string[] }): ToolResult {
  const e = tooLarge(raw)
  if (!isBet365Error(e)) console.error('[bet365-mcp] tool error', e)
  // Definite only because nothing can have happened by the time an unexpected error arrives here
  // raw: it came from a read-only tool, or before a tool ran. One from inside a tool that changes
  // things was already reworded by `defineTool`.
  const err = isBet365Error(e) ? e : new Bet365Error('UPSTREAM_UNAVAILABLE', 'Something went wrong on our side. Nothing was changed. Try again shortly.')
  // An `isError` result carries no `structuredContent`: declared `outputSchema` requires any
  // `structuredContent` to conform to the schema, and a validating client could reject the whole
  // result, hiding the error. The SDK skips `outputSchema` checks on `isError: true`; the model
  // reads `content`, and MCP Apps cards read `_meta["com.bet365/error"]`.
  const link = typeof err.details?.appLink === 'string' && !err.message.includes(err.details.appLink) ? ` In bet365: ${err.details.appLink}` : ''
  const ids = Array.isArray(err.details?.selectionIds) && err.details.selectionIds.length ? ` Not found: ${err.details.selectionIds.join(', ')}.` : ''
  const result: ToolResult = {
    isError: true,
    content: [{ type: 'text', text: `${err.code}: ${err.message}${ids}${link}` }],
    _meta: { [ERROR_META_KEY]: { code: err.code, message: err.message, ...(err.details ?? {}) } },
  }
  // `result-challenge` hosts (ChatGPT) start sign-in from `_meta["mcp/www_authenticate"]` on an
  // `isError: true` tool result rather than an HTTP 401 (see `src/platforms/chatgpt.ts`). The
  // challenge names this endpoint's metadata URL and the scopes, which `src/server.ts` passes in.
  if ((err.code === 'NOT_SIGNED_IN' || err.code === 'INSUFFICIENT_SCOPE') && platform?.authChallengeInResult && challenge) {
    result._meta = { ...result._meta, ...platform.authChallengeInResult(err.code === 'INSUFFICIENT_SCOPE' ? 'insufficient_scope' : 'invalid_token', challenge) }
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
  // A check that names no jurisdiction has verified nothing, so the account's applies, unverified.
  const verified = location.verified && !!location.jurisdiction
  const jurisdiction = verified ? location.jurisdiction : account.jurisdiction
  return availability({ jurisdiction, locationVerified: verified, accountBlocked: blocked, appLink: providers.account.links(caller).account })
}

/**
 * Refuses with JURISDICTION_BLOCKED where `capability` is off through an assistant for this
 * customer (src/jurisdiction: for the account and promotions, only where the matrix grades it "no").
 */
export async function requireCapability(caller: Caller, capability: Capability, ctx: Pick<ToolContext, 'providers'>): Promise<Availability> {
  const availability = await availabilityFor(caller, ctx.providers)
  if (!availability.can[capability]) throw new Bet365Error('JURISDICTION_BLOCKED', availability.reasons.join(' '), { appLink: availability.appLink })
  return availability
}

/** The description this endpoint serves for a tool: its guide in the profile's form, or its plain description. */
export const describeTool = (platform: PlatformProfile, def: Pick<ToolDef, 'guide' | 'description' | 'title'>): string =>
  def.guide ? platform.describe(def.guide) : (def.description ?? def.title)

/** Whether this call is served cards (`ToolContext.cards`); the profile's default when the server did not say. */
export const cardsOf = (ctx: Pick<ToolContext, 'cards' | 'platform'>): boolean => ctx.cards ?? ctx.platform.widgets === 'mcp-apps'

/** The odds format this caller reads prices in (their account's; decimal when not signed in), looked up once per call. */
export async function oddsFormatFor(ctx: ToolContext): Promise<OddsFormat> {
  return (ctx.oddsFormat ??= await oddsFormatOf(ctx.caller, ctx.providers))
}

export const noteFor = (a: Availability) => (a.reasons.length ? ` ${a.reasons.join(' ')}` : '')

export { config }
