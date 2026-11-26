// Sample tool results for the website's card gallery (rendered without a host).
import { money, price } from '../canonical/price'

const usd = (minor: number) => money(minor, 'USD')
const ev = { id: 'E1', sport: 'american_football', league: { name: 'NFL' }, name: 'Las Vegas Raiders @ Denver Broncos', home: { name: 'Denver Broncos', shortName: 'Broncos' }, away: { name: 'Las Vegas Raiders', shortName: 'Raiders' }, startsAt: '2026-11-22T21:05:00Z', status: 'pre_match', kickoff: 'Sun, Nov 22, 4:05 PM EST' }
const sel = (id: string, name: string, label: string, d: number) => ({ id, name, label, price: price(d), status: 'open' })
const ml = { id: 'E1:ml', type: 'moneyline', name: 'Money Line', isMainLine: true, status: 'open', selections: [sel('a', 'Raiders', 'Las Vegas Raiders to win', 5.5), sel('h', 'Broncos', 'Denver Broncos to win', 1.16)] }
const spread = { id: 'E1:spread', type: 'spread', name: 'Spread', isMainLine: true, status: 'open', selections: [sel('s1', 'Broncos -10.5', 'Denver Broncos -10.5', 1.91), sel('s2', 'Raiders +10.5', 'Las Vegas Raiders +10.5', 1.91)] }
const total = { id: 'E1:total', type: 'total', name: 'Total Points', isMainLine: true, status: 'open', selections: [sel('o', 'Over 44.5', 'Over 44.5', 1.87), sel('u', 'Under 44.5', 'Under 44.5', 1.95)] }
const notSignedIn = { reasons: [] }

export const SAMPLES: Record<string, unknown> = {
  events: {
    events: [
      { ...ev, headline: [ml, total] },
      { id: 'E2', league: { name: 'NBA' }, name: 'Sacramento Kings @ Los Angeles Lakers', startsAt: '2026-11-21T03:30:00Z', status: 'in_play', inPlay: { score: { home: 61, away: 48 } }, headline: [{ ...ml, type: 'moneyline', selections: [sel('k', 'Kings', 'Kings', 7.25), sel('l', 'Lakers', 'Lakers', 1.1)] }] },
    ],
    priceRegion: 'Synthetic demo',
    availability: notSignedIn,
  },
  event: { event: ev, markets: [ml, spread, total], priceRegion: 'Synthetic demo', availability: notSignedIn },
  props: {
    player: 'Bo Nix',
    event: ev,
    markets: [
      {
        name: 'Bo Nix Passing Yards Milestones',
        stat: 'Passing Yards',
        status: 'open',
        selections: [
          sel('py1', '200+', 'Bo Nix 200+ Passing Yards', 1.44),
          sel('py2', '225+', 'Bo Nix 225+ Passing Yards', 1.77),
          sel('py3', '250+', 'Bo Nix 250+ Passing Yards', 2.35),
          sel('py4', '275+', 'Bo Nix 275+ Passing Yards', 3.4),
          sel('py5', '300+', 'Bo Nix 300+ Passing Yards', 5.25),
        ],
      },
      { name: 'Bo Nix TD Passes', stat: 'TD Passes', line: 1.5, status: 'open', selections: [sel('p1', 'Over 1.5', 'Bo Nix Over 1.5 TD Passes', 1.8), sel('p2', 'Under 1.5', 'Bo Nix Under 1.5 TD Passes', 2.0)] },
    ],
    priceRegion: 'Synthetic demo',
  },
  slip: {
    quote: {
      betType: 'parlay', betCount: 1,
      legs: [{ label: 'Denver Broncos to win', eventName: ev.name, price: price(1.16) }, { label: 'Pittsburgh Steelers to win', eventName: 'Pittsburgh Steelers @ Philadelphia Eagles', price: price(1.47) }],
      combinedPrice: price(1.71), totalStake: usd(1000), potentialReturn: usd(1740), boost: { description: 'Parlay Boost +5% on winnings', extraReturn: usd(35) }, warnings: [],
    },
    availability: { reasons: [] },
  },
  receipt: { status: 'pending_approval', demo: true, quote: { legs: [{ label: 'Denver Broncos -10.5' }], totalStake: usd(2000), potentialReturn: usd(3820) } },
  bets: { bets: [{ betType: 'parlay', reference: 'A1B2C3D4E5', status: 'open', legs: [{ label: 'Denver Broncos to win' }, { label: 'Pittsburgh Steelers to win' }], stake: usd(1000), potentialReturn: usd(1705) }] },
  balance: { account: {}, balance: { total: usd(48_250), withdrawable: usd(45_000), bonusBets: usd(1_000) }, assistantAllowance: { enabled: true, paused: false, remainingToday: usd(7_500) }, availability: { reasons: [] } },
  // The sports card reads its markets from the result's `_meta`, so its sample is the whole result.
  sports: {
    structuredContent: {
      matched: { kind: 'team', name: 'Denver Broncos' },
      fixture: { eventId: 'E1', name: ev.name, sport: ev.sport, league: 'NFL', home: ev.home.name, away: ev.away.name, startsAt: ev.startsAt, localStartTime: ev.kickoff, status: 'pre_match' },
      fixtures: [],
      otherMatches: [],
      didYouMean: [],
      timeZone: 'America/New_York',
      markets: { shownOn: 'card', count: 3 },
    },
    _meta: { 'com.bet365/card': { markets: { E1: [ml, spread, total] }, priceRegion: 'Synthetic demo', inPlayPrices: true, notes: [] } },
  },
  promos: {
    promotions: [
      { title: 'Synthetic parlay reward', optInRequired: false, terms: { summary: 'Sample reward for interface review only.' } },
      { title: 'Synthetic early payout', optInRequired: false, terms: { summary: 'Sample terms; no live offer or eligibility is implied.' } },
    ],
    bonusBets: [{ amount: usd(1_000) }],
  },
}
