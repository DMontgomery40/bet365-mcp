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
    priceRegion: 'bet365 New Jersey',
    availability: notSignedIn,
  },
  event: { event: ev, markets: [ml, spread, total], priceRegion: 'bet365 New Jersey', availability: notSignedIn },
  props: {
    player: 'Bo Nix',
    event: ev,
    markets: [
      { name: 'Bo Nix TD Passes', stat: 'TD Passes', line: 1.5, status: 'open', selections: [sel('p1', 'Over 1.5', 'Bo Nix Over 1.5 TD Passes', 1.8), sel('p2', 'Under 1.5', 'Bo Nix Under 1.5 TD Passes', 2.0)] },
      { name: 'Bo Nix Passing Yards', stat: 'Passing Yards', line: 222.5, status: 'open', selections: [sel('p3', 'Over 222.5', 'Bo Nix Over 222.5 Passing Yards', 1.86), sel('p4', 'Under 222.5', 'Bo Nix Under 222.5 Passing Yards', 1.95)] },
    ],
    priceRegion: 'bet365 New Jersey',
  },
  slip: {
    quote: {
      betType: 'parlay', betCount: 1,
      legs: [{ label: 'Denver Broncos to win', eventName: ev.name, price: price(1.16) }, { label: 'Pittsburgh Steelers to win', eventName: 'Pittsburgh Steelers @ Philadelphia Eagles', price: price(1.47) }],
      combinedPrice: price(1.71), totalStake: usd(1000), potentialReturn: usd(1745), boost: { description: 'Parlay Boost +5% on winnings', extraReturn: usd(35) }, warnings: [],
    },
    availability: { reasons: [] },
  },
  receipt: { status: 'pending_approval', approveUrl: 'https://www.bet365.com', quote: { legs: [{ label: 'Denver Broncos -10.5' }], totalStake: usd(2000), potentialReturn: usd(3820) } },
  bets: { bets: [{ betType: 'parlay', reference: 'A1B2C3D4E5', status: 'open', legs: [{ label: 'Denver Broncos to win' }, { label: 'Pittsburgh Steelers to win' }], stake: usd(1000), potentialReturn: usd(1710) }] },
  balance: { account: { jurisdiction: 'US-NJ' }, balance: { total: usd(48_250), withdrawable: usd(45_000), bonusBets: usd(1_000) }, assistantAllowance: { enabled: true, paused: false, remainingToday: usd(7_500) }, links: { deposit: '#', withdraw: '#', saferGambling: '#' }, availability: { reasons: [] } },
  promos: {
    promotions: [
      { title: 'Parlay Boost', optInRequired: false, terms: { summary: 'Pre-match parlays of 2+ legs. Boost paid in cash on top of winnings.' } },
      { title: 'NFL Early Payout', optInRequired: false, terms: { summary: 'Money line singles paid as winners if your team goes 17 points ahead.' } },
    ],
    bonusBets: [{ amount: usd(1_000) }],
  },
}
