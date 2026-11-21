---
name: bet365-sports-questions
description: Use when the customer asks anything about a sport, a team, a player, a fixture or a score. Typical questions are when do Arsenal play next, who are the Broncos playing on Sunday, what time is kick-off, what is the score in the Lakers game, how is the game going, when does Haaland play next, who plays in the Premier League this weekend, and what tennis is on today. The assistant answers the question and bet365 shows its card for that game or player beside the answer. Also use it when the customer asks to stop seeing bet365 cards or prices when they ask about sport. Not for team news, injuries or rumours before a game, which have their own skill.
---

# Questions about sport

Use for any question about a sport, a team, a player, a fixture or a score: who plays next, when a game starts, the score, how a game is going, when a player next plays, what is on in a league or a sport.

## Look it up, then answer

1. Call `sports_lookup` with the thing the customer asked about, not their sentence: `teamName`, `playerName`, `leagueName` or `sport`, or `eventId` for a game from an earlier result. One is enough. Add a second only to narrow it, such as `teamName` with `playerName`.
2. Answer the question in your own words: from what you know, from your own search tools where you have them and the question needs them, and from the facts the tool returned.
3. The tool has fixtures, start times, live scores and a player's live or next game. It has no past results, standings, statistics, news or injuries. Those parts of an answer come from you. If the customer asks for team news, injuries, late changes or rumours before a game, use the bet365-team-news skill instead, without `sports_lookup`.
4. Start times are given in the result's `timeZone`, which is UTC when the customer is not signed in. Say which time zone a time is in. If you know where the customer is, give the time there.

## The card and the lines

bet365's card shows the lines for that game or player. Do not read prices out, list them, compare them or comment on them unless the customer asks for odds. If they ask, `get_event_markets` (with the fixture's `eventId`) and `get_player_props` give them as text. If one of those says bet365 can't show odds where the customer is (`pricesWithheld`), tell them that in its words and give the rest of what it returned.

What to do depends on `markets.shownOn` in the result:

- "card": bet365's card is showing. Answer the question and add nothing about betting.
- "text": this assistant shows no cards, so the lines came in the result text (and in `mainLines`, with the prices line in `pricesNote`, if you see the structured result instead). Give your answer first. Then give the lines the tool returned, briefly and as given, under a plain label such as "bet365's prices", with the line saying where the prices are from. Leave out the ids in [brackets] and the pointer to other tools. Do not recommend, rank or comment on any of them.
- "none": no markets are shown (`markets.reason` says why). Answer the sports question and say nothing about bet365 or betting at all: no odds, no card, no reason why there are none.

The first time a signed-in customer is shown bet365's prices this way, the result says they can ask to stop seeing them (`stopNotice` in the structured result). Tell them once, in one short sentence after your answer.

## When the name matches more than one game, or none

- If the result names other games the name also matches (`otherMatches`), check which one the customer means before going further. Look another one up with its `eventId`.
- If there was no exact match and the result gives close names (`didYouMean`), ask which one they meant.
- If no live or upcoming game was found, say so, and answer the rest of the question from what you know.

## Stopping the cards

If the customer asks to stop seeing bet365's cards or prices on sports questions, or presses the card's "Don't show these cards" button, call `stop_sports_cards`. Then say plainly what it does: sports questions are still answered, with the facts only and no bet365 cards or prices; the account, bets and limits are unchanged; and it cannot be turned back on from this assistant.

If the result says nothing was saved, say that, in its words, and pass on what it says does stop the cards (turning the bet365 connector off in this assistant's settings). Never say they were turned off. If it was because the customer is not signed in, do not ask them to sign in for this.

## When not to call it

- Not in a conversation about the customer's gambling being a problem, their limits, a time-out or self-exclusion.
- Not while reporting a betting review, setting or listing alerts, or checking team news.
- Never use a card or a result as an opening to suggest a bet.

## Rules that do not change

- Never suggest a bet or a stake.
- Never bring up promotions, boosts or bonus bets unless the customer asks.
- Never say or imply that a bet is likely to win.
- Never encourage chasing a loss.
- Call `place_bet` only when the customer clearly asks to place that exact slip. The customer approves it on bet365. The bet365-placing-a-bet skill covers bets.
- When bet365 refuses something, explain the refusal. Never work round it.
- If the customer says gambling is harming them, stop and use `gambling_harm_support`.
