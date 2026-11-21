// A fixed odds provider for tests: two NFL games and one Premier League game, with prices that
// tests can move to exercise price-change handling.
import { price } from '../src/canonical/price'
import type { Event, Market, Selection } from '../src/canonical/schemas'
import type { EventQuery, OddsProvider, ResolvedSelection } from '../src/providers/types'
import { teamMatches } from '../src/lib/names'

const soon = (h: number) => new Date(Date.now() + h * 3600e3).toISOString()

function event(id: string, home: string, away: string, sport: Event['sport'], league: string, hours: number): Event {
  return { id, sport, league: { name: league }, name: `${away} @ ${home}`, home: { name: home, shortName: home.split(' ').at(-1) }, away: { name: away, shortName: away.split(' ').at(-1) }, startsAt: soon(hours), status: hours > 0 ? 'pre_match' : 'in_play', marketCount: 4 }
}

export class FixtureOdds implements OddsProvider {
  readonly name = 'fixture'
  readonly priceRegion = 'bet365'
  readonly capabilities = { sports: ['american_football', 'soccer'] as Event['sport'][], inPlayPrices: true, playerProps: true, alternateLines: false, sameGameParlayPricing: false, teaserPricing: false, futures: false, priceHistory: false, racing: false }
  events: Event[] = [
    event('E1', 'Denver Broncos', 'Las Vegas Raiders', 'american_football', 'NFL', 48),
    event('E2', 'Philadelphia Eagles', 'Pittsburgh Steelers', 'american_football', 'NFL', 50),
    event('E3', 'Manchester City', 'Fulham', 'soccer', 'Premier League', 26),
  ]
  prices: Record<string, number> = {
    'E1|ml|home': 1.16, 'E1|ml|away': 5.5, 'E1|spread|home': 1.91, 'E1|spread|away': 1.91, 'E1|total|over': 1.87, 'E1|total|under': 1.95,
    'E1|prop:nix:td|over': 2.25, 'E1|prop:nix:td|under': 1.62,
    'E2|ml|home': 2.75, 'E2|ml|away': 1.47, 'E2|total|over': 1.91, 'E2|total|under': 1.91,
    'E3|ml|home': 1.3, 'E3|ml|draw': 5.75, 'E3|ml|away': 9.5,
  }

  private markets(e: Event): Market[] {
    const sel = (key: string, name: string, label: string, side: Selection['side'], line?: number): Selection | null =>
      this.prices[`${e.id}|${key}`] ? { id: `${e.id}|${key}`, marketId: `${e.id}:${key.split('|')[0]}`, eventId: e.id, name, label, side, line, price: price(this.prices[`${e.id}|${key}`]), status: 'open' } : null
    const m = (key: string, type: Market['type'], name: string, sels: (Selection | null)[], extra: Partial<Market> = {}): Market => ({ id: `${e.id}:${key}`, eventId: e.id, type, name, period: 'full_game', status: 'open', inPlay: e.status === 'in_play', isMainLine: true, sameGameParlayEligible: true, cashOutEligible: true, selections: sels.filter((s): s is Selection => !!s), ...extra })
    const out = [
      m('ml', e.sport === 'soccer' ? 'result_1x2' : 'moneyline', 'Money Line', [sel('ml|away', e.away.shortName!, `${e.away.name} to win`, 'away'), sel('ml|draw', 'Draw', 'Draw', 'draw'), sel('ml|home', e.home.shortName!, `${e.home.name} to win`, 'home')]),
      m('spread', 'spread', 'Spread', [sel('spread|home', `${e.home.shortName} -10.5`, `${e.home.name} -10.5`, 'home', -10.5), sel('spread|away', `${e.away.shortName} +10.5`, `${e.away.name} +10.5`, 'away', 10.5)], { line: 10.5 }),
      m('total', 'total', 'Total Points', [sel('total|over', 'Over 44.5', 'Over 44.5', 'over', 44.5), sel('total|under', 'Under 44.5', 'Under 44.5', 'under', 44.5)], { line: 44.5 }),
      m('prop:nix:td', 'player_prop', 'Bo Nix TD Passes Over/Under 1.5', [sel('prop:nix:td|over', 'Over 1.5', 'Bo Nix Over 1.5 TD Passes', 'over', 1.5), sel('prop:nix:td|under', 'Under 1.5', 'Bo Nix Under 1.5 TD Passes', 'under', 1.5)], { player: { name: 'Bo Nix' }, stat: 'TD Passes', isMainLine: undefined }),
    ]
    return out.filter((x) => x.selections.length)
  }

  async searchEvents(q: EventQuery) {
    return this.events
      .filter((e) => !q.text || teamMatches(q.text, e.home.name) || teamMatches(q.text, e.away.name))
      .filter((e) => !q.sport || e.sport === q.sport)
      // No status, or 'all', is every state; otherwise only events in the state asked for.
      .filter((e) => !q.status || q.status === 'all' || e.status === q.status)
      .slice(0, q.limit ?? 25)
  }
  async getEvent(id: string) {
    return this.events.find((e) => e.id === id) ?? null
  }
  async getMarkets(id: string, q: { types?: Market['type'][] } = {}) {
    const e = await this.getEvent(id)
    return e ? this.markets(e).filter((m) => !q.types?.length || q.types.includes(m.type)) : []
  }
  async resolveSelections(ids: string[]) {
    const out = new Map<string, ResolvedSelection>()
    for (const e of this.events) for (const market of this.markets(e)) for (const selection of market.selections) if (ids.includes(selection.id)) out.set(selection.id, { selection, market, event: e })
    return out
  }
  async findPlayerProps(q: { player: string }) {
    if (!/n[i|e]x|nicks/i.test(q.player)) return { matches: [], didYouMean: [] }
    const e = this.events[0]
    return { matches: [{ player: 'Bo Nix', event: e, markets: this.markets(e).filter((m) => m.type === 'player_prop') }], didYouMean: [] }
  }
}
