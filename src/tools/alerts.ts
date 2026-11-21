// Alerts the customer asks for ("tell me when this bet settles", "when cash out reaches £20").
//
// Exposed as ordinary `tools/call` tools while bet365's own app watches and sends the push
// (`AlertsProvider` in `src/providers/types.ts`). Without the Events extension, an MCP server only
// answers requests, so an assistant finds out what has triggered by asking, with `list_alerts`
// (e.g. from a user-created scheduled task in the host). The Events extension, and what adding it
// would take, is described on `AlertsProvider`.
//
// The server, not the model, decides what may be set: only kinds bet365 allows this customer, only
// on an account that can bet, only conditions that can still happen, and never more than the cap.
// It also writes the alert's wording, so no text from the model reaches a notification.
import * as z from 'zod'
import { Bet365Error } from '../canonical/errors'
import { decimalOf, moneyFromMajor, parsePrice, showPrice } from '../canonical/price'
import { Alert, AlertEvent, AlertKind, type OddsFormat } from '../canonical/schemas'
import type { NewAlert } from '../providers/types'
import type { Scope } from '../auth/scopes'
import { audit } from '../betting/quote'
import { withLock } from '../store'
import { priceAccess, type PricesWithheld } from '../prices'
import { findBet } from './betting'
import { availabilityFor, defineTool, oddsFormatFor, ok, requireCaller, type ToolContext } from './define'
import { timeZoneFor } from '../jurisdiction'

const DAY = 864e5
// A price or event alert lasts until its event starts, however far off that is. An alert on a bet
// lasts until the bet settles; this is only the backstop, so nothing waits for ever: long enough for
// a future that settles months away. Either way the customer is told the date it stops waiting.
const BET_ALERT_DAYS = 365
const DEFAULT_LOOK_BACK_DAYS = 7
/** No bookmaker offers longer than this; a target beyond it could never be reached. */
const LONGEST_PRICE = 1001
/** How long one creation may hold the customer's alert lock: long enough for a slow alerts service. */
export const ALERT_LOCK_SECONDS = 30

/**
 * Alerts are part of the account: where the account can't be used through an assistant, neither can
 * they. Returns the customer's time zone, for the dates they are shown.
 */
async function assertAccountAvailable(ctx: ToolContext) {
  const availability = await availabilityFor(ctx.caller, ctx.providers)
  if (!availability.can.view_account) throw new Bet365Error('JURISDICTION_BLOCKED', availability.reasons.join(' '), { appLink: availability.appLink })
  return timeZoneFor(availability.jurisdiction)
}

/** Alerts about the customer's bets say what those bets are, so they need the scope that shows bets. */
const aboutABet = (kind: AlertKind) => kind === 'bet_settled' || kind === 'cash_out_value'
const canSeeBets = (ctx: ToolContext) => !!ctx.caller?.scopes.includes('bets:read')
/** The scope `create_alert` needs beyond its own for these arguments: the HTTP 403 check and the tool both use it. */
const alertScopes = (args: { kind?: AlertKind }): Scope[] => (args.kind !== undefined && aboutABet(args.kind) ? ['bets:read'] : [])

/**
 * When an alert stops waiting, in words and as a date in the customer's time zone, so nothing
 * lapses unseen: "stops waiting when the event starts, Sun, Nov 23, 2026, 6:00 PM GMT".
 */
function stopsWaiting(a: Pick<Alert, 'kind' | 'expiresAt'>, tz: string) {
  const at = Date.parse(a.expiresAt)
  if (!Number.isFinite(at)) return 'has no end date on record'
  const when = new Date(at).toLocaleString('en-US', { timeZone: tz, weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })
  return aboutABet(a.kind) ? `stops waiting when the bet settles, or on ${when} if it hasn't settled by then` : `stops waiting when the event starts, ${when}`
}

const refuse = (message: string): never => {
  throw new Bet365Error('ALERT_NOT_AVAILABLE', message)
}

/**
 * An alert as the customer reads it now. A price alert's description was written in the odds format
 * of the day it was set ("... reaches <price> or longer"); its target is shown again in the account's
 * current format, from `price`. Where prices may not be shown to the customer now (`withheld`,
 * src/prices.ts) it names no price and carries no target. Every description shown or returned goes
 * through here.
 */
function asShown(a: Alert, format: OddsFormat, withheld?: PricesWithheld): Alert {
  if (a.kind !== 'price' || !a.price) return a
  if (!withheld) return { ...a, description: a.description.replace(/ reaches \S+ or longer$/, ` reaches ${showPrice(a.price, format)} or longer`) }
  const { price: _target, ...rest } = a
  return { ...rest, description: a.description.replace(/ reaches \S+ or longer$/, ' reaches the price the customer set') }
}

const sameAlert = (a: Alert, b: NewAlert) =>
  (a.status === 'active' || a.status === 'paused') && a.kind === b.kind && a.betId === b.betId && a.selectionId === b.selectionId && a.eventId === b.eventId &&
  a.amount?.minor === b.amount?.minor && a.minutesBefore === b.minutesBefore && (a.price && b.price ? decimalOf(a.price) === decimalOf(b.price) : !a.price && !b.price)

export const createAlert = defineTool({
  name: 'create_alert', group: 'Alerts',
  title: 'Set an alert',
  guide: {
    returns:
      'An alert that bet365 sends the customer through its own app, once, when something happens: one of their bets settles (bet_settled), a bet\'s cash out value reaches an amount (cash_out_value), a game is about to start (event_start), or a selection reaches a price or longer (price)',
    when: 'the customer asks to be told when one of those happens, and only then',
    examples: ['tell me when the Chiefs game starts', "let me know if my parlay's cash out hits £50", 'alert me if Arsenal drift to 3.0'],
    caveats:
      'Never suggest one; nothing is posted in this chat and nothing is bet. bet_settled and cash_out_value need betId, event_start needs eventId and price needs selectionId; which kinds this customer may set is in list_alerts',
    notFor: 'reminders about anything outside bet365',
  },
  input: z.object({
    kind: AlertKind,
    betId: z.string().min(1).max(100).optional().describe('The bet id, or the bet reference from the receipt'),
    eventId: z.string().min(1).max(200).optional().describe('For event_start: the game\'s event id, exactly as search_events returned it'),
    selectionId: z.string().min(1).max(200).optional().describe('For price: the selection id, exactly as get_event_markets or get_player_props returned it'),
    price: z.string().min(1).max(20).optional().describe('For price: the odds to reach, as the customer said them: "2.5", "6/4" or "+150"'),
    amount: z.number().positive().max(10_000_000).optional().describe("For cash_out_value: the value to reach, in the account's currency"),
    minutesBefore: z.number().int().min(5).max(1440).optional().describe('For event_start: how long before the start. Default 30'),
  }),
  output: z.object({ alert: Alert, alreadySet: z.boolean().describe('True when the customer already had this exact alert'), delivery: z.string().describe('How bet365 will tell the customer'), message: z.string() }),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  scope: 'account:preferences',
  extraScopes: alertScopes,
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'account:preferences')
    for (const scope of alertScopes(args)) requireCaller(ctx, scope)
    const { account, alerts, betting, odds } = ctx.providers
    const tz = await assertAccountAvailable(ctx)

    // The account's own state first: no alerts for someone who has stepped away from betting.
    const status = (await account.getAccount(caller)).status
    if (status === 'self_excluded') throw new Bet365Error('SELF_EXCLUDED')
    if (status === 'timed_out') throw new Bet365Error('TIMED_OUT')
    if (status !== 'active') throw new Bet365Error('ACCOUNT_RESTRICTED')
    if (!(await alerts.kindsFor(caller)).includes(args.kind)) refuse(`${args.kind.replace(/_/g, ' ')} alerts are not available on this account. The customer can check their notification settings in bet365.`)

    const now = Date.now()
    const format = await oddsFormatFor(ctx)
    let input!: NewAlert
    if (args.kind === 'price') {
      if (!args.selectionId || !args.price) refuse('A price alert needs a selectionId and the price to reach.')
      // A price alert is about bet365's price, and refusing one can name the price as it is now:
      // where prices may not be shown (src/prices.ts), none is set.
      const access = await priceAccess(ctx)
      if (!access.show) throw new Bet365Error(access.withheld.reason === 'check_failed' ? 'UPSTREAM_UNAVAILABLE' : 'JURISDICTION_BLOCKED', `${access.withheld.message} No alert was set.`)
      const target = parsePrice(args.price!) ?? refuse(`"${args.price}" doesn't read as odds. Give them like 2.5, 6/4 or +150.`)
      if (decimalOf(target) > LONGEST_PRICE) refuse(`${args.price} is longer than any price bet365 offers, so it could never be reached. No alert was set.`)
      const current = (await odds.resolveSelections([args.selectionId!])).get(args.selectionId!)
      if (!current) throw new Bet365Error('SELECTION_NOT_FOUND')
      // By the clock too: a feed can still say pre-match after the start time, and the alert would expire before it was set.
      if (current.event.status !== 'pre_match' || !(Date.parse(current.event.startsAt) > now)) refuse(`${current.event.name} has started, so a price alert can't be set on it.`)
      if (decimalOf(current.selection.price) >= decimalOf(target)) refuse(`${current.selection.label} is already ${showPrice(current.selection.price, format)}, which is ${showPrice(target, format)} or longer. No alert was set.`)
      input = {
        kind: 'price',
        description: `${current.selection.label} (${current.event.name}) reaches ${showPrice(target, format)} or longer`,
        selectionId: args.selectionId,
        eventId: current.event.id,
        price: target,
        expiresAt: new Date(Date.parse(current.event.startsAt)).toISOString(),
      }
    } else if (args.kind === 'event_start') {
      if (!args.eventId) refuse('An event alert needs an eventId.')
      const event = (await odds.getEvent(args.eventId!)) ?? refuse('No event with that id. Find it with search_events.')
      const minutesBefore = args.minutesBefore ?? 30
      // Written as "not after" so a start time that doesn't parse refuses too.
      if (event.status !== 'pre_match' || !(Date.parse(event.startsAt) - minutesBefore * 60_000 > now)) refuse(`${event.name} starts in less than ${minutesBefore} minutes or has already started. No alert was set.`)
      input = { kind: 'event_start', description: `${event.name} starts in ${minutesBefore} minutes`, eventId: event.id, minutesBefore, expiresAt: event.startsAt }
    } else {
      if (!args.betId) refuse('This alert needs the betId of one of the customer\'s open bets.')
      const bet = (await findBet(ctx, caller, args.betId!)) ?? refuse('No bet with that id or reference on this account.')
      if (bet.status !== 'open' && bet.status !== 'pending' && bet.status !== 'partially_cashed_out') refuse(`Bet ${bet.reference} has already settled.`)
      const expiresAt = new Date(now + BET_ALERT_DAYS * DAY).toISOString()
      if (args.kind === 'bet_settled') input = { kind: 'bet_settled', description: `Bet ${bet.reference} settles`, betId: bet.betId, expiresAt }
      else {
        if (!args.amount) refuse('A cash out alert needs the amount to reach.')
        const amount = moneyFromMajor(args.amount!, bet.stake.currency)
        if (amount.minor >= bet.potentialReturn.minor) refuse(`Bet ${bet.reference} returns ${bet.potentialReturn.display} if it wins, so its cash out value can't reach ${amount.display}.`)
        const offer = await betting.getCashOutOffer(caller, bet.betId)
        // Not on offer now, it may never be again (a suspended market, a bet type without cash out),
        // and the alert would wait for nothing.
        if (!offer.available) refuse(`Cash out isn't available on bet ${bet.reference} right now.${offer.reason ? ` ${offer.reason.replace(/\.?$/, '.')}` : ''} An alert on its value might never go off, so no alert was set.`)
        if (offer.available && offer.amount && offer.amount.minor >= amount.minor) refuse(`The cash out value of bet ${bet.reference} is already ${offer.amount.display}. No alert was set.`)
        input = { kind: 'cash_out_value', description: `The cash out value of bet ${bet.reference} reaches ${amount.display}`, betId: bet.betId, amount, expiresAt }
      }
    }

    // Looking for the same alert, counting against the cap and creating it happen under one lock
    // per customer. The same tools/call can arrive twice at once (a host retrying, or the model
    // calling in parallel), and without it both would pass the checks and both would create. The
    // lock spans two provider calls, so it is held for up to ALERT_LOCK_SECONDS, not the default 15.
    const made = await withLock(`alert-set:${caller.userId}`, async () => {
      const existing = await alerts.listAlerts(caller)
      // A repeated call (a retry, or the customer asking twice) returns the alert they already have.
      const same = existing.find((a) => sameAlert(a, input))
      if (same) return { alert: same, alreadySet: true }
      const active = existing.filter((a) => a.status === 'active' || a.status === 'paused').length
      if (active >= alerts.maxActive) refuse(`This account already has ${active} alerts waiting, which is the most allowed. Remove one with delete_alert first.`)
      return { alert: await alerts.createAlert(caller, input), alreadySet: false }
    }, ALERT_LOCK_SECONDS)
    if (made.alreadySet) {
      const alert = asShown(made.alert, format)
      const message = `Already set: ${alert.description}. bet365 will tell the customer by ${alerts.delivery}. It ${stopsWaiting(alert, tz)}. [${alert.alertId}]`
      return ok({ alert, alreadySet: true, delivery: alerts.delivery, message }, message)
    }
    const alert = asShown(made.alert, format)
    await audit(caller, 'alert_created', { alertId: alert.alertId, kind: alert.kind })
    const message = `Alert set: ${alert.description}. bet365 will tell the customer once, by ${alerts.delivery}; nothing is posted here. It ${stopsWaiting(alert, tz)}. [${alert.alertId}]`
    return ok({ alert, alreadySet: false, delivery: alerts.delivery, message }, message)
  },
})

export const listAlerts = defineTool({
  name: 'list_alerts', group: 'Alerts',
  title: 'Alerts',
  guide: {
    returns: "The customer's alerts on bet365: those waiting, those that have triggered since a given time (default the last 7 days), and which kinds they may set",
    when: 'the customer asks what alerts they have or whether any have gone off',
    examples: ['what alerts do I have', 'did any of my alerts go off today'],
    caveats: 'A triggered alert is something to report, never a reason to suggest a bet',
    notFor: 'setting an alert (create_alert, when the customer asks)',
    next: 'Remove one with delete_alert and its id',
  },
  input: z.object({ since: z.string().max(40).optional().describe('Only alerts that triggered at or after this time, ISO 8601, e.g. 2026-11-20T09:00:00Z') }),
  output: z.object({
    alerts: z.array(Alert),
    triggered: z.array(AlertEvent).describe('Newest first'),
    kinds: z.array(AlertKind).describe('What this customer may set right now. Empty: none.'),
    delivery: z.string(),
  }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: 'account:preferences',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'account:preferences')
    const { alerts } = ctx.providers
    const tz = await assertAccountAvailable(ctx)
    const sinceMs = args.since ? Date.parse(args.since) : Date.now() - DEFAULT_LOOK_BACK_DAYS * DAY
    if (!Number.isFinite(sinceMs)) throw new Bet365Error('NOT_FOUND', `"${args.since}" is not a time. Give it like 2026-11-20T09:00:00Z.`)
    const since = new Date(sinceMs).toISOString()
    // Alerts about bets only for a connection that may see bets.
    const visible = (kind: AlertKind) => !aboutABet(kind) || canSeeBets(ctx)
    const [all, log, kinds, format, access] = await Promise.all([alerts.listAlerts(caller), alerts.getAlertLog(caller, { since, limit: 50 }), alerts.kindsFor(caller), oddsFormatFor(ctx), priceAccess(ctx)])
    // Where prices may not be shown now (src/prices.ts), a price alert is listed without its price,
    // and what one said when it went off is replaced by why no price is shown. bet365 holds such an
    // alert meanwhile (`AlertsProvider`).
    const withheld = access.show ? undefined : access.withheld
    const mine = all.filter((a) => visible(a.kind)).map((a) => asShown(a, format, withheld))
    const triggered = log.filter((e) => visible(e.kind)).map((e) => (withheld && e.kind === 'price' ? { ...e, message: `A price alert went off. ${withheld.message}` } : e))
    const waiting = mine.filter((a) => a.status === 'active' || a.status === 'paused')
    const onHold = (a: Alert) => (withheld && a.kind === 'price' ? ` (on hold: ${withheld.message})` : ' (on hold: nothing is sent while the account is on a time-out or this kind of alert is switched off)')
    const text = [
      triggered.length ? `Triggered since ${since.slice(0, 16).replace('T', ' ')} UTC:\n${triggered.map((e) => `${e.at.slice(0, 16).replace('T', ' ')} UTC: ${e.message}`).join('\n')}` : `Nothing has triggered since ${since.slice(0, 16).replace('T', ' ')} UTC.`,
      waiting.length ? `Waiting:\n${waiting.map((a) => `${a.description}${a.status === 'paused' ? onHold(a) : ''} [${a.alertId}]: ${stopsWaiting(a, tz)}.`).join('\n')}` : 'No alerts waiting.',
      kinds.length ? `Can be set on this account: ${kinds.map((x) => x.replace(/_/g, ' ')).join(', ')}.` : 'No alerts can be set on this account right now.',
    ].join('\n')
    return ok({ alerts: mine, triggered, kinds, delivery: alerts.delivery }, text)
  },
})

export const deleteAlert = defineTool({
  name: 'delete_alert', group: 'Alerts',
  title: 'Remove an alert',
  guide: {
    returns: "Removes one of the customer's alerts",
    when: 'the customer asks to cancel or remove an alert',
    examples: ['cancel that alert', 'remove my price alert'],
    caveats: 'Takes the id list_alerts gives; safe to repeat',
    notFor: 'setting an alert (create_alert, when the customer asks)',
  },
  input: z.object({ alertId: z.string().min(1).max(100).describe('The alert id, exactly as list_alerts returned it') }),
  output: z.object({ removed: z.boolean(), message: z.string() }),
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  scope: 'account:preferences',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'account:preferences')
    const { alerts } = ctx.providers
    const alert = (await alerts.listAlerts(caller)).find((a) => a.alertId === args.alertId)
    if (!alert || (aboutABet(alert.kind) && !canSeeBets(ctx))) return ok({ removed: false, message: 'There is no alert with that id, so there was nothing to remove.' }, 'There is no alert with that id, so there was nothing to remove.')
    await alerts.deleteAlert(caller, alert.alertId)
    await audit(caller, 'alert_deleted', { alertId: alert.alertId })
    const { description } = asShown(alert, await oddsFormatFor(ctx))
    return ok({ removed: true, message: `Removed: ${description}.` }, `Removed: ${description}.`)
  },
})
