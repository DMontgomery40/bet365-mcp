// Development stand-in for bet365's alerts service. The real one watches continuously and sends a
// push from the bet365 app. This one has no background worker (the server is a set of stateless
// request handlers), so it checks every waiting alert whenever the alerts are read, and "tells the
// customer" by writing to the alert log. It keeps the same promises the real one must (see
// AlertsProvider in ../types.ts): one-shot, deleted on self-exclusion, held during a time-out.
import { Bet365Error } from '../../canonical/errors'
import { decimalOf, showPrice } from '../../canonical/price'
import type { Alert, AlertEvent, AlertKind } from '../../canonical/schemas'
import { getStore, withLock } from '../../store'
import type { AlertsProvider, Caller, NewAlert, OddsProvider } from '../types'
import { SandboxAccounts, SandboxBetting, SandboxSaferGambling } from './index'

const k = { alerts: (u: string) => `alerts:${u}`, log: (u: string) => `alertlog:${u}` }
const KEEP = 200

export class SandboxAlerts implements AlertsProvider {
  readonly maxActive = 20
  readonly delivery = 'a notification from the bet365 app (in this development sandbox there is no app: it only appears in the alert log)'
  private accounts = new SandboxAccounts()
  private safer = new SandboxSaferGambling()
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
    return (await getStore().list<AlertEvent>(k.log(c.userId), KEEP)).filter((e) => e.at >= q.since).slice(0, q.limit)
  }

  private load = async (c: Caller) => (await getStore().get<Alert[]>(k.alerts(c.userId))) ?? []

  /** Bring every alert up to date: what the real service does all the time, done here on read. */
  private async check(c: Caller): Promise<Alert[]> {
    return withLock(`alerts:${c.userId}`, async () => {
      const alerts = await this.load(c)
      if (!alerts.length) return alerts
      const safer = await this.safer.getStatus(c)
      if (safer.selfExcluded) {
        // Gone, not held: nothing may start arriving again when an exclusion ends.
        await getStore().del(k.alerts(c.userId))
        await getStore().del(k.log(c.userId))
        return []
      }
      const held = !!safer.timeOutUntil || (await this.accounts.getAccount(c)).status !== 'active'
      const now = Date.now()
      const next: Alert[] = []
      for (const a of alerts) {
        if (a.status !== 'active' && a.status !== 'paused') next.push(a)
        else if (Date.parse(a.expiresAt) <= now) next.push({ ...a, status: 'expired' })
        else if (held) next.push({ ...a, status: 'paused' })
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

  /** What to tell the customer if the alert's condition holds; undefined while it doesn't; null when it never can. */
  private async happened(c: Caller, a: Alert): Promise<string | null | undefined> {
    if (a.kind === 'price') {
      const now = (await this.odds.resolveSelections([a.selectionId!])).get(a.selectionId!)
      if (!now || now.event.status !== 'pre_match') return null
      if (now.selection.status !== 'open' || decimalOf(now.selection.price) < decimalOf(a.price!)) return undefined
      return `${now.selection.label} (${now.event.name}) is now ${showPrice(now.selection.price, (await this.accounts.getAccount(c)).oddsFormat)}.`
    }
    if (a.kind === 'event_start') {
      const event = await this.odds.getEvent(a.eventId!)
      if (!event || event.status !== 'pre_match') return null
      const minutes = Math.ceil((Date.parse(event.startsAt) - Date.now()) / 60_000)
      if (minutes <= 0) return null
      return minutes <= a.minutesBefore! ? `${event.name} starts in ${minutes} minute${minutes === 1 ? '' : 's'}.` : undefined
    }
    const bet = await this.betting.getBet(c, a.betId!)
    if (!bet) return null
    const open = bet.status === 'open' || bet.status === 'pending' || bet.status === 'partially_cashed_out'
    if (a.kind === 'bet_settled') return open ? undefined : `Bet ${bet.reference} has settled: ${bet.status.replace(/_/g, ' ')}${bet.returned?.minor ? `, returned ${bet.returned.display}` : ''}.`
    if (!open) return null
    const offer = await this.betting.getCashOutOffer(c, bet.betId)
    return offer.available && offer.amount && offer.amount.minor >= a.amount!.minor ? `The cash out value of bet ${bet.reference} is now ${offer.amount.display}.` : undefined
  }
}
