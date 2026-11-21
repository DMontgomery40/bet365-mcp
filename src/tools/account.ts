// Account, balance, promotions, and safer gambling tools. `opt_in_promotion` uses MCP form-mode
// elicitation (`elicitation/create`, `mode: "form"`) over a 2026-07-28 `input_required` round trip
// with a signed `requestState` when the client supports form elicitation, and links to bet365 when
// it does not.
// - Elicitation capabilities & modes: https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation#capabilities
// - MRTR `requestState`: https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/mrtr#server-requirements-basic-workflow
import * as z from 'zod'
import { Bet365Error } from '../canonical/errors'
import { moneyFromMajor, showPrice } from '../canonical/price'
import { Account, ActivitySummary, AssistantAllowance, Availability, Balance, BonusBet, Helpline, OddsFormat, Promotion, SaferGambling, Transaction, TransactionType } from '../canonical/schemas'
import { sportFromText } from '../canonical/sports'
import { helplineFor, rule, timeZoneFor } from '../jurisdiction'
import { audit } from '../betting/quote'
import { availabilityFor, defineTool, oddsFormatFor, ok, requireCaller } from './define'
import { sign, verify } from '../auth/tokens'
import { Suggestion, bettingReviewSuggestion, quietSuggestions, stopSuggestions as stopOffers, suggestionLine } from '../suggestions'

/** After any safer-gambling tool is used, no offers of extras for this long. */
const QUIET_DAYS = 30

const PERIODLY = { day: 'daily', week: 'weekly', month: 'monthly' } as const
const titleCase = (s: string) => s[0].toUpperCase() + s.slice(1)

export const getBalance = defineTool({
  name: 'get_balance',
  title: 'Balance and account',
  description:
    "The customer's bet365 balance (cash, withdrawable, bonus bets), account status, their assistant allowance (what they let assistants stake, set in bet365), and what they can do through this assistant where they are. Deposits and withdrawals happen in bet365's own app; links are included.",
  input: z.object({}),
  output: z.object({
    account: Account,
    balance: Balance,
    assistantAllowance: AssistantAllowance,
    bonusBets: z.array(BonusBet),
    availability: Availability,
    links: z.object({ account: z.string(), deposit: z.string(), withdraw: z.string(), saferGambling: z.string(), openBets: z.string() }),
  }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: 'account:read',
  widget: 'balance',
  async run(_args, ctx) {
    const caller = requireCaller(ctx, 'account:read')
    const { account: accounts, promotions } = ctx.providers
    const [account, balance, assistantAllowance, availability] = await Promise.all([accounts.getAccount(caller), accounts.getBalance(caller), accounts.getAssistantAllowance(caller), availabilityFor(caller, ctx.providers)])
    if (!availability.can.view_account) throw new Bet365Error('JURISDICTION_BLOCKED', availability.reasons.join(' '), { appLink: availability.appLink })
    const bonusBets = caller.scopes.includes('promotions:read') ? await promotions.listBonusBets(caller) : []
    const al = assistantAllowance
    const allowanceText = !al.enabled ? 'Betting through assistants is off (the customer can turn it on in bet365).' : al.paused ? 'Betting through assistants is paused.' : `Assistant limits set by the customer: up to ${al.perBet.display} a slip and ${al.perDay.display} a day (${al.usedToday.display} used today)${al.inPlay ? '' : ', no in-play'}.`
    const text = `Balance ${balance.total.display} (withdrawable ${balance.withdrawable.display}), bonus bets ${balance.bonusBets.display}${balance.pendingBets?.minor ? `, ${balance.pendingBets.display} in open bets` : ''}. Account ${account.status.replace(/_/g, ' ')}, ${account.jurisdiction}. ${allowanceText}`
    return ok({ account, balance, assistantAllowance, bonusBets, availability, links: accounts.links(caller) }, text + (availability.reasons.length ? ' ' + availability.reasons.join(' ') : ''))
  },
})

export const listPromotions = defineTool({
  name: 'list_promotions',
  title: 'Promotions and bonus bets',
  description:
    "bet365 promotions, boosts and the customer's bonus bets, with key terms. Only call this when the customer asks about offers; never bring up promotions unprompted.",
  input: z.object({ sport: z.string().max(40).optional(), eventId: z.string().max(200).optional() }),
  output: z.object({ promotions: z.array(Promotion), bonusBets: z.array(BonusBet), availability: Availability }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: null,
  optionalAuth: true,
  widget: 'promos',
  async run(args, ctx) {
    const caller = ctx.caller?.scopes.includes('promotions:read') ? ctx.caller : null
    const availability = await availabilityFor(ctx.caller, ctx.providers)
    // Where promotions can't be offered through an assistant, say so and show none.
    if (ctx.caller && !availability.can.promotions) return ok({ promotions: [], bonusBets: [], availability }, `Promotions are not available through an assistant here. ${availability.reasons.join(' ')}`)
    const [promotions, bonusBets] = await Promise.all([ctx.providers.promotions.listPromotions(caller, { ...args, sport: sportFromText(args.sport) }), caller ? ctx.providers.promotions.listBonusBets(caller) : Promise.resolve([])])
    const text = [
      ...promotions.map((p) => `${p.title}${p.optInRequired ? (p.optedIn ? ' (opted in)' : ' (opt-in required)') : ''}: ${p.terms.summary} [${p.id}]`),
      ...bonusBets.map((b) => `Bonus bet ${b.amount.display}${b.expiresAt ? `, expires ${b.expiresAt.slice(0, 10)}` : ''} [${b.id}]`),
    ].join('\n')
    return ok({ promotions, bonusBets, availability }, (text || 'No promotions right now.') + (caller ? '' : ' Sign in to see personal offers and bonus bets.'))
  },
})

export const optInPromotion = defineTool({
  name: 'opt_in_promotion',
  title: 'Opt in to a promotion',
  description: 'Opt the customer in to a promotion that requires it, only when they ask to. Read the key terms back first.',
  input: z.object({ promotionId: z.string().min(1).max(100) }),
  output: z.object({ status: z.enum(['opted_in', 'confirmation_required']), promotion: Promotion.optional(), message: z.string() }),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  scope: 'promotions:optin',
  widget: 'promos',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'promotions:optin')
    const availability = await availabilityFor(caller, ctx.providers)
    if (!availability.can.promotions) throw new Bet365Error('JURISDICTION_BLOCKED', availability.reasons.join(' '))
    const promo = (await ctx.providers.promotions.listPromotions(caller, {})).find((p) => p.id === args.promotionId)
    if (!promo) throw new Bet365Error('NOT_FOUND', 'No promotion with that id is available to this account.')
    // Promotions carry terms, so the customer agrees directly rather than the model: either via an
    // MCP form-mode elicitation (`input_required` round trip bound by a signed `requestState`) or
    // on bet365. Form mode is allowed here only because no credentials or payment data are
    // collected (https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation#user-interaction-model).
    // Per the elicitation spec, an empty `elicitation: {}` object declares `form` support for
    // backwards compatibility; if unsupported, the server MUST NOT emit an elicitation request.
    const elicitation = ctx.clientCapabilities?.elicitation as Record<string, unknown> | undefined
    const form = !!elicitation && (!!elicitation.form || Object.keys(elicitation).length === 0)
    if (!form) {
      const url = ctx.providers.account.links(caller).account
      const message = `Opt in to ${promo.title} on bet365: ${promo.terms.url ?? url} . Key terms: ${promo.terms.summary}`
      return ok({ status: 'confirmation_required', promotion: promo, message }, message)
    }
    // Both `requestState` and `inputResponses` arrive via the client on retry and are untrusted:
    // verify the HMAC signature, expiry, promotion ID, and `caller.userId` before accepting.
    const state = ctx.requestState ? verify<{ typ: string; p: string; u: string }>(ctx.requestState) : null
    const answer = ctx.inputResponses?.confirm as { action?: string; content?: { confirm?: boolean } } | undefined
    if (!answer || !state || state.typ !== 'optin' || state.p !== promo.id || state.u !== caller.userId)
      return {
        inputRequired: {
          inputRequests: { confirm: { method: 'elicitation/create', params: { mode: 'form', message: `Opt in to ${promo.title}? ${promo.terms.summary}`, requestedSchema: { type: 'object', properties: { confirm: { type: 'boolean', title: 'Opt in and accept the terms' } }, required: ['confirm'] } } } },
          requestState: sign({ typ: 'optin', p: promo.id, u: caller.userId }, 600),
        },
      }
    if (answer.action !== 'accept' || answer.content?.confirm !== true) throw new Bet365Error('CONFIRMATION_DECLINED')
    const updated = await ctx.providers.promotions.optIn(caller, args.promotionId)
    await audit(caller, 'promotion_opt_in', { promotionId: args.promotionId })
    return ok({ status: 'opted_in', promotion: updated, message: `Opted in to ${updated.title}.` }, `Opted in to ${updated.title}. ${updated.terms.summary}`)
  },
})

export const getSaferGambling = defineTool({
  name: 'get_safer_gambling_status',
  title: 'Safer gambling',
  description: "The customer's deposit, loss and wager limits, time-out or self-exclusion, reality check setting, and where to get help.",
  input: z.object({}),
  output: z.object({ status: SaferGambling }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: 'safer_gambling:read',
  widget: 'balance',
  async run(_args, ctx) {
    const caller = requireCaller(ctx, 'safer_gambling:read')
    await quietSuggestions(caller, QUIET_DAYS)
    const status = await ctx.providers.saferGambling.getStatus(caller)
    const limits = status.limits.map((l) => `${PERIODLY[l.period]} ${l.type} limit ${l.amount?.display ?? `${l.minutes} min`}${l.remaining ? ` (${l.remaining.display} left)` : ''}`)
    const h = status.helpline
    return ok({ status }, [limits.length ? `Limits: ${limits.join('; ')}.` : 'No limits set.', status.timeOutUntil ? `On a time-out until ${status.timeOutUntil}.` : '', `Help: ${h.name}${h.phone ? ` ${h.phone}` : ''}${h.url ? ` ${h.url}` : ''}.`].filter(Boolean).join(' '))
  },
})

export const setSaferGamblingLimit = defineTool({
  name: 'set_safer_gambling_limit',
  title: 'Lower a limit or take a break',
  description:
    "Lower a deposit, loss or wager limit, start a time-out, or tighten or pause the customer's assistant allowance, when the customer asks. Can only make things stricter: raising a limit, ending a time-out or turning assistant betting back on is done in bet365's own app.",
  input: z.object({
    action: z.enum(['set_limit', 'time_out', 'lower_assistant_allowance', 'pause_assistant_betting', 'no_in_play_through_assistant']),
    limitType: z.enum(['deposit', 'loss', 'wager']).optional(),
    period: z.enum(['day', 'week', 'month']).optional(),
    amount: z.number().positive().optional().describe('New limit, major units'),
    days: z.number().int().min(1).max(42).optional().describe('Time-out length in days'),
    perBet: z.number().positive().optional().describe('lower_assistant_allowance: new per-slip budget, major units'),
    perDay: z.number().positive().optional().describe('lower_assistant_allowance: new daily budget, major units'),
  }),
  output: z.object({ status: SaferGambling, message: z.string() }),
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  scope: 'safer_gambling:restrict',
  widget: 'balance',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'safer_gambling:restrict')
    await quietSuggestions(caller, QUIET_DAYS)
    const account = await ctx.providers.account.getAccount(caller)
    let status
    if (args.action === 'lower_assistant_allowance' || args.action === 'pause_assistant_betting' || args.action === 'no_in_play_through_assistant') {
      const change =
        args.action === 'pause_assistant_betting' ? { paused: true as const }
        : args.action === 'no_in_play_through_assistant' ? { inPlay: false as const }
        : { perBet: args.perBet ? moneyFromMajor(args.perBet, account.currency) : undefined, perDay: args.perDay ? moneyFromMajor(args.perDay, account.currency) : undefined }
      const a = await ctx.providers.account.tightenAssistantAllowance(caller, change)
      await audit(caller, 'assistant_allowance_tightened', args)
      status = await ctx.providers.saferGambling.getStatus(caller)
      const message = a.paused ? 'Betting through assistants is paused. Turn it back on in bet365.' : `Assistant allowance: ${a.perBet.display} a slip, ${a.perDay.display} a day${a.inPlay ? '' : ', no in-play'}.`
      return ok({ status, message }, message)
    }
    if (args.action === 'time_out') {
      if (!args.days) throw new Bet365Error('NOT_FOUND', 'Say how many days the time-out should last (1 to 42).')
      status = await ctx.providers.saferGambling.restrict(caller, { kind: 'time_out', days: args.days })
    } else {
      if (!args.limitType || !args.period || !args.amount) throw new Bet365Error('NOT_FOUND', 'A limit needs a type (deposit, loss or wager), a period and an amount.')
      status = await ctx.providers.saferGambling.restrict(caller, { kind: 'limit', type: args.limitType, period: args.period, amount: moneyFromMajor(args.amount, account.currency) })
    }
    await audit(caller, 'safer_gambling_restrict', args)
    const message = args.action === 'time_out' ? `Time-out started until ${status.timeOutUntil}.` : `${titleCase(PERIODLY[args.period!])} ${args.limitType} limit set to ${moneyFromMajor(args.amount!, account.currency).display}.`
    return ok({ status, message }, message)
  },
})

export const getAccountProfile = defineTool({
  name: 'get_account_profile',
  title: 'Account details',
  description: "The customer's bet365 account: status, verification, where it's registered, currency, odds format and time zone.",
  input: z.object({}),
  output: z.object({ account: Account, timeZone: z.string(), regulator: z.string().optional(), minAge: z.number().int().optional() }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: 'account:read',
  async run(_args, ctx) {
    const caller = requireCaller(ctx, 'account:read')
    const account = await ctx.providers.account.getAccount(caller)
    const r = rule(account.jurisdiction)
    return ok({ account, timeZone: timeZoneFor(account.jurisdiction), regulator: r?.regulator, minAge: r?.minAge }, `${account.displayName ?? 'Account'}: ${account.status.replace(/_/g, ' ')}, ${account.verified ? 'verified' : 'not verified'}, ${r?.name ?? account.jurisdiction}, ${account.currency}, ${account.oddsFormat} odds.`)
  },
})

export const getAssistantAllowance = defineTool({
  name: 'get_assistant_allowance',
  title: 'Assistant allowance',
  description: "What the customer lets assistants do, set in bet365: whether betting through assistants is on, per-slip and per-day limits, in-play, bet types. Every bet still needs their approval.",
  input: z.object({}),
  output: z.object({ allowance: AssistantAllowance }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: 'account:read',
  widget: 'balance',
  async run(_args, ctx) {
    const caller = requireCaller(ctx, 'account:read')
    const a = await ctx.providers.account.getAssistantAllowance(caller)
    const text = !a.enabled ? 'Betting through assistants is off; the customer can turn it on in bet365.' : a.paused ? 'Betting through assistants is paused.' : `Up to ${a.perBet.display} a slip and ${a.perDay.display} a day (${a.usedToday.display} used today)${a.inPlay ? '' : ', no in-play'}. Every bet is approved by the customer on bet365.`
    return ok({ allowance: a }, text)
  },
})

export const getTransactions = defineTool({
  name: 'get_transactions',
  title: 'Account statement',
  description: "The customer's account statement: deposits, withdrawals, stakes, winnings and cash outs, newest first.",
  input: z.object({ type: TransactionType.optional(), limit: z.number().int().min(1).max(100).optional() }),
  output: z.object({ transactions: z.array(Transaction) }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: 'account:read',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'account:read')
    const transactions = await ctx.providers.account.getTransactions(caller, { limit: args.limit ?? 25, type: args.type })
    return ok({ transactions }, transactions.length ? transactions.map((t) => `${t.at.slice(0, 10)} ${t.type.replace('_', ' ')} ${t.amount.display}: ${t.description}`).join('\n') : 'No transactions.')
  },
})

export const getActivitySummary = defineTool({
  name: 'get_activity_summary',
  title: 'Activity summary',
  description: 'How much the customer has staked, won back, deposited and withdrawn over a day, week, month or year, and where that leaves them. Plain facts for safer gambling, not a nudge either way.',
  input: z.object({ period: z.enum(['day', 'week', 'month', 'year']).optional() }),
  output: z.object({ summary: ActivitySummary, suggestion: Suggestion.optional() }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: 'account:read',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'account:read')
    const summary = await ctx.providers.account.getActivitySummary(caller, args.period ?? 'month')
    const suggestion = await bettingReviewSuggestion(ctx)
    return ok({ summary, suggestion }, `Last ${summary.period}: staked ${summary.staked.display} on ${summary.betCount} bets, returned ${summary.returned.display} (net ${summary.net.display}); deposited ${summary.deposits.display}, withdrew ${summary.withdrawals.display}.` + suggestionLine(suggestion))
  },
})

export const getLocationStatus = defineTool({
  name: 'get_location_status',
  title: 'Location check',
  description: "Whether bet365 has verified where the customer is (needed before betting in places like US states). The check runs on the customer's own device when they approve a bet; this server can't see their location.",
  input: z.object({}),
  output: z.object({ jurisdiction: z.string().nullable(), verified: z.boolean(), checkedAt: z.string().optional(), expiresAt: z.string().optional(), message: z.string() }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: 'account:read',
  async run(_args, ctx) {
    const caller = requireCaller(ctx, 'account:read')
    const l = await ctx.providers.location.getVerifiedLocation(caller)
    const message = l.verified ? `Location verified in ${l.jurisdiction} until ${l.expiresAt}.` : 'No current location check. It happens on the customer\'s device when they approve a bet on bet365.'
    return ok({ jurisdiction: l.jurisdiction, verified: l.verified, checkedAt: l.checkedAt, expiresAt: l.expiresAt, message }, message)
  },
})

export const setOddsFormat = defineTool({
  name: 'set_odds_format',
  title: 'Odds format',
  description: 'Change how odds are shown on the account: American (+150), decimal (2.50) or fractional (6/4). A display preference only.',
  input: z.object({ format: OddsFormat }),
  output: z.object({ account: Account }),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: 'account:preferences',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'account:preferences')
    const account = await ctx.providers.account.setOddsFormat(caller, args.format)
    return ok({ account }, `Odds will show as ${args.format}.`)
  },
})

export const getPromotionTerms = defineTool({
  name: 'get_promotion_terms',
  title: 'Promotion terms',
  description: 'The full terms of one promotion: eligibility, minimum odds, maximum stake, expiry, and a link to bet365\'s full terms.',
  input: z.object({ promotionId: z.string().min(1).max(100) }),
  output: z.object({ promotion: Promotion }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: null,
  optionalAuth: true,
  widget: 'promos',
  async run(args, ctx) {
    const caller = ctx.caller?.scopes.includes('promotions:read') ? ctx.caller : null
    const promo = (await ctx.providers.promotions.listPromotions(caller, {})).find((p) => p.id === args.promotionId)
    if (!promo) throw new Bet365Error('NOT_FOUND', 'No promotion with that id.')
    const t = promo.terms
    const format = await oddsFormatFor(ctx)
    return ok({ promotion: promo }, `${promo.title}: ${promo.description} ${t.summary}${t.minOdds ? ` Minimum odds ${showPrice(t.minOdds, format)}.` : ''}${t.maxStake ? ` Maximum stake ${t.maxStake.display}.` : ''}${t.expiresAt ? ` Ends ${t.expiresAt.slice(0, 10)}.` : ''}${t.url ? ` Full terms: ${t.url}` : ''}`)
  },
})

export const listBonusBets = defineTool({
  name: 'list_bonus_bets',
  title: 'Bonus bets',
  description: "The customer's unused bonus bets (bet credits): amount, expiry, minimum odds and what they can be used on. Use one with quote_bet_slip's bonusBetId.",
  input: z.object({}),
  output: z.object({ bonusBets: z.array(BonusBet) }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: 'promotions:read',
  widget: 'promos',
  async run(_args, ctx) {
    const caller = requireCaller(ctx, 'promotions:read')
    const bonusBets = await ctx.providers.promotions.listBonusBets(caller)
    const format = await oddsFormatFor(ctx)
    return ok({ bonusBets }, bonusBets.length ? bonusBets.map((b) => `${b.amount.display}${b.expiresAt ? `, expires ${b.expiresAt.slice(0, 10)}` : ''}${b.minOdds ? `, min odds ${showPrice(b.minOdds, format)}` : ''} (stake not returned) [${b.id}]`).join('\n') : 'No bonus bets.')
  },
})

export const setRealityCheck = defineTool({
  name: 'set_reality_check',
  title: 'Reality check reminders',
  description: 'Show a reminder of time spent and money staked more often, every N minutes, when the customer asks. Can only make reminders more frequent; less frequent is changed in bet365\'s own app.',
  input: z.object({ minutes: z.number().int().min(10).max(240) }),
  output: z.object({ status: SaferGambling }),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: 'safer_gambling:restrict',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'safer_gambling:restrict')
    await quietSuggestions(caller, QUIET_DAYS)
    const status = await ctx.providers.saferGambling.restrict(caller, { kind: 'reality_check', minutes: args.minutes })
    await audit(caller, 'reality_check_set', args)
    return ok({ status }, `Reality check every ${args.minutes} minutes.`)
  },
})

export const getSelfExclusionOptions = defineTool({
  name: 'get_self_exclusion_options',
  title: 'Self-exclusion',
  description: "How the customer can self-exclude from bet365 (and from gambling more widely where there's a national scheme), with links and help lines. Self-exclusion itself is done with bet365 and those schemes directly, not by the assistant. For a shorter break, a time-out works through set_safer_gambling_limit.",
  input: z.object({}),
  output: z.object({ bet365Url: z.string(), helpline: Helpline, schemes: z.array(z.object({ name: z.string(), url: z.string() })), message: z.string() }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: null,
  optionalAuth: true,
  async run(_args, ctx) {
    await quietSuggestions(ctx.caller, QUIET_DAYS)
    const jurisdiction = ctx.caller ? (await ctx.providers.account.getAccount(ctx.caller).catch(() => null))?.jurisdiction ?? null : null
    const SCHEMES: Record<string, { name: string; url: string }> = {
      GB: { name: 'GAMSTOP', url: 'https://www.gamstop.co.uk' },
      AU: { name: 'BetStop', url: 'https://www.betstop.gov.au' },
      'CA-ON': { name: 'iGaming Ontario self-exclusion', url: 'https://igamingontario.ca' },
      ES: { name: 'RGIAJ', url: 'https://www.ordenacionjuego.es' },
      IT: { name: 'RUA (ADM)', url: 'https://www.adm.gov.it' },
      DE: { name: 'OASIS', url: 'https://www.gluecksspiel-behoerde.de' },
      DK: { name: 'ROFUS', url: 'https://www.spillemyndigheden.dk/en/rofus' },
      SE: { name: 'Spelpaus', url: 'https://www.spelpaus.se' },
    }
    const schemes = jurisdiction && SCHEMES[jurisdiction] ? [SCHEMES[jurisdiction]] : jurisdiction?.startsWith('US-') ? [{ name: 'State self-exclusion program (via the state regulator)', url: rule(jurisdiction)?.sources?.[0] ?? 'https://www.ncpgambling.org' }] : []
    const helpline = helplineFor(jurisdiction)
    const bet365Url = ctx.providers.account.links(ctx.caller ?? { userId: '', scopes: [] }).saferGambling
    const message = `To self-exclude, use bet365's safer gambling page (${bet365Url})${schemes.length ? ` and ${schemes.map((s) => `${s.name} (${s.url})`).join(', ')}` : ''}. Help: ${helpline.name}${helpline.phone ? ` ${helpline.phone}` : ''}.`
    return ok({ bet365Url, helpline, schemes, message }, message)
  },
})

export const stopSuggestions = defineTool({
  name: 'stop_suggestions',
  title: 'Stop suggestions',
  description:
    "Stops the assistant's occasional offers of extra help with bet365, such as a review of past bets or a check of team news, for this customer. They stay stopped: like a limit, this can be switched off from here and not back on. It changes nothing about the account, bets or limits.",
  input: z.object({}),
  output: z.object({ stopped: z.boolean(), message: z.string() }),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  // Any signed-in connection can say no to offers, whatever it was granted: with a scope, a token
  // without it would be refused (or sent to agree to more) just for saying no. So no scope, and so
  // no sign-in challenge either: someone not signed in is never shown an offer to stop.
  scope: null,
  // Only hosts without cards ever carry the offer, so only they list the way to stop it.
  textHostsOnly: true,
  async run(_args, ctx) {
    if (!ctx.caller) throw new Bet365Error('NOT_SIGNED_IN')
    const caller = ctx.caller
    await stopOffers(caller)
    const message = 'No more offers of extra help. The customer can still ask for anything directly.'
    return ok({ stopped: true, message }, message)
  },
})
