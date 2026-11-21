// The development approval page. bet365's own page (or, better, the bet365 app) replaces it: same
// slip, plus real step-up sign-in as the quote's owner and certified geolocation, before approve().
// It never acts on GET: hosts and link scanners prefetch URLs. Only the Approve button's POST does.
import { isBet365Error } from '../canonical/errors'
import { PAGE_CSS } from '../auth/devServer'
import { approve, cashOutUnresolved, CASH_OUT_UNRESOLVED, decline, EDIT_UNRESOLVED, linkUsed, loadForConfirmation, type ApprovedKind, type Pending } from './confirm'
import { betOutcome, lastKnownOutcome, outcomeOf, quoteState, recoverPlacement, repriceSameGame, UNRESOLVED_BET } from './quote'
import { samePrice, showPrice } from '../canonical/price'
import { oddsFormatOf } from '../oddsFormat'
import { helplineFor } from '../jurisdiction'
import { config, getProviders } from '../config'
import { readDevBrowserId } from '../auth/devBrowser'
import type { Bet, Money, OddsFormat, Quote } from '../canonical/schemas'
import type { Caller } from '../providers/types'

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const page = (body: string, status = 200) =>
  new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Approve · bet365</title><style>${PAGE_CSS}</style></head><body><main class="card"><div class="brand">bet<b>365</b></div>${body}</main></body></html>`, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY', 'referrer-policy': 'same-origin', 'x-robots-tag': 'noindex', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'" },
  })

const row = (a: string, b: string) => `<div><span>${a}</span><span>${b}</span></div>`

const slip = (q: Pick<Quote, 'legs' | 'betType' | 'betCount' | 'combinedPrice' | 'totalStake' | 'potentialReturn' | 'bonusBet'>, format: OddsFormat) =>
  `<div class="slip">${q.legs.map((l) => row(`${esc(l.label)}<br><small>${esc(l.eventName)}</small>`, esc(showPrice(l.price, format)))).join('')}
${row(esc(q.betType === 'single' && q.betCount > 1 ? `${q.betCount} singles` : q.betType.replace(/_/g, ' ')) + (q.combinedPrice ? ` at ${esc(showPrice(q.combinedPrice, format))}` : ''), '')}
${row(`Stake${q.bonusBet ? ' (bonus bet)' : ''}`, esc(q.totalStake.display ?? ''))}
${row('Potential return', esc(q.potentialReturn.display ?? ''))}</div>`

const helpline = (j: string | null | undefined) => {
  const h = helplineFor(j)
  return `<p style="font-size:13px">Gambling problem? ${esc(h.name)}${h.phone ? ` ${esc(h.phone)}` : ''}.</p>`
}

const note = '<div class="note"><strong>Development approval.</strong> On bet365 this step signs you in again and checks your location before anything is placed.</div>'

async function describe(p: Pending, caller: Caller) {
  // The same format the assistant read the slip back in: the customer approves what they were told.
  const format = await oddsFormatOf(caller, getProviders())
  if (p.kind === 'bet') {
    const q = p.rec.quote
    // Prices as they are now, next to the quoted ones, so the customer approves what will be placed.
    const now = await getProviders().odds.resolveSelections(q.legs.map((l) => l.selectionId)).catch(() => new Map())
    const better = p.rec.pending?.priceChange === 'accept_better'
    let movedText = ''
    let policy: string
    if (q.betType === 'same_game_parlay') {
      // Priced again the way approval prices it: the policy applies to bet365's combined price, not the legs'.
      const rs = q.legs.map((l) => now.get(l.selectionId)).filter((r) => r !== undefined)
      const again = rs.length === q.legs.length ? await repriceSameGame(caller, p.rec, rs, getProviders()).catch(() => null) : null
      const terms = (c: Quote['combinedPrice'], r: Money) => `${c ? `${esc(showPrice(c, format))}, ` : ''}returning ${esc(r.display ?? '')}`
      if (!again) movedText = `<p class="bad">bet365 couldn't price this same game parlay again just now. If it still can't when you approve, nothing is placed.</p>`
      else if (again.move !== 'same') movedText = `<p class="bad">bet365's price for this same game parlay has moved: now ${terms(again.combinedPrice, again.potentialReturn)} (quoted ${terms(q.combinedPrice, q.potentialReturn)}).</p>`
      policy = better ? "It is bet365's price for the whole same game parlay that counts: if it has moved in your favour it is placed at the new price; if it has moved against you, nothing is placed." : "If bet365's price for the same game parlay has moved, nothing is placed."
    } else {
      // The same test approval uses, so the page never shows "unmoved" for a price that will be refused.
      const moved = q.legs.filter((l) => now.get(l.selectionId) && !samePrice(now.get(l.selectionId)!.selection.price, l.price))
      movedText = moved.length ? `<p class="bad">Prices have moved: ${moved.map((l) => `${esc(l.label)} now ${esc(showPrice(now.get(l.selectionId)!.selection.price, format))} (quoted ${esc(showPrice(l.price, format))})`).join('; ')}.</p>` : ''
      // A slip of several bets is only placed at the prices quoted, whatever the policy.
      policy =
        q.betCount !== 1 ? 'This slip is several bets, so it is only placed at the prices shown: if any price has moved, even in your favour, nothing is placed.'
        : better ? 'If a price has moved in your favour it is placed at the new price; if it has moved against you, nothing is placed.'
        : 'If any price has moved, nothing is placed.'
    }
    return { title: 'Approve your bet', body: slip(q, format) + movedText + `<p style="font-size:13px">${policy}</p>`, jurisdiction: p.rec.jurisdiction }
  }
  if (p.kind === 'edit') {
    const r = p.req
    return {
      title: 'Approve your edit',
      body: `<div class="slip">${row('Bet', esc(r.reference))}${row('Removing', esc(String(r.removeSelectionIds.length)) + ' leg(s)')}${r.keptLegs.map((l) => row(esc(l.label), esc(showPrice(l.price, format)))).join('')}${row('Stake carried over (cash-out value)', esc(r.offerAmount.display ?? ''))}${row('New potential return', esc(r.expectedReturn.display ?? ''))}</div><p>bet365 cashes the bet out and stakes its whole value on the legs you keep, at today's prices. If the value drops first, nothing happens.</p>`,
      jurisdiction: null,
    }
  }
  const r = p.req
  if (r.autoTarget !== undefined)
    return {
      title: r.autoTarget ? 'Approve Auto Cash Out' : 'Remove Auto Cash Out',
      body: `<div class="slip">${row('Bet', esc(r.reference))}${row(r.autoTarget ? 'Cash out automatically at' : 'Auto Cash Out', esc(r.autoTarget?.display ?? 'off'))}</div><p>${r.autoTarget ? 'bet365 cashes the bet out by itself if its value reaches this amount.' : 'The bet runs to the end unless you cash out.'}</p>`,
      jurisdiction: null,
    }
  return {
    title: 'Approve your cash out',
    body: `<div class="slip">${row('Bet', esc(r.reference))}${row('Cash out value now', esc(r.offerAmount.display ?? ''))}${r.amount ? row('Taking now (partial)', esc(r.amount.display ?? '')) : ''}</div><p>If the value drops below this before it goes through, nothing happens.</p>`,
    jurisdiction: null,
  }
}

/** A bet's receipt says what its status at bet365 means now (`betOutcome`), never "placed" for a bet that isn't. */
const receipt = (o: ReturnType<typeof lastKnownOutcome>) =>
  `<h1${o.status === 'placed' ? ' class="ok"' : o.status === 'pending_acceptance' ? '' : ' class="bad"'}>${o.title}</h1><p>${esc(o.text)} You can go back to your assistant.</p>`
const betReceipt = (bet: Bet) => receipt(betOutcome(bet))

const done = (kind: ApprovedKind, bet: Bet, paid?: Money) =>
  kind === 'edit'
    ? `<h1 class="ok">Bet edited</h1><p>New bet reference <strong>${esc(bet.reference)}</strong>, stake ${esc(bet.stake.display ?? '')}. You can go back to your assistant.</p>`
    : kind === 'auto_cash_out'
    ? `<h1 class="ok">${bet.autoCashOutAt ? 'Auto Cash Out set' : 'Auto Cash Out removed'}</h1><p>${bet.autoCashOutAt ? `bet365 cashes out bet <strong>${esc(bet.reference)}</strong> if its value reaches ${esc(bet.autoCashOutAt.display ?? '')}. Nothing has been cashed out now.` : `Bet <strong>${esc(bet.reference)}</strong> runs to the end unless you cash out.`}</p>`
    : kind === 'bet'
    ? betReceipt(bet)
    : // What this cash out paid: after an earlier partial, the bet's `returned` is the running total.
      `<h1 class="ok">Cashed out</h1><p>${paid ? `${esc(paid.display ?? '')} to your balance.${bet.status === 'partially_cashed_out' ? ' The rest of the bet is still running.' : ''}` : `${esc(bet.returned?.display ?? '')} returned on this bet in total.`} Reference <strong>${esc(bet.reference)}</strong>.</p>`

/**
 * Who is looking at the page. In production bet365's page signs the customer in; here, the browser
 * that went through the development sign-in carries its account in a cookie. A link alone (which
 * the model has seen) is never enough.
 */
const browserUser = (request: Request) => readDevBrowserId(request.headers.get('cookie'), config.signingSecret)

function refuseUnlessOwner(request: Request, owner: string) {
  if (config.accountProvider === 'internal')
    return page(`<h1>Approve in bet365</h1><p>This development page is switched off: approvals happen in bet365.</p>`, 404)
  if (browserUser(request) !== owner)
    return page(`<h1>Open this where you're signed in</h1><p>Approve this on the device and browser you used to connect your assistant to bet365. For your security, a link alone isn't enough.</p>`, 403)
  return null
}

// Browsers mark a same-site form post with Sec-Fetch-Site; older ones send a matching Origin.
const sameOrigin = (request: Request) => {
  const site = request.headers.get('sec-fetch-site')
  if (site) return site === 'same-origin'
  const origin = request.headers.get('origin')
  return !origin || origin === new URL(request.url).origin
}

/** The page for this link as it stands. `notice` heads it: why the customer is seeing it again. */
export async function confirmGet(id: string, token: string, request: Request, notice?: string) {
  try {
    const { pending, caller, claims } = await loadForConfirmation(id, token)
    const refused = refuseUnlessOwner(request, claims.u)
    if (refused) return refused
    const d = await describe(pending, caller)
    // A bet's form carries the price-change policy shown above it, so approving places under that
    // one or not at all (`approve`). A link used once has no buttons: they would only fail.
    const shown = pending.kind === 'bet' && pending.rec.pending ? `<input type="hidden" name="p" value="${esc(pending.rec.pending.priceChange)}">` : ''
    const used = await linkUsed(claims)
    const form = (decline = true) =>
      used ? `<p>This link has been used. To approve this, ask your assistant for a new link.</p>`
      : `<form method="post"><input type="hidden" name="t" value="${esc(token)}">${shown}<div class="row">${decline ? '<button name="decision" value="decline">Decline</button>' : ''}<button class="go" name="decision" value="approve">Approve</button></div></form>`
    // Sent to bet365 with the answer lost: say so before anything else. Approving again finds out
    // what happened (a bet or cash out repeats the same keyed request, which bet365 can't act on
    // twice; an Auto Cash Out change reads the bet); a quote past its expiry can't be approved again.
    // There is nothing to decline until bet365 answers, so there is no Decline button.
    const heading = notice ? `<p class="bad">${esc(notice)}</p>` : ''
    const unresolved = (text: string, again: boolean) =>
      page(`<h1 class="bad">Not confirmed</h1>${heading}<p>${esc(text)}</p>${d.body}${again ? `<p style="font-size:13px">Approving again can't make it happen twice.</p>${form(false)}` : ''}${helpline(d.jurisdiction)}`)
    if (pending.kind === 'bet') {
      // Look for the bet first: a GET never acts, but it can find out.
      const rec = await recoverPlacement(caller, pending.rec, getProviders())
      const state = quoteState(rec)
      if (state === 'placed') {
        const bet = await getProviders().betting.getBet(caller, rec.betId!)
        return page(`${bet ? betReceipt(bet) : receipt(lastKnownOutcome(rec))}${d.body}`)
      }
      if (state === 'unresolved') return unresolved(UNRESOLVED_BET, Date.parse(rec.quote.expiresAt) >= Date.now())
      if (state === 'failed') return page(`<h1>Nothing to approve</h1><p>This bet could not be placed: ${esc(rec.failure?.message ?? '')} Nothing was placed.</p>`)
      if (state !== 'pending_approval') return page(`<h1>Nothing to approve</h1><p>This bet is ${esc(state.replace(/_/g, ' '))}. Nothing was placed.</p>`)
    } else if (pending.kind === 'cash_out' && cashOutUnresolved(pending.req)) {
      return unresolved(CASH_OUT_UNRESOLVED, true)
    } else if (pending.kind === 'edit' && pending.req.attempted && pending.req.status === 'pending_approval') {
      return unresolved(EDIT_UNRESOLVED, Date.parse(pending.req.expiresAt) >= Date.now())
    } else if (pending.req.status !== 'pending_approval') {
      return page(`<h1>Nothing to approve</h1><p>This ${pending.kind === 'edit' ? 'edit' : 'cash out'} is ${esc(pending.req.status.replace(/_/g, ' '))}.</p>`)
    }
    return page(`<h1>${d.title}</h1>${heading}${d.body}${note}
${form()}${helpline(d.jurisdiction)}`)
  } catch (e) {
    return page(`<h1>Can't open this</h1><p>${esc(isBet365Error(e) ? e.message : 'Something went wrong.')}</p>`, 400)
  }
}

export async function confirmPost(id: string, request: Request) {
  const form = await request.formData()
  const token = String(form.get('t') ?? '')
  try {
    if (!sameOrigin(request)) return page('<h1>Not allowed</h1>', 403)
    const { claims } = await loadForConfirmation(id, token)
    const refused = refuseUnlessOwner(request, claims.u)
    if (refused) return refused
    if (form.get('decision') !== 'approve') {
      await decline(id, token)
      return page(`<h1>Declined</h1><p>Nothing happened. You can go back to your assistant.</p>`)
    }
    // Every bet page this server renders carries `p`; one rendered before it did has none to hold to.
    const { kind, bet, paid } = await approve(id, token, form.has('p') ? { priceChange: String(form.get('p')) } : undefined)
    return page(done(kind, bet, paid))
  } catch (e) {
    const msg = isBet365Error(e) ? e.message : 'Something went wrong.'
    // Only a definite refusal lets us say nothing happened. After a timeout or a fault we don't
    // know; and "already decided" (a second press of the button) says nothing about what the first did.
    const { happened, retry } = outcomeOf(e)
    // Turned away before anything was tried: the same page again, with why, and the link still works.
    if (retry) return confirmGet(id, token, request, msg)
    if (happened === 'decided') return page(`<h1>Already answered</h1><p>${esc(msg)}</p><p>Go back to your assistant, or check My Bets in bet365, to see what happened.</p>`, 409)
    const after = happened === 'no' ? 'Nothing was placed or changed. Ask your assistant to try again.' : "We couldn't confirm what happened. Check My Bets in bet365 before trying again."
    return page(`<h1 class="bad">Not done</h1><p>${esc(msg)}</p><p>${after}</p>`, 400)
  }
}
