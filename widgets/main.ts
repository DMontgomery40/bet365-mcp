// Single MCP Apps view renderer bundled into every `ui://bet365/*.html` card (`data-widget` picks
// the view). Receives each tool's `CallToolResult` (`structuredContent`, `isError`, `_meta`) from
// the host via `ui/notifications/tool-result` and talks back through `./bridge.ts` (`tools/call`,
// `ui/open-link`, `ui/message`). Cards display data and link out; they never place bets or take
// payment (Claude also does not support purchases in interactive views as of November 2026).
// - `ui/notifications/tool-result`:
//   https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L1145-L1155
// - Claude interactive connectors FAQ: https://support.claude.com/en/articles/13454812-use-interactive-connectors-in-claude
import { callTool, connect, on, openLink, sendMessage } from './bridge'

type Any = Record<string, any>
const root = document.getElementById('root')!
const kind = document.body.dataset.widget ?? 'event'

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const when = (e: Any) =>
  e.status === 'in_play'
    ? `<span class="live">LIVE${e.inPlay?.score ? ` ${esc(e.inPlay.score.away)}-${esc(e.inPlay.score.home)}` : ''}</span>`
    : esc(e.kickoff ?? new Date(e.startsAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }))

// Prices arrive in `structuredContent` in all three formats; `src/server.ts` tells the card which
// one this customer reads via `_meta["com.bet365/oddsFormat"]` (outside `outputSchema`; see
// `src/oddsFormat.ts`). Error details arrive in `_meta["com.bet365/error"]` because error
// results carry no `structuredContent`. Decimal until told: it reads the same everywhere.
let oddsFormat = 'decimal'
const FORMAT_KEY = 'com.bet365/oddsFormat'
const ERROR_KEY = 'com.bet365/error'
// The sports card's markets, prices, price region, notes and help line (`CardData` in
// src/tools/lookup.ts) travel here, never in `structuredContent`, which the model reads.
const CARD_KEY = 'com.bet365/card'
const odds = (p?: Any) => {
  if (!p) return ''
  if (oddsFormat === 'american' && p.american) return esc(p.american)
  if (oddsFormat === 'fractional' && p.fractional) return esc(p.fractional)
  const s = String(p.decimal)
  return esc(/\.\d{2,}$/.test(s) ? s : Number(p.decimal).toFixed(2))
}

const pill = (s: Any) =>
  `<button class="pill${s.status !== 'open' ? ' off' : ''}" data-say="${esc(s.label)}" ${s.status !== 'open' ? 'disabled' : ''}><span>${esc(s.name)}</span><b>${odds(s.price)}</b></button>`

const market = (m: Any) => `<section class="market"><h3>${esc(m.name)}${m.status !== 'open' ? ' <em>suspended</em>' : ''}</h3><div class="pills">${m.selections.map(pill).join('')}</div></section>`

const brandLogo = '__BET365_LOGO_DATA__'
const header = (title: string, sub = '') => `<header><div class="logo"><img src="${brandLogo}" alt="bet365" width="91" height="20"></div><div><div class="title">${title}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div></header>`

const notes = (a?: Any) => (a?.reasons?.length ? `<p class="notice">${a.reasons.map(esc).join(' ')}</p>` : '')

const region = (r?: string) => (r ? `<footer>Prices: ${esc(r)}. Odds can change.</footer>` : '')

/**
 * Where prices may not be shown (`pricesWithheld`, src/prices.ts) the result has no markets and
 * says why: the card shows that reason in place of the prices line and the availability notes.
 */
const pricesFoot = (d: Any) => (d.pricesWithheld?.message ? `<p class="notice">${esc(d.pricesWithheld.message)}</p>` : region(d.priceRegion) + notes(d.availability))

const money = (m?: Any) => esc(m?.display ?? '')

/**
 * What a bet's status at bet365 means for the customer. Mirrors `betOutcome` in
 * src/betting/quote.ts, which the card can't import: change the two together.
 */
const betOutcome = (b: Any): { status: string; title: string; text: string } =>
  b.status === 'rejected' ? { status: 'failed', title: 'Not placed', text: `bet365 did not accept bet ${b.reference}. Nothing was staked.` }
  : b.status === 'pending' ? { status: 'pending_acceptance', title: 'Not accepted yet', text: `Bet ${b.reference} is with bet365 and not accepted yet. It isn't placed until bet365 accepts it.` }
  : { status: 'placed', title: 'Bet placed', text: `Placed: reference ${b.reference}.` }

/** Sent to bet365 with the answer lost: say exactly that, never "pending" or "nothing happened". */
const notConfirmed = (d: Any) =>
  header('Not confirmed') + `<p class="notice">${esc(d.message)}</p>` + (d.approveUrl ? `<button class="go" data-open="${esc(d.approveUrl)}">Open approval page</button>` : '')

/** What a cash-out style request asked for (the result's `kind`), for the card's title. */
const ASKED: Any = { cash_out: ['Approve cash out', 'Cashed out', 'Cash out'], edit: ['Approve edit', 'Bet edited', 'Edit bet'], auto_cash_out: ['Approve Auto Cash Out', 'Auto Cash Out', 'Auto Cash Out'] }

/**
 * The sports card (sports_lookup). It leads with the answer to the question (the fixture and its
 * start time, or LIVE with the score and clock), then bet365's markets from `_meta[CARD_KEY]`. With
 * no card data the markets were held back (src/sportsCards.ts): the card then shows the fixture and
 * the score only, with no logo, no prices and nothing else about betting.
 */
function sportsView(d: Any, meta?: Any): string {
  const c: Any | undefined = meta?.[CARD_KEY]
  const markets: Any = c?.markets ?? {}
  const top = (title: string, sub = '') => (c ? header(title, sub) : `<header><div><div class="title">${title}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div></header>`)
  const f: Any | undefined = d.fixture
  const list: Any[] = d.fixtures ?? []
  const asked = d.matched?.name ? esc(d.matched.name) : ''
  if (!f && !list.length)
    return top(asked || 'No game found') + `<p>${d.didYouMean?.length ? `No exact match. Did you mean ${d.didYouMean.map(esc).join(', ')}?` : 'No live or upcoming game found.'}</p>`

  /** Start time, or LIVE with the score in the order the game is named and the clock. */
  const state = (g: Any) => {
    if (g.status === 'pre_match') return esc(g.localStartTime)
    if (g.status === 'cancelled') return 'Cancelled'
    const sides: [unknown, unknown][] = [[g.home, g.score?.home], [g.away, g.score?.away]]
    if (/ @ /.test(String(g.name))) sides.reverse()
    const score = g.score ? ` ${sides.map(([t, n]) => `${esc(t)} ${esc(n)}`).join(' · ')}` : ''
    const clock = [g.period, g.clock].filter(Boolean).map(esc).join(' ')
    const label = g.status === 'finished' ? 'Final' : g.status === 'suspended' ? 'Suspended' : '<span class="live">LIVE</span>'
    return `${label}${score}${clock ? ` · ${clock}` : ''}`
  }
  const game = (g: Any, pills = '') => `<article class="event"><div class="teams">${esc(g.name)}</div><div class="sub">${esc(g.league)} · ${state(g)}</div>${pills}</article>`

  let body: string
  let title: string
  let sub = ''
  if (f) {
    const own = markets[f.eventId] ?? []
    const player = d.matched?.kind === 'player'
    title = asked || esc(f.name)
    sub = f.status === 'pre_match' ? (player || d.matched?.kind === 'team' ? 'Next game' : esc(f.league)) : 'Playing now'
    body = game(f) + (player ? own.map((m: Any) => market({ ...m, name: (m.stat ?? m.name) + (m.line != null ? ` ${m.line}` : '') })) : own.map(market)).join('')
    // Before the game, as on the event card: the request goes in the customer's message box.
    if (c && f.status === 'pre_match') body += `<div class="links"><button data-ask="Check the latest team news for ${esc(f.name)}">Check team news</button></div>`
  } else {
    title = asked
    const live = list.filter((g) => g.status !== 'pre_match').length
    sub = [live ? `${live} live` : '', `${list.length - live} coming up`].filter(Boolean).join(' · ')
    body = list.map((g) => game(g, (markets[g.eventId] ?? []).map((m: Any) => `<div class="pills">${m.selections.map(pill).join('')}</div>`).join(''))).join('')
  }
  if (!c) return top(title, sub) + body

  const shown = Object.values(markets).some((ms: any) => ms?.length)
  const h = c.helpline
  const foot = [shown && c.priceRegion ? `Prices: ${esc(c.priceRegion)}. Odds can change.` : '', h?.name ? `Help: ${esc(h.name)}${h.phone && !String(h.name).includes(h.phone) ? ` ${esc(h.phone)}` : ''}${h.url ? ` ${esc(h.url)}` : ''}` : ''].filter(Boolean).join(' ')
  return (
    top(title, sub) +
    body +
    (foot ? `<footer>${foot}</footer>` : '') +
    (c.notes?.length ? `<p class="notice">${c.notes.map(esc).join(' ')}</p>` : '') +
    // The one quiet control: it puts the request in the customer's message box, in their words.
    `<div class="links"><button data-ask="Please stop showing me bet365 cards when I ask about sports">Don't show these cards</button></div>`
  )
}

const VIEWS: Record<string, (d: Any, meta?: Any) => string> = {
  sports: sportsView,

  events: (d) =>
    header('Events', `${d.events?.length ?? 0} on bet365`) +
    (d.events ?? [])
      .map((e: Any) => {
        const ml = e.headline?.find((m: Any) => m.type === 'moneyline' || m.type === 'result_1x2')
        return `<article class="event" data-event="${esc(e.id)}"><div class="row"><div><div class="teams">${esc(e.name)}</div><div class="sub">${esc(e.league?.name)} · ${when(e)}</div></div></div>${ml ? `<div class="pills">${ml.selections.map(pill).join('')}</div>` : ''}</article>`
      })
      .join('') +
    pricesFoot(d),

  event: (d) =>
    header(esc(d.event?.name), `${esc(d.event?.league?.name)} · ${when(d.event ?? {})}`) +
    (d.markets ?? []).filter((m: Any) => m.isMainLine !== false).map(market).join('') +
    // Before the game only, and never pushed: pressing it puts the request in the customer's
    // message box for them to send. The assistant then looks with its own search (the rules for
    // that are in skills/bet365-team-news); the card and the server look nothing up.
    (d.event?.status === 'pre_match' && d.event?.name ? `<div class="links"><button data-ask="Check the latest team news for ${esc(d.event.name)}">Check team news</button></div>` : '') +
    pricesFoot(d),

  props: (d) =>
    d.player
      ? header(esc(d.player), `${esc(d.event?.name)} · ${when(d.event ?? {})}`) + (d.markets ?? []).map((m: Any) => market({ ...m, name: m.stat + (m.line != null ? ` ${m.line}` : '') })).join('') + pricesFoot({ pricesWithheld: d.pricesWithheld, priceRegion: d.priceRegion })
      : header('Player props') + `<p>${d.didYouMean?.length ? `Did you mean ${d.didYouMean.map(esc).join(', ')}?` : esc(d.note ?? 'No props found.')}</p>` + pricesFoot({ pricesWithheld: d.pricesWithheld }),

  slip: (d) => {
    const q = d.quote ?? {}
    return (
      header('Bet slip', esc(q.betType === 'single' && q.betCount > 1 ? `${q.betCount} singles` : String(q.betType ?? '').replace(/_/g, ' '))) +
      `<div class="slip">${(q.legs ?? []).map((l: Any) => `<div class="leg"><div><div class="teams">${esc(l.label)}</div><div class="sub">${esc(l.eventName)}</div></div><b>${odds(l.price)}</b></div>`).join('')}
      ${q.combinedPrice ? `<div class="line"><span>Odds</span><b>${odds(q.combinedPrice)}</b></div>` : ''}
      <div class="line"><span>Stake${q.bonusBet ? ' (bonus bet)' : ''}</span><b>${money(q.totalStake)}</b></div>
      ${q.boost ? `<div class="line"><span>${esc(q.boost.description)}</span><b>+${money(q.boost.extraReturn)}</b></div>` : ''}
      <div class="line big"><span>Potential return</span><b>${money(q.potentialReturn)}</b></div></div>` +
      (q.warnings ?? []).map((w: string) => `<p class="sub">${esc(w)}</p>`).join('') +
      `<p class="sub">Not placed. Development approval is on this prototype's confirmation page.</p>` +
      notes(d.availability)
    )
  },

  receipt: (d) => {
    if (d.status === 'pending_approval')
      return (
        header(d.demo ? 'Development approval preview' : 'Approval pending') +
        `<p>${esc(d.quote ? `${d.quote.legs.map((l: Any) => l.label).join(' + ')} · ${d.quote.totalStake.display} to return ${d.quote.potentialReturn.display}` : '')}</p>` +
        (d.demo ? '<p class="notice">Synthetic preview. No customer approval or wager is available.</p>' : d.approveUrl ? `<button class="go" data-open="${esc(d.approveUrl)}">Open approval page</button>` : '<p class="notice">Waiting for approval.</p>') +
        `<p class="sub">Nothing is placed until approval completes.</p>`
      )
    if (d.status === 'unresolved') return notConfirmed(d)
    if (d.status && d.status !== 'placed' && !d.bet) return header('Bet') + `<p>${esc(d.message)}</p>`
    const b = d.bet
    if (!b) return header('Bet') + `<p>${esc(d.message)}</p>`
    // The bet's own status says what to call it: a refused or not-yet-accepted bet is never "placed".
    const o = betOutcome(b)
    if (o.status === 'failed') return header(o.title, `Ref ${esc(b.reference)}`) + `<p class="notice">${esc(o.text)}</p>`
    return header(o.title, `Ref ${esc(b.reference)}`) + (o.status === 'placed' ? '' : `<p class="notice">${esc(o.text)}</p>`) + `<div class="slip">${b.legs.map((l: Any) => `<div class="leg"><div class="teams">${esc(l.label)}</div><b>${odds(l.price)}</b></div>`).join('')}<div class="line"><span>Stake</span><b>${money(b.stake)}</b></div><div class="line big"><span>Potential return</span><b>${money(b.potentialReturn)}</b></div></div>`
  },

  bets: (d) => {
    if (d.review) {
      const r = d.review
      const date = (iso: string) => new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })
      const signed = (m?: Any) => (!m ? '' : m.minor > 0 ? `+${money(m)}` : money(m))
      const tone = (minor?: number) => (typeof minor !== 'number' || minor === 0 ? '' : minor > 0 ? ' pos' : ' neg')
      const rows = (by: string) => {
        const list = (r.breakdown ?? []).filter((g: Any) => g.by === by)
        const maxAbs = Math.max(1, ...list.map((g: Any) => Math.abs(g.net?.minor ?? 0)))
        return list
          .map((g: Any) => {
            const minor = g.net?.minor ?? 0
            const pct = Math.max(4, Math.round((Math.abs(minor) / maxAbs) * 100))
            return `<div class="bar-row"><div class="line"><span>${esc(g.label)} <em>· ${esc(g.bets)} bets (${esc(g.won)}W-${esc(g.lost)}L)</em></span><b class="${tone(minor).trim()}">${signed(g.net)}</b></div><div class="bar-track"><i class="bar-fill${tone(minor)}" style="width:${pct}%"></i></div></div>`
          })
          .join('')
      }
      if (!r.bets) return header('Betting review', `${esc(date(r.from))} to ${esc(date(r.to))}`) + '<p>No settled bets in this period.</p>'
      const roiPct = r.staked?.minor > 0 ? (r.net.minor / r.staked.minor) * 100 : null
      const roi = roiPct == null ? '—' : `${roiPct > 0 ? '+' : ''}${roiPct.toFixed(1)}%`
      const decided = (r.won ?? 0) + (r.lost ?? 0)
      const winRate = decided > 0 ? `${Math.round((r.won / decided) * 100)}%` : '—'
      const clv = r.closingPrice?.legs ? `${Math.round((r.closingPrice.better / r.closingPrice.legs) * 100)}%` : null
      const thirdTile = clv
        ? `<div><span>Beat close (CLV)</span><b>${esc(clv)}</b><small>${esc(r.closingPrice.better)}/${esc(r.closingPrice.legs)} legs</small></div>`
        : r.averageStake
          ? `<div><span>Avg stake</span><b>${money(r.averageStake)}</b></div>`
          : `<div><span>Settled</span><b>${esc(r.bets)}</b></div>`
      const timingRows = (r.breakdown ?? []).filter((g: Any) => g.by === 'timing')
      const standouts = [
        r.biggestWin ? `<div class="line"><div><div>Biggest win</div><div class="sub">${esc(r.biggestWin.description)}</div></div><b class="pos">${signed(r.biggestWin.net)}</b></div>` : '',
        r.biggestLoss ? `<div class="line"><div><div>Biggest loss</div><div class="sub">${esc(r.biggestLoss.description)}</div></div><b class="neg">${signed(r.biggestLoss.net)}</b></div>` : '',
        r.longestLosingRun != null ? `<div class="line"><span>Longest losing run</span><b>${esc(r.longestLosingRun)} bets</b></div>` : '',
        r.averageStake && clv ? `<div class="line"><span>Average stake</span><b>${money(r.averageStake)}</b></div>` : '',
      ].filter(Boolean).join('')
      return (
        header('Betting review', `${esc(date(r.from))} to ${esc(date(r.to))}`) +
        `<div class="tiles"><div><span>Staked</span><b>${money(r.staked)}</b></div><div><span>Returned</span><b>${money(r.returned)}</b></div><div><span>Net result</span><b class="${tone(r.net?.minor).trim()}">${signed(r.net)}</b></div></div>` +
        `<div class="tiles sub-tiles"><div><span>ROI</span><b class="${tone(r.net?.minor).trim()}">${esc(roi)}</b></div><div><span>Win rate</span><b>${esc(winRate)}</b><small>${esc(r.won)}W · ${esc(r.lost)}L</small></div>${thirdTile}</div>` +
        `<div class="line"><span>${esc(r.bets)} settled bets</span><b>Won ${esc(r.won)} · Lost ${esc(r.lost)}${r.cashedOut ? ` · Cashed out ${esc(r.cashedOut)}` : ''}</b></div>` +
        (standouts ? `<section class="market"><h3>Standouts &amp; variance</h3>${standouts}</section>` : '') +
        `<section class="market"><h3>By sport</h3>${rows('sport')}</section><section class="market"><h3>By bet type</h3>${rows('bet_type')}</section>` +
        (timingRows.length > 1 ? `<section class="market"><h3>Pre-match vs in-play</h3>${rows('timing')}</section>` : '') +
        `<div class="links"><button data-open="${esc(r.saferGamblingUrl)}">Safer gambling tools</button></div>` +
        `<footer>Past bets only. Net result is returned minus staked.</footer>`
      )
    }
    if (d.offer) return header('Cash out', '') + (d.offer.available ? `<div class="line big"><span>Cash out now</span><b>${money(d.offer.amount)}</b></div><p class="sub">Offers change with the game.</p>` : `<p>${esc(d.offer.reason)}</p>`)
    // Named for what was asked: a cash out, an Edit Bet or an Auto Cash Out change.
    const asked = ASKED[d.kind] ?? ASKED.cash_out
    if (d.status === 'pending_approval') return header(asked[0]) + `<p>${esc(d.message)}</p>${d.approveUrl ? `<button class="go" data-open="${esc(d.approveUrl)}">Open approval page</button>` : ''}`
    if (d.status === 'unresolved') return notConfirmed(d)
    if (d.bet) return header(d.status === 'cashed_out' || d.status === 'edited' || d.status === 'set' ? asked[1] : asked[2], `Ref ${esc(d.bet.reference)}`) + `<p>${esc(d.message)}</p>`
    if (d.status && d.message && !d.bets) return header(asked[2]) + `<p>${esc(d.message)}</p>`
    return (
      header('My bets', `${d.bets?.length ?? 0}`) +
      ((d.bets ?? []).map((b: Any) => `<article class="event"><div class="row"><div><div class="teams">${b.legs.map((l: Any) => esc(l.label)).join(' + ')}</div><div class="sub">${esc(String(b.betType).replace(/_/g, ' '))} · Ref ${esc(b.reference)} · ${esc(String(b.status).replace(/_/g, ' '))}</div></div><b>${money(b.stake)}</b></div><div class="line"><span>${b.returned ? 'Returned' : 'Potential return'}</span><b>${money(b.returned ?? b.potentialReturn)}</b></div></article>`).join('') || '<p>No bets.</p>') +
      // Always there and never pushed: the customer presses it if they want it. It puts the
      // request in their message box; nothing is sent or looked up until they send it.
      `<div class="links"><button data-ask="Review how my bets have gone this season">Review my season</button></div>`
    )
  },

  balance: (d) => {
    // get_account with view allowance: the allowance alone, with no balance to show.
    if (d.allowance) {
      const a = d.allowance
      return (
        header('Assistant allowance') +
        `<div class="line"><span>Betting through assistants</span><b>${!a.enabled ? 'Off' : a.paused ? 'Paused' : `${money(a.remainingToday)} left today`}</b></div>` +
        (a.enabled ? `<div class="line"><span>Per slip</span><b>${money(a.perBet)}</b></div><div class="line"><span>Per day</span><b>${money(a.perDay)}</b></div><div class="line"><span>Used today</span><b>${money(a.usedToday)}</b></div>` : '') +
        `<footer>Set by the customer in bet365. Every bet is approved on bet365.</footer>`
      )
    }
    if (d.status && !d.balance) {
      const s = d.status
      return header('Safer gambling') + (s.limits.length ? s.limits.map((l: Any) => `<div class="line"><span>${esc(({ day: 'Daily', week: 'Weekly', month: 'Monthly' } as Any)[l.period] ?? l.period)} ${esc(l.type)} limit</span><b>${money(l.amount)}</b></div>`).join('') : '<p>No limits set.</p>') + (s.timeOutUntil ? `<p class="notice">Time-out until ${esc(new Date(s.timeOutUntil).toLocaleString())}</p>` : '') + `<footer>${esc(s.helpline?.name)} ${esc(s.helpline?.phone ?? '')}</footer>`
    }
    const b = d.balance ?? {}
    return (
      header('Balance', esc(d.account?.jurisdiction ?? '')) +
      `<div class="tiles"><div><span>Balance</span><b>${money(b.total)}</b></div><div><span>Withdrawable</span><b>${money(b.withdrawable)}</b></div><div><span>Bonus bets</span><b>${money(b.bonusBets)}</b></div></div>` +
      (d.assistantAllowance
        ? `<div class="line"><span>Assistant allowance</span><b>${d.assistantAllowance.enabled && !d.assistantAllowance.paused ? `${money(d.assistantAllowance.remainingToday)} left today` : d.assistantAllowance.paused ? 'Paused' : 'Off'}</b></div>`
        : '') +
      (d.links ? `<div class="links"><button data-open="${esc(d.links.deposit)}">Deposit</button><button data-open="${esc(d.links.withdraw)}">Withdraw</button><button data-open="${esc(d.links.saferGambling)}">Safer gambling</button></div>` : '') +
      notes(d.availability)
    )
  },

  // Bound to list_promotions (`promotions`, `bonusBets`; with promotionId, `promotion`), opt_in_promotion
  // (`promotion`, and the opt-in's `message`), get_bet_boosts (`boosts`) and list_bonus_bets
  // (`bonusBets`). It says there is nothing only when nothing came back and no reason was given.
  promos: (d) => {
    const promo = (p: Any) => `<article class="event"><div class="teams">${esc(p.title)}${p.optInRequired ? ` <em>${p.optedIn ? 'opted in' : 'opt-in'}</em>` : ''}</div><div class="sub">${esc(p.terms?.summary)}</div></article>`
    const boost = (b: Any) => `<article class="event"><div class="teams">${esc(b.label)}</div><div class="sub">${esc(b.eventName)} · ${odds(b.price)} boosted to <b>${odds(b.boostedPrice)}</b></div></article>`
    const shown = [...(d.promotions ?? []).map(promo), ...(d.promotion ? [promo(d.promotion)] : []), ...(d.boosts ?? []).map(boost), ...(d.bonusBets ?? []).map((b: Any) => `<div class="line"><span>Bonus bet</span><b>${money(b.amount)}</b></div>`)]
    const none = d.boosts ? 'No boosts right now.' : d.bonusBets && !d.promotions ? 'No bonus bets.' : 'No promotions right now.'
    return (
      header('Promotions') +
      shown.join('') +
      (d.message ? `<p class="notice">${esc(d.message)}</p>` : '') +
      (shown.length || d.message || d.pricesWithheld ? '' : `<p>${none}</p>`) +
      pricesFoot({ pricesWithheld: d.pricesWithheld }) +
      `<footer>Terms apply. Age limits vary by location. Gamble responsibly.</footer>`
    )
  },
}

/** The tool result's plain text blocks, joined by newlines. */
const resultText = (r?: Any) => (r?.content ?? []).map((c: Any) => c?.text ?? '').filter(Boolean).join('\n').trim()

/** What a failed call said, without its leading error code: "QUOTE_EXPIRED: The quote expired." */
const errorText = (r?: Any) => resultText(r).replace(/^[A-Z][A-Z_]+: /, '')

function render(data: Any | undefined, isError?: boolean, meta?: Any, result?: Any) {
  if (meta?.[FORMAT_KEY]) oddsFormat = meta[FORMAT_KEY]
  // A failed call has no structured result. What went wrong is in `_meta` (fail() in
  // src/tools/define.ts), and in the result's text for a host that does not pass `_meta` on.
  if (isError || meta?.[ERROR_KEY]) {
    root.innerHTML = header('bet365') + `<p class="notice">${esc(meta?.[ERROR_KEY]?.message || errorText(result) || 'Something went wrong.')}</p>`
    return
  }
  // If a host mounts the card without passing `structuredContent` (e.g. a host that delivers only
  // `content` TextContent), show the result's own text rather than rendering an empty view that
  // would falsely say "No game found", "No bets." or "No promotions right now."
  if (data === undefined) {
    const text = resultText(result)
    root.innerHTML = (kind === 'sports' && !meta?.[CARD_KEY] ? '' : header('bet365')) + `<p class="plain">${esc(text || 'No details returned.')}</p>`
    return
  }
  root.innerHTML = (VIEWS[kind] ?? VIEWS.event)(data, meta ?? {})
  if (kind === 'receipt' && data && STILL_OPEN.includes(data.status) && data.quote?.quoteId && !data.demo) watchApproval(data.quote.quoteId)
}

/** Receipt states that can still change by themselves, so the card keeps checking them. */
const STILL_OPEN = ['pending_approval', 'unresolved', 'pending_acceptance']

// A bet waiting for approval is approved out-of-band (on bet365). The card polls `get_bet_status`
// via bridge `tools/call` (forwarded by the host with the user's token; requires
// `openai/widgetAccessible: true` in `src/platforms/chatgpt.ts` for legacy ChatGPT compatibility)
// and updates to the receipt or failure reason automatically. It keeps checking while the answer
// can still change: waiting for approval, sent with no answer yet (the server looks again on each
// check), or with bet365 and not accepted yet.
let approvalTimer: ReturnType<typeof setInterval> | undefined
function watchApproval(quoteId: string) {
  if (window.parent === window) return
  clearInterval(approvalTimer)
  let checks = 0
  approvalTimer = setInterval(async () => {
    if (++checks > 36) {
      // Three minutes; quotes last two. What's on screen can't be trusted from here, so say so.
      clearInterval(approvalTimer)
      root.innerHTML = header('Bet') + `<p class="notice">This card has stopped checking this bet. Ask for the bet's status to see whether it was placed.</p>`
      return
    }
    try {
      const r = await callTool('get_bet_status', { quoteId })
      if (r.isError) {
        // The card can no longer tell (signed out, say). It must not go on saying "pending" about a
        // bet that may by now be placed: stop, and send the customer to ask.
        clearInterval(approvalTimer)
        root.innerHTML = header('Bet') + `<p class="notice">This card can't check this bet any more. Ask for the bet's status to see whether it was placed.</p>`
        return
      }
      const s = (r.structuredContent ?? {}) as Any
      if (!s.status || s.status === 'pending_approval') return
      if (STILL_OPEN.includes(s.status)) {
        // Show where it stands now and go on checking (render() would start the count again).
        if (r._meta?.[FORMAT_KEY]) oddsFormat = r._meta[FORMAT_KEY]
        root.innerHTML = VIEWS.receipt(s)
        return
      }
      clearInterval(approvalTimer)
      render(s, false, r._meta, r)
    } catch {
      // A check that fails just means we try again at the next one.
    }
  }, 5000)
}

/** A failed lookup leaves what was on screen, with the reason above it. */
const showFailure = (r?: Any) => root.insertAdjacentHTML('afterbegin', `<p class="notice">${esc(r?._meta?.[ERROR_KEY]?.message || errorText(r) || 'That event could not be opened.')}</p>`)

root.addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest('[data-open],[data-say],[data-ask],[data-event]') as HTMLElement | null
  if (!t) return
  if (t.dataset.open) void openLink(t.dataset.open)
  // A request in the customer's own words, for them to send: the card never acts on it itself.
  else if (t.dataset.ask) void sendMessage(t.dataset.ask)
  // Tapping a price asks the assistant about it, in the customer's own words; it never bets.
  else if (t.dataset.say) void sendMessage(`Add ${t.dataset.say} to a bet slip`)
  else if (t.dataset.event && kind === 'events')
    void callTool('get_event_markets', { eventId: t.dataset.event }).then(
      (r) => {
        if (r._meta?.[FORMAT_KEY]) oddsFormat = r._meta[FORMAT_KEY]
        // A failed lookup leaves the list of events on screen, with the reason above it.
        if (r.isError || !r.structuredContent?.event) return showFailure(r)
        root.innerHTML = VIEWS.event(r.structuredContent as Any)
      },
      // The host refused the call, or it timed out: the same, with the general reason.
      () => showFailure(),
    )
})

// Register `tool-result` before calling `connect()` so the host's first notification (sent once
// `ui/notifications/initialized` arrives) is never missed.
on('ui/notifications/tool-result', (r: Any) => render(r?.structuredContent, r?.isError, r?._meta, r))
// The sports card may turn out to be one with its markets held back, so it doesn't open on the logo.
root.innerHTML = kind === 'sports' ? '<p class="sub">Loading…</p>' : header('bet365', 'Loading…')
if (window.parent !== window) void connect({ name: 'bet365', version: '0.1.0' }).catch(() => {})

// The website's gallery renders cards from sample data without a host. A sample is a tool's
// structured content or, for a card that also reads `_meta` (the sports card), the whole result.
;(window as unknown as { bet365Render?: typeof render }).bet365Render = (data, isError, meta, result) =>
  meta === undefined && data && typeof data === 'object' && 'structuredContent' in data ? render(data.structuredContent, isError, data._meta, data) : render(data, isError, meta, result)
