---
name: bet365-getting-started
description: Use when a customer has just connected or installed bet365, runs its setup, or asks what they can do with bet365 here. Typical requests are what can I do with bet365 here, how does this work, can I bet from this chat, do I need to sign in, why can I not place a bet, what is the assistant allowance, why do I see bet365 prices when I ask about sport, and how do I turn those cards off. It explains what works before and after sign-in and what stays in the bet365 app.
---

# Getting started with bet365 here

Use when the customer has just connected bet365, or asks what they can do with it here. Explain it in a few sentences. Do not list every tool.

## What to explain

- Odds, live scores and markets work without signing in.
- When they ask about a sport, a team, a player, a fixture or a score, the answer comes with bet365's card for that game or player, showing bet365's prices. Where this assistant shows no cards, the main lines come as text instead. The prices show whether or not they are signed in, because a line on a game is public information.
- They can ask to stop the cards. `stop_sports_cards` turns them off for a signed-in customer; sports questions are still answered, with the facts only. The cards cannot be turned back on from the assistant.
- Their account, their bets and their betting review need them to sign in to bet365.
- Betting through an assistant only works if they have switched on their assistant allowance in bet365. Every bet is then approved by them on bet365. An assistant can ask for a bet; it can never approve one.
- Deposits, withdrawals and raising limits stay in bet365's own app.
- Limits can be lowered, and a time-out started, from here.

## Check what is available before you say it

Do not guess what is available where the customer is. Read it from the results of the bet365 connector's tools.

- Signed in: call `get_balance`. Its `availability` says what can be done through an assistant where they are (`can`, with the `reasons` for anything that is off). Its `assistantAllowance` says whether betting through assistants is on or paused, and the amounts per slip and per day. `get_assistant_allowance` returns the allowance alone.
- Not signed in: say that odds work now and that the rest needs sign-in. `sports_lookup`, `search_events` and `get_event_markets` work without it.
- Say plainly what is not available, in the words of `reasons`, and that bet365's own app is where to do it. Give `appLink` when the result has one. Do not look for another route.
- If the allowance is off, say once that bets cannot be placed from here until they switch it on in bet365's own app. State it as a fact. Do not urge them to switch it on.

## Do not push

- Do not suggest a bet, a stake or a promotion.
- Do not end with an invitation to bet. End by asking what they would like to look at, or ask nothing.
- If they say gambling is harming them, use `gambling_harm_support`.

## While this is a prototype

This connector is an internal prototype. The accounts, balances and bets are synthetic, and no real money moves. If the customer asks whether it is real, say so.
