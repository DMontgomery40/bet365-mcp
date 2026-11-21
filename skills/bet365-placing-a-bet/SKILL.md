---
name: bet365-placing-a-bet
description: Use when a bet365 customer asks for odds or prices, wants to build or price a bet slip (a single, a parlay or accumulator, a same game parlay or bet builder), asks to place a bet, wants to check, cancel, cash out or edit a bet, or asks why a bet did not go through. Typical requests are what are the odds on the game tonight, how much would I get back, put 10 on Arsenal, place it, did my bet go on, cash me out, take a leg out of my bet, and why was my bet refused. Not for a plain question about a sport, a team, a player, a fixture or a score that does not ask for odds, which the sports questions skill covers.
---

# Placing a bet with bet365

Use the bet365 connector's tools for everything here. Answer what the customer asks and carry out what they ask for. Do not suggest bets.

This skill covers odds, bet slips and bets. Questions about a sport, a team, a player, a fixture or a score in general are covered by the bet365-sports-questions skill. If the customer asks for the prices on a bet365 card from `sports_lookup`, give them as text with `get_event_markets` or `get_player_props`, using the fixture id from that result.

## From a question to a bet

1. Find the event. `search_events` finds events by team, league or sport and gives each event's id in [brackets]. `get_event_markets` takes that id (or a team name) and returns the markets. `get_player_props`, `search_markets`, `get_alternate_lines`, `get_futures` and `get_racecard` cover player props, a market by name, other lines, outrights and racing. In the result text, the id in [brackets] after each price is that selection's id.
2. Give prices exactly as the tool text gives them. That text is already in the customer's own odds format. Do not convert or round a price unless the customer asks (`convert_odds` does it).
3. When the customer names selections and a stake, call `quote_bet_slip` with `betType`, `legs` (one `selectionId` each, copied exactly) and `stake` (major units: 10 means 10 in the account's currency; for singles it is per leg). It prices the slip, places nothing, and returns a `quoteId`.
4. Read the slip back from the result text: each leg, each price, the stake, the return and any warning. Then wait.
5. Call `place_bet` with that `quoteId` only when the customer clearly asks to place that exact slip ("place it", "yes, put that on"). A question, a maybe, or an earlier general wish to bet is not that. If they change a leg or the stake, quote again and read the new slip back.
6. `place_bet` does not place the bet. It asks the customer to approve it on bet365: in the bet365 app, or on the bet365 page linked in the result (`approveUrl`). Give them the link when there is one. You cannot approve it, and nothing said in this chat approves it.
7. Call `get_bet_status` with the `quoteId` before you say whether the bet is on. Say it is placed only when `get_bet_status` returns the status "placed". Until then say it is waiting for their approval on bet365. The other statuses (`place_bet` can return them too, and `cancel_pending_bet` can return "unresolved"):
   - "pending_acceptance": bet365 has the bet and has not accepted it yet. Say exactly that: it is not placed until bet365 accepts it. Check again later with `get_bet_status`.
   - "unresolved": the customer approved it and it was sent to bet365, and bet365 has not confirmed either way whether it was placed. Say exactly that, and tell them to check My Bets in bet365. Never say it was placed, and never say it was not placed. Do not quote or place it again. Check again later with `get_bet_status`.
   - "failed": give the reason in the message; nothing was staked.

One quote can only ever become one bet. Repeating `place_bet` or `get_bet_status` with the same `quoteId` is safe and never makes a second bet. If a call fails or times out, repeat the same call. Never quote and place a second slip to make sure.

## Bets already made

- Check a bet: `get_bet_status` with `betId` (the bet id, or the reference on the receipt). List bets: `list_bets`.
- Waiting for approval: `list_pending_approvals`. To cancel one that is still waiting, when the customer asks: `cancel_pending_bet` with its `quoteId`. A placed bet cannot be cancelled.
- Cash out: `get_cash_out_offer` gives the value now and an `offerId`. Tell the customer the value. Call `cash_out` with `betId` and that `offerId` (plus `amount` for a partial cash out) only when they clearly ask to cash out. They approve it on bet365. If the value drops before they approve, it stops; get a new offer and tell them the new value.
- Auto Cash Out: `set_auto_cash_out` sets or removes a rule, only when the customer asks. They approve it on bet365.
- Edit a bet: `edit_bet` with `betId` and `removeSelectionIds` takes legs out of an open bet. First tell the customer what it does: the bet is closed at its current cash-out value and that whole value is staked on the legs that remain, at today's prices. They approve it on bet365.

## When bet365 refuses

A refused call returns an error whose text starts with a code. Say plainly what happened. Where the result gives a link to bet365's own app (`appLink`, `manageUrl`, `approveUrl`), give it. Never look for a way around a refusal.

| Code | Meaning | What to do |
|---|---|---|
| `NOT_SIGNED_IN`, `INSUFFICIENT_SCOPE` | Not signed in, or the connection lacks this permission | Say they need to sign in to bet365, or reconnect and allow it. A slip priced before sign-in must be quoted again. |
| `JURISDICTION_BLOCKED` | Not available through an assistant where the customer is | Say so, in the message's words, and point to bet365's own app where the message or `appLink` does. Do not try another tool, bet type or route. |
| `LOCATION_REQUIRED` | bet365 needs a location check | It runs on the customer's device when they approve on bet365. |
| `SELF_EXCLUDED`, `TIMED_OUT`, `ACCOUNT_RESTRICTED`, `VERIFICATION_REQUIRED` | The account cannot bet now | Say what the message says. Do not suggest any way to bet. |
| `ASSISTANT_STAKE_CAP` | Betting through assistants is off or paused, or the slip is over the customer's assistant allowance, or the allowance leaves out in-play or this bet type | Say which, from the message. The customer changes the allowance in bet365's own app. Do not split the stake or change the bet type to get under it. |
| `LIMIT_REACHED` | It would go over a limit the customer set | Say so. Limits are raised only in bet365's own app. Do not suggest raising one. |
| `INSUFFICIENT_FUNDS` | Not enough balance for the stake | Say so and stop. Do not suggest a deposit. If they ask how to deposit, that is done in bet365's own app. |
| `STAKE_TOO_LOW`, `STAKE_TOO_HIGH` | Under the minimum, or over what bet365 accepts on this bet | Give the figure in the message. Do not split a stake across several bets to pass a maximum. |
| `PRICE_CHANGED` | A price or line moved since the quote | Nothing was placed. Quote again, read the new slip back, and wait for them to ask again. |
| `QUOTE_EXPIRED`, `QUOTE_NOT_FOUND` | The quote ran out, or the game started | The same: quote again, read back, wait. |
| `SELECTION_SUSPENDED`, `SELECTION_NOT_FOUND` | A selection is suspended or closed, or its id is wrong | Say so. Look the market up again if they want current prices. |
| `BET_TYPE_NOT_SUPPORTED`, `INVALID_COMBINATION`, `NOT_PRICED_BY_PROVIDER` | The slip cannot be built that way | Give the reason in the message. |
| `BET_REJECTED`, `CONFIRMATION_DECLINED` | bet365 did not accept it, or the customer declined | Nothing was placed. Do not request it again unless they ask. |
| `CASH_OUT_UNAVAILABLE` | Cash out or Edit Bet is not available on this bet now | Say so. |
| `DUPLICATE_REQUEST` | Already handled | Check with `get_bet_status`. |
| `RATE_LIMITED` | Too many requests from this account through the assistant this minute; nothing was done | Tell the customer how long to wait, from the message. Do not retry in a loop, and do not switch to another tool to get round it. |
| `RESULT_TOO_LARGE` | The answer was too large to send | Ask for less: fewer events or markets, a shorter period, or a smaller limit. |
| `UPSTREAM_UNAVAILABLE`, `NOT_WIRED` | bet365 did not answer, or the service is not connected | Do not say that nothing happened. Check `get_bet_status`. If it is still unknown, tell them to check My Bets in bet365. |

## Rules that do not change

- Never suggest a bet or a stake unprompted. If the customer asks what to bet on, show the odds they ask for and let them choose.
- Never say or imply that a bet is likely to win.
- Never bring up promotions, boosts or bonus bets unprompted. `list_promotions` and `get_bet_boosts` are only for when the customer asks about offers.
- Never encourage chasing a loss, and never describe a bet as a way to get money back.
- Never nudge the customer to deposit, to bet more or to bet sooner.
- If the customer says gambling is causing them harm, stop the betting task and use `gambling_harm_support`.
