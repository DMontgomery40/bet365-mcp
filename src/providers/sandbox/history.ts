// A synthetic season of settled bets for a development account, so bet history, the statement,
// the activity summary and get_betting_review have something to show before bet365's services are
// wired. Nothing here is a real bet or a real result: every bet is marked `sandbox:history` and
// its reference starts with H. The same account always gets the same season.
import { money, parlayPrice, parlayReturn, price, returnFor } from '../../canonical/price'
import type { Bet, MarketType, Sport, Transaction } from '../../canonical/schemas'

const DAY = 864e5

// A small deterministic generator, so an account's history doesn't change between requests.
function seeded(seed: string) {
  let h = 2166136261
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return () => {
    h = (h + 0x6d2b79f5) | 0
    let t = Math.imul(h ^ (h >>> 15), 1 | h)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Competition {
  sport: Sport
  league: string
  weight: number
  draw: boolean
  teams: string[]
  total: number
  /** Handicap lines this competition is bet at; none means no spread market. */
  spreads: number[]
}

const COMPETITIONS: Competition[] = [
  { sport: 'soccer', league: 'Premier League', weight: 34, draw: true, total: 2.5, spreads: [], teams: ['Arsenal', 'Chelsea', 'Liverpool', 'Manchester City', 'Newcastle United', 'Aston Villa', 'Tottenham Hotspur', 'Brighton'] },
  { sport: 'soccer', league: 'Champions League', weight: 12, draw: true, total: 2.5, spreads: [], teams: ['Real Madrid', 'Bayern Munich', 'Inter Milan', 'Paris Saint-Germain', 'Barcelona', 'Benfica'] },
  { sport: 'american_football', league: 'NFL', weight: 18, draw: false, total: 44.5, spreads: [-7.5, -6.5, -3.5, -2.5, 2.5, 3.5, 6.5], teams: ['Kansas City Chiefs', 'Buffalo Bills', 'Philadelphia Eagles', 'Dallas Cowboys', 'Baltimore Ravens', 'Detroit Lions'] },
  { sport: 'basketball', league: 'NBA', weight: 14, draw: false, total: 224.5, spreads: [-8.5, -5.5, -2.5, 2.5, 5.5], teams: ['Boston Celtics', 'Denver Nuggets', 'Los Angeles Lakers', 'Milwaukee Bucks', 'New York Knicks', 'Oklahoma City Thunder'] },
  { sport: 'ice_hockey', league: 'NHL', weight: 8, draw: false, total: 5.5, spreads: [-1.5, 1.5], teams: ['Toronto Maple Leafs', 'Edmonton Oilers', 'New York Rangers', 'Florida Panthers', 'Colorado Avalanche', 'Boston Bruins'] },
  { sport: 'cricket', league: 'T20 Blast', weight: 6, draw: false, total: 320.5, spreads: [], teams: ['Surrey', 'Lancashire', 'Somerset', 'Hampshire', 'Yorkshire', 'Kent'] },
  { sport: 'rugby_union', league: 'Premiership Rugby', weight: 8, draw: false, total: 47.5, spreads: [-10.5, -6.5, -3.5, 3.5, 6.5], teams: ['Saracens', 'Leicester Tigers', 'Bath', 'Harlequins', 'Northampton Saints', 'Exeter Chiefs'] },
]

const STAKES = [200, 500, 500, 1000, 1000, 1000, 1500, 2000, 2500, 5000]
const PARLAY_STAKES = [200, 500, 500, 1000, 1000, 2000]
/** The share of fair value a price pays: the bookmaker's margin, so results average a small loss. */
const MARGIN = 0.955

export interface SeededHistory {
  bets: Bet[]
  deposits: { at: string; minor: number }[]
}

/** The account's synthetic season: about four months of settled bets ending shortly before it opened. */
export function seededHistory(userId: string, currency: string, openedAt: string): SeededHistory {
  const rand = seeded(`history:${userId}`)
  const pick = <T,>(items: T[]) => items[Math.floor(rand() * items.length)]
  const between = (lo: number, hi: number) => lo + rand() * (hi - lo)
  // The season stops two days before the account opened, so nothing in it settled "just now".
  const end = Date.parse(openedAt) - 2 * DAY
  const total = COMPETITIONS.reduce((s, c) => s + c.weight, 0)
  const competition = () => {
    let r = rand() * total
    for (const c of COMPETITIONS) if ((r -= c.weight) < 0) return c
    return COMPETITIONS[0]
  }

  const leg = (startsAt: number, inPlay: boolean, n: number) => {
    const c = competition()
    const home = pick(c.teams)
    const away = pick(c.teams.filter((t) => t !== home))
    const eventName = c.draw ? `${home} v ${away}` : `${away} @ ${home}`
    const roll = rand()
    let marketType: MarketType
    let label: string
    let line: number | undefined
    let decimal: number
    if (roll < 0.5 || (roll >= 0.8 && !c.draw && !c.spreads.length)) {
      marketType = c.draw ? 'result_1x2' : 'moneyline'
      const side = c.draw && rand() < 0.18 ? 'Draw' : rand() < 0.6 ? home : away
      label = side === 'Draw' ? 'Draw' : `${side} to win`
      decimal = side === 'Draw' ? between(3.1, 4.2) : side === home ? between(1.4, 2.6) : between(1.9, 4.5)
    } else if (roll < 0.8) {
      marketType = 'total'
      line = c.total
      label = `${rand() < 0.55 ? 'Over' : 'Under'} ${c.total}`
      decimal = between(1.8, 2.05)
    } else if (c.draw) {
      marketType = 'both_teams_to_score'
      label = `Both teams to score: ${rand() < 0.6 ? 'Yes' : 'No'}`
      decimal = between(1.62, 2.2)
    } else {
      marketType = 'spread'
      line = pick(c.spreads)
      label = `${line < 0 ? home : away} ${line > 0 ? '+' : ''}${line}`
      decimal = between(1.87, 1.95)
    }
    const taken = price(decimal)
    const won = rand() < MARGIN / taken.decimal
    return {
      selectionId: `H|${n}|${Math.floor(rand() * 1e9).toString(36)}`,
      eventId: `H|${Math.floor(startsAt / 6e5).toString(36)}|${c.league.slice(0, 3)}`,
      marketId: `H|${n}|${marketType}`,
      eventName,
      label,
      price: taken,
      inPlay,
      startsAt: new Date(startsAt).toISOString(),
      sport: c.sport,
      league: c.league,
      marketType,
      line,
      result: (won ? 'won' : 'lost') as 'won' | 'lost' | 'void',
      // Prices drift a little before the off: sometimes the price taken beat the close, sometimes not.
      closingPrice: inPlay ? undefined : price(Math.max(1.02, taken.decimal * between(0.94, 1.06))),
    }
  }

  const bets: Bet[] = []
  const count = 110 + Math.floor(rand() * 30)
  for (let i = 0; i < count; i++) {
    const startsAt = end - rand() * 118 * DAY
    const parlay = rand() < 0.3
    const inPlay = !parlay && rand() < 0.14
    const legs = Array.from({ length: parlay ? 2 + Math.floor(rand() * 3) : 1 }, (_, j) => leg(startsAt + j * 3 * 3600e3, inPlay, i * 10 + j))
    const stake = money(pick(parlay ? PARLAY_STAKES : STAKES), currency)
    const prices = legs.map((l) => l.price)
    const potentialReturn = parlay ? parlayReturn(stake, prices) : returnFor(stake, prices[0])
    const placedAt = inPlay ? startsAt + between(10, 80) * 6e4 : startsAt - between(1, 30) * 3600e3
    const settledAt = Math.max(...legs.map((l) => Date.parse(l.startsAt))) + 2.5 * 3600e3
    let status: Bet['status'] = legs.every((l) => l.result === 'won') ? 'won' : 'lost'
    let returned = status === 'won' ? potentialReturn : money(0, currency)
    const fate = rand()
    if (fate < 0.02) {
      status = 'void'
      returned = stake
      for (const l of legs) l.result = 'void'
    } else if (fate < 0.07 && !inPlay) {
      // Cashed out before the end, for somewhere between half the stake and a little under the full return.
      status = 'cashed_out'
      returned = money(Math.min(potentialReturn.minor - 1, Math.round(stake.minor * between(0.5, 1.5))), currency)
    }
    bets.push({
      betId: `H${String(i).padStart(4, '0')}${Math.floor(rand() * 1e6).toString(36)}`,
      reference: `H${String(100000 + i).slice(1)}${String(Math.floor(rand() * 900 + 100))}`,
      betType: parlay ? 'parlay' : 'single',
      status,
      legs,
      stake,
      price: parlay ? parlayPrice(prices) : prices[0],
      potentialReturn,
      returned,
      placedAt: new Date(placedAt).toISOString(),
      settledAt: new Date(settledAt).toISOString(),
      cashOut: { available: false },
      bonusBetUsed: false,
      channel: 'sandbox:history',
    })
  }
  bets.sort((a, b) => Date.parse(b.placedAt) - Date.parse(a.placedAt))
  // The deposits that paid for the season, so the statement and the activity summary add up.
  const deposits = [112, 84, 56, 28].map((daysAgo) => ({ at: new Date(end - daysAgo * DAY).toISOString(), minor: 15_000 }))
  return { bets, deposits }
}

/** The statement lines the season implies: stakes out, returns in, and the deposits behind them. */
export function seededTransactions(h: SeededHistory, currency: string): Transaction[] {
  const out: Transaction[] = []
  for (const b of h.bets) {
    const what = `${b.betType.replace(/_/g, ' ')}: ${b.legs.map((l) => l.label).join(' + ')}`
    out.push({ id: `T${b.betId}S`, type: 'bet', amount: money(-b.stake.minor, currency), at: b.placedAt, reference: b.reference, description: what })
    if (b.returned?.minor) out.push({ id: `T${b.betId}R`, type: b.status === 'cashed_out' ? 'cash_out' : b.status === 'void' ? 'refund' : 'win', amount: b.returned, at: b.settledAt!, reference: b.reference, description: b.status === 'cashed_out' ? 'Cash out' : b.status === 'void' ? 'Void bet: stake returned' : `Winnings: ${what}` })
  }
  for (const d of h.deposits) out.push({ id: `TD${Date.parse(d.at).toString(36)}`, type: 'deposit', amount: money(d.minor, currency), at: d.at, description: 'Deposit' })
  return out
}
