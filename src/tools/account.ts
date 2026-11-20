// Account, balance, promotions and safer gambling.
import * as z from 'zod'
import { Bet365Error } from '../canonical/errors'
import { moneyFromMajor } from '../canonical/price'
import { Account, AssistantAllowance, Availability, Balance, BonusBet, Promotion, SaferGambling, Sport } from '../canonical/schemas'
import { audit } from '../betting/quote'
import { availabilityFor, defineTool, ok, requireCaller } from './define'
import { sign, verify } from '../auth/tokens'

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
  input: z.object({ sport: Sport.optional(), eventId: z.string().max(200).optional() }),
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
    const [promotions, bonusBets] = await Promise.all([ctx.providers.promotions.listPromotions(caller, args), caller ? ctx.providers.promotions.listBonusBets(caller) : Promise.resolve([])])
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
    // Promotions carry terms, so the customer agrees to them, not the model: an in-chat form the
    // host shows them (bound to this exact request by a signed requestState), or bet365 itself.
    const form = !!(ctx.clientCapabilities?.elicitation as Record<string, unknown> | undefined)?.form
    if (!form) {
      const url = ctx.providers.account.links(caller).account
      const message = `Opt in to ${promo.title} on bet365: ${promo.terms.url ?? url} . Key terms: ${promo.terms.summary}`
      return ok({ status: 'confirmation_required', promotion: promo, message }, message)
    }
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
    const status = await ctx.providers.saferGambling.getStatus(caller)
    const limits = status.limits.map((l) => `${l.period}ly ${l.type} limit ${l.amount?.display ?? `${l.minutes} min`}${l.remaining ? ` (${l.remaining.display} left)` : ''}`)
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
    const message = args.action === 'time_out' ? `Time-out started until ${status.timeOutUntil}.` : `${args.period}ly ${args.limitType} limit set to ${moneyFromMajor(args.amount!, account.currency).display}.`
    return ok({ status, message }, message)
  },
})
