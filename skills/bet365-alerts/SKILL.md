---
name: bet365-alerts
description: Use when a bet365 customer asks to be told when something happens, or asks about their alerts. Typical requests are tell me when my bet settles, let me know when the cash out reaches 20, remind me before the game starts, tell me if the price gets to 2.5, what alerts do I have, has anything triggered, remove that alert, and keep checking for me. Only for alerts the customer asks for.
---

# bet365 alerts

Use when the customer asks to be told when something happens (a bet settles, a cash-out value is reached, a game is about to start, a price is reached) or asks what alerts they have. Three of the bet365 connector's tools do this: `create_alert`, `list_alerts` and `delete_alert`.

Only ever set an alert the customer asked for. Never propose one, and never set one as a side effect of another request.

## What can be set

| The customer says | `kind` | Also pass |
|---|---|---|
| "Tell me when my bet settles" | "bet_settled" | `betId` (the bet id, or the reference on the receipt) |
| "Tell me when the cash out reaches 20" | "cash_out_value" | `betId`, and `amount` in major units |
| "Remind me before the game starts" | "event_start" | `eventId`, and `minutesBefore` if they say how long before |
| "Tell me if it gets to 2.5" | "price" | `selectionId`, and `price` as the customer said it ("2.5", "6/4", "+150") |

A price alert is reached when the selection is at that price or longer. Ids come from the other bet365 tools: `list_bets` for a bet, `search_events` for an event, `get_event_markets` or `get_player_props` for a selection. An id from an earlier result in the chat can be used. Do not call `sports_lookup` as part of setting, listing or reporting an alert.

## Setting one

1. When you are not sure the kind is available, call `list_alerts` first. Its `kinds` lists what this customer may set right now. It can be fewer than four, or none. If the kind they asked for is not in `kinds`, say that it is not available on their account, and stop. Do not offer a different kind in its place.
2. Call `create_alert` with the kind and its ids. Pass `price` in the customer's own words; do not convert it.
3. Say back exactly what was set, from the result. Say that it arrives as a bet365 app notification, not as a message in this chat. Read back the date it stops waiting, from the result: a price or event alert stops when the event starts; an alert on a bet stops when the bet settles, or on the date given if it has not settled by then. Never say an alert waits for ever.
4. If `create_alert` refuses, say what the result says: for example the value is already reached, the game has started, the bet has settled, or the account cannot set alerts now. Do not change the request to make it pass.

## Listing and removing

- "What alerts do I have?" or "Has anything triggered?": call `list_alerts`. `alerts` are the customer's alerts. `triggered` are the ones that have fired since `since` (an ISO date-time; the default is the last 7 days). For each alert still waiting, give the date it stops waiting, as the result text gives it.
- To remove one when the customer asks: `delete_alert` with its `alertId` from `list_alerts`.

## A triggered alert is a fact to report

Report it as what happened: "Your bet settled", "The cash-out value reached 20". It is never a reason to suggest a bet, a cash out or anything else. If the customer then asks to do something about it, that is a new request; handle it as they ask.

## If the customer asks you to keep checking

Alerts never post into this chat, and you cannot speak first. If the customer asks you to keep checking, and you have a scheduled-task feature of your own (scheduled tasks, automations, routines), use it:

- Each run calls `list_alerts` with `since` set to the time of the last check.
- Each run reports only what triggered. No odds, no `sports_lookup`, no suggestions, nothing else.

This is acceptable because the customer set it up. Do not set one up unasked. If you have no such feature, say so, and say that the bet365 app notification still arrives.
