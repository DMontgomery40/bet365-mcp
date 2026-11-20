// One renderer for every bet365 card (MCP Apps). The host gives us the tool result; we draw it.
// Cards display and link out. They never place bets or move money: that happens on bet365.
import { callTool, connect, on, openLink, sendMessage } from './bridge'

type Any = Record<string, any>
const root = document.getElementById('root')!
const kind = document.body.dataset.widget ?? 'event'

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const when = (e: Any) =>
  e.status === 'in_play'
    ? `<span class="live">LIVE${e.inPlay?.score ? ` ${e.inPlay.score.away}-${e.inPlay.score.home}` : ''}</span>`
    : esc(e.kickoff ?? new Date(e.startsAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }))

const pill = (s: Any) =>
  `<button class="pill${s.status !== 'open' ? ' off' : ''}" data-say="${esc(s.label)}" ${s.status !== 'open' ? 'disabled' : ''}><span>${esc(s.name)}</span><b>${esc(s.price.american)}</b></button>`

const market = (m: Any) => `<section class="market"><h3>${esc(m.name)}${m.status !== 'open' ? ' <em>suspended</em>' : ''}</h3><div class="pills">${m.selections.map(pill).join('')}</div></section>`

const brandLogo = '__BET365_LOGO_DATA__'
const header = (title: string, sub = '') => `<header><div class="logo"><img src="${brandLogo}" alt="bet365" width="91" height="20"></div><div><div class="title">${title}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div></header>`

const notes = (a?: Any) => (a?.reasons?.length ? `<p class="notice">${a.reasons.map(esc).join(' ')}</p>` : '')

const region = (r?: string) => (r ? `<footer>Prices: ${esc(r)}. Odds can change.</footer>` : '')

const money = (m?: Any) => esc(m?.display ?? '')

const VIEWS: Record<string, (d: Any) => string> = {
  events: (d) =>
    header('Events', `${d.events?.length ?? 0} on bet365`) +
    (d.events ?? [])
      .map((e: Any) => {
        const ml = e.headline?.find((m: Any) => m.type === 'moneyline' || m.type === 'result_1x2')
        return `<article class="event" data-event="${esc(e.id)}"><div class="row"><div><div class="teams">${esc(e.name)}</div><div class="sub">${esc(e.league?.name)} · ${when(e)}</div></div></div>${ml ? `<div class="pills">${ml.selections.map(pill).join('')}</div>` : ''}</article>`
      })
      .join('') +
    region(d.priceRegion) +
    notes(d.availability),

  event: (d) => header(esc(d.event?.name), `${esc(d.event?.league?.name)} · ${when(d.event ?? {})}`) + (d.markets ?? []).filter((m: Any) => m.isMainLine !== false).map(market).join('') + region(d.priceRegion) + notes(d.availability),

  props: (d) =>
    d.player
      ? header(esc(d.player), `${esc(d.event?.name)} · ${when(d.event ?? {})}`) + (d.markets ?? []).map((m: Any) => market({ ...m, name: m.stat + (m.line != null ? ` ${m.line}` : '') })).join('') + region(d.priceRegion)
      : header('Player props') + `<p>${d.didYouMean?.length ? `Did you mean ${d.didYouMean.map(esc).join(', ')}?` : esc(d.note ?? 'No props found.')}</p>`,

  slip: (d) => {
    const q = d.quote ?? {}
    return (
      header('Bet slip', esc(q.betType === 'single' && q.betCount > 1 ? `${q.betCount} singles` : String(q.betType ?? '').replace(/_/g, ' '))) +
      `<div class="slip">${(q.legs ?? []).map((l: Any) => `<div class="leg"><div><div class="teams">${esc(l.label)}</div><div class="sub">${esc(l.eventName)}</div></div><b>${esc(l.price.american)}</b></div>`).join('')}
      ${q.combinedPrice ? `<div class="line"><span>Odds</span><b>${esc(q.combinedPrice.american)}</b></div>` : ''}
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
    if (d.status && d.status !== 'placed' && !d.bet) return header('Bet') + `<p>${esc(d.message)}</p>`
    const b = d.bet
    if (!b) return header('Bet') + `<p>${esc(d.message)}</p>`
    return header('Bet placed', `Ref ${esc(b.reference)}`) + `<div class="slip">${b.legs.map((l: Any) => `<div class="leg"><div class="teams">${esc(l.label)}</div><b>${esc(l.price.american)}</b></div>`).join('')}<div class="line"><span>Stake</span><b>${money(b.stake)}</b></div><div class="line big"><span>Potential return</span><b>${money(b.potentialReturn)}</b></div></div>`
  },

  bets: (d) => {
    if (d.offer) return header('Cash out', '') + (d.offer.available ? `<div class="line big"><span>Cash out now</span><b>${money(d.offer.amount)}</b></div><p class="sub">Offers change with the game.</p>` : `<p>${esc(d.offer.reason)}</p>`)
    if (d.status === 'pending_approval') return header('Approve cash out') + `<p>${esc(d.message)}</p>${d.approveUrl ? `<button class="go" data-open="${esc(d.approveUrl)}">Open approval page</button>` : ''}`
    if (d.bet) return header(d.status === 'cashed_out' ? 'Cashed out' : 'Cash out', `Ref ${esc(d.bet.reference)}`) + `<p>${esc(d.message)}</p>`
    return (
      header('My bets', `${d.bets?.length ?? 0}`) +
      ((d.bets ?? []).map((b: Any) => `<article class="event"><div class="row"><div><div class="teams">${b.legs.map((l: Any) => esc(l.label)).join(' + ')}</div><div class="sub">${esc(String(b.betType).replace(/_/g, ' '))} · Ref ${esc(b.reference)} · ${esc(String(b.status).replace(/_/g, ' '))}</div></div><b>${money(b.stake)}</b></div><div class="line"><span>Potential return</span><b>${money(b.potentialReturn)}</b></div></article>`).join('') || '<p>No bets.</p>')
    )
  },

  balance: (d) => {
    if (d.status && !d.balance) {
      const s = d.status
      return header('Safer gambling') + (s.limits.length ? s.limits.map((l: Any) => `<div class="line"><span>${esc(l.period)}ly ${esc(l.type)} limit</span><b>${money(l.amount)}</b></div>`).join('') : '<p>No limits set.</p>') + (s.timeOutUntil ? `<p class="notice">Time-out until ${esc(new Date(s.timeOutUntil).toLocaleString())}</p>` : '') + `<footer>${esc(s.helpline?.name)} ${esc(s.helpline?.phone ?? '')}</footer>`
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

  promos: (d) =>
    header('Promotions') +
    ((d.promotions ?? []).map((p: Any) => `<article class="event"><div class="teams">${esc(p.title)}${p.optInRequired ? ` <em>${p.optedIn ? 'opted in' : 'opt-in'}</em>` : ''}</div><div class="sub">${esc(p.terms?.summary)}</div></article>`).join('') || '<p>No promotions right now.</p>') +
    (d.bonusBets ?? []).map((b: Any) => `<div class="line"><span>Bonus bet</span><b>${money(b.amount)}</b></div>`).join('') +
    `<footer>Terms apply. Age limits vary by location. Gamble responsibly.</footer>`,
}

function render(data: Any | undefined, isError?: boolean) {
  if (isError || data?.error) {
    root.innerHTML = header('bet365') + `<p class="notice">${esc(data?.error?.message ?? 'Something went wrong.')}</p>`
    return
  }
  root.innerHTML = (VIEWS[kind] ?? VIEWS.event)(data ?? {})
}

root.addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest('[data-open],[data-say],[data-event]') as HTMLElement | null
  if (!t) return
  if (t.dataset.open) void openLink(t.dataset.open)
  // Tapping a price asks the assistant about it, in the customer's own words; it never bets.
  else if (t.dataset.say) void sendMessage(`Add ${t.dataset.say} to a bet slip`)
  else if (t.dataset.event && kind === 'events')
    void callTool('get_event_markets', { eventId: t.dataset.event }).then((r) => {
      root.innerHTML = VIEWS.event((r.structuredContent ?? {}) as Any)
    })
})

on('ui/notifications/tool-result', (r: Any) => render(r?.structuredContent, r?.isError))
root.innerHTML = header('bet365', 'Loading…')
if (window.parent !== window) void connect({ name: 'bet365', version: '0.1.0' }).catch(() => {})

// The website's gallery renders cards from sample data without a host.
;(window as unknown as { bet365Render?: typeof render }).bet365Render = render
