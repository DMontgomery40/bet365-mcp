// Development stand-in for bet365's alerts service. The real one watches continuously and sends a
// push from the bet365 app. This one has no background worker (the server is a set of stateless
// request handlers), so it checks every waiting alert whenever the alerts are read, and "tells the
// customer" by writing to the alert log. It keeps the promises the real one must (see
// AlertsProvider in ../types.ts) as far as reading on demand allows: one-shot; held during a
// time-out and while the customer has that kind of alert switched off; and the alerts and their log
// deleted on self-exclusion, at that moment, by setSandboxSelfExclusion (./index.ts). Every read
// also deletes them while an exclusion or an account closure is in force: a second line of defence
// for a record written some other way, and the only one for a closure, which the sandbox never makes.
// A price alert also waits while bet365's prices may not be shown to the customer (`priceAccess`,
// src/prices.ts): it is about a price, so it is neither checked nor sent then.
import { Bet365Error } from '../../canonical/errors'
import { decimalOf, showPrice } from '../../canonical/price'
import type { Alert, AlertEvent, AlertKind } from '../../canonical/schemas'
import { getStore, withLock } from '../../store'
import { priceAccess } from '../../prices'
import type { AlertsProvider, Caller, NewAlert, OddsProvider, Providers } from '../types'
import { SandboxAccounts, SandboxBetting, SandboxLocation, SandboxSaferGambling } from './index'

const k = { alerts: (u: string) => `alerts:${u}`, log: (u: string) => `alertlog:${u}` }
const KEEP = 200

export class SandboxAlerts implements AlertsProvider {
  readonly maxActive = 20
  readonly delivery = 'a notification from the bet365 app (in this development sandbox there is no app: it only appears in the alert log)'
  private accounts = new SandboxAccounts()
  private safer = new SandboxSaferGambling()
  private location = new SandboxLocation()
  private betting: SandboxBetting
  constructor(private odds: OddsProvider) {
    this.betting = new SandboxBetting(odds)
  }

  async kindsFor(c: Caller): Promise<AlertKind[]> {
    if ((await this.accounts.getAccount(c)).status !== 'active') return []
    // The sandbox's one consent switch stands in for bet365's contact preferences.
    return (await this.accounts.suggestionsAllowed(c)) ? ['bet_settled', 'cash_out_value', 'event_start', 'price'] : ['bet_settled', 'cash_out_value']
  }

  async createAlert(c: Caller, input: NewAlert): Promise<Alert> {
    return withLock(`alerts:${c.userId}`, async () => {
      const alerts = await this.load(c)
      const alert: Alert = { ...input, alertId: `AL${crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()}`, status: 'active', createdAt: new Date().toISOString() }
      await getStore().set(k.alerts(c.userId), [alert, ...alerts].slice(0, KEEP))
      return alert
    })
  }

  async listAlerts(c: Caller): Promise<Alert[]> {
    return this.check(c)
  }

  async deleteAlert(c: Caller, alertId: string): Promise<void> {
    await withLock(`alerts:${c.userId}`, async () => {
      const alerts = await this.load(c)
      if (!alerts.some((a) => a.alertId === alertId)) throw new Bet365Error('NOT_FOUND', 'No alert with that id.')
      await getStore().set(k.alerts(c.userId), alerts.filter((a) => a.alertId !== alertId))
    })
  }

  async getAlertLog(c: Caller, q: { since: string; limit: number }): Promise<AlertEvent[]> {
    await this.check(c)
    // As instants: compared as text, 10:00:00Z would come after 10:00:00.123Z.
    const since = Date.parse(q.since)
    return (await this.log(c)).filter((e) => Date.parse(e.at) >= since).slice(0, q.limit)
  }

  private load = async (c: Caller) => (await getStore().get<Alert[]>(k.alerts(c.userId))) ?? []
  private log = (c: Caller) => getStore().list<AlertEvent>(k.log(c.userId), KEEP)

  /** Bring every alert up to date: what the real service does all the time, done here on read. */
  private async check(c: Caller): Promise<Alert[]> {
    return withLock(`alerts:${c.userId}`, async () => {
      // Self-exclusion or a closed account first, whether or not anything is waiting: the alerts
      // and the record of what was sent both go, and nothing may start arriving again when the
      // exclusion ends or the account is reopened.
      const safer = await this.safer.getStatus(c)
      const status = (await this.accounts.getAccount(c)).status
      if (safer.selfExcluded || status === 'closed') {
        await getStore().del(k.alerts(c.userId))
        await getStore().del(k.log(c.userId))
        return []
      }
      const alerts = await this.load(c)
      if (!alerts.length) return alerts
      const held = !!safer.timeOutUntil || status !== 'active'
      // Kinds the customer may no longer be sent (consent withdrawn since the alert was set) wait too.
      const allowed = held ? [] : await this.kindsFor(c)
      // The same rule as every tool (`priceAccess`), which reads only the account and the location;
      // if it ever reads more, it fails closed (`check_failed`) and price alerts wait.
      const pricesShown = !held && alerts.some((a) => a.kind === 'price') && (await priceAccess({ caller: c, providers: { account: this.accounts, location: this.location } as unknown as Providers })).show
      // One alert, one message: an alert already in the log is never written to it again, even if
      // saving its new status failed the last time round.
      const told = new Set((await this.log(c)).map((e) => e.alertId))
      const now = Date.now()
      const next: Alert[] = []
      for (const a of alerts) {
        if (a.status !== 'active' && a.status !== 'paused') next.push(a)
        else if (told.has(a.alertId)) next.push({ ...a, status: 'triggered', triggeredAt: a.triggeredAt ?? new Date(now).toISOString() })
        else if (Date.parse(a.expiresAt) <= now) next.push({ ...a, status: 'expired' })
        else if (held || !allowed.includes(a.kind) || (a.kind === 'price' && !pricesShown)) next.push({ ...a, status: 'paused' })
        else next.push(await this.evaluate(c, { ...a, status: 'active' }))
      }
      await getStore().set(k.alerts(c.userId), next)
      return next
    })
  }

  /** One waiting alert against the world as it is now. A failed lookup leaves it waiting. */
  private async evaluate(c: Caller, a: Alert): Promise<Alert> {
    try {
      const message = await this.happened(c, a)
      if (message === undefined) return a
      if (message === null) return { ...a, status: 'expired' }
      const at = new Date().toISOString()
      await getStore().push(k.log(c.userId), { alertId: a.alertId, kind: a.kind, at, message } satisfies AlertEvent, KEEP)
      return { ...a, status: 'triggered', triggeredAt: at }
    } catch {
      return a
    }
  }

  /**
   * What to tell the customer if the alert's condition holds; undefined while it doesn't; null
   * when it never can. Only something known ends an alert (the game has started, the bet has
   * settled). A lookup that comes back empty is treated as "not now": a feed that misses one
   * answer must not cost the customer their alert, and every alert has an expiry anyway.
   */
  private async happened(c: Caller, a: Alert): Promise<string | null | undefined> {
    if (a.kind === 'price') {
      const now = (await this.odds.resolveSelections([a.selectionId!])).get(a.selectionId!)
      if (!now) return undefined
      if (now.event.status !== 'pre_match') return null
      // A price is only there to be had when its market is open as well as the selection.
      if (now.market.status !== 'open' || now.selection.status !== 'open' || decimalOf(now.selection.price) < decimalOf(a.price!)) return undefined
      return `${now.selection.label} (${now.event.name}) is now ${showPrice(now.selection.price, (await this.accounts.getAccount(c)).oddsFormat)}.`
    }
    if (a.kind === 'event_start') {
      const event = await this.odds.getEvent(a.eventId!)
      if (!event) return undefined
      if (event.status !== 'pre_match') return null
      const minutes = Math.ceil((Date.parse(event.startsAt) - Date.now()) / 60_000)
      if (minutes <= 0) return null
      return minutes <= a.minutesBefore! ? `${event.name} starts in ${minutes} minute${minutes === 1 ? '' : 's'}.` : undefined
    }
    const bet = await this.betting.getBet(c, a.betId!)
    if (!bet) return undefined
    const open = bet.status === 'open' || bet.status === 'pending' || bet.status === 'partially_cashed_out'
    if (a.kind === 'bet_settled') return open ? undefined : `Bet ${bet.reference} has settled: ${bet.status.replace(/_/g, ' ')}${bet.returned?.minor ? `, returned ${bet.returned.display}` : ''}.`
    if (!open) return null
    const offer = await this.betting.getCashOutOffer(c, bet.betId)
    return offer.available && offer.amount && offer.amount.minor >= a.amount!.minor ? `The cash out value of bet ${bet.reference} is now ${offer.amount.display}.` : undefined
  }
}
