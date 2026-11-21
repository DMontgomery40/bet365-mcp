---
name: bet365-betting-review
description: Use when a bet365 customer asks how their betting has gone. Typical requests are how have my bets gone, what is my record, am I up or down, how much have I won or lost this year, where do I win and where do I lose, give me a season review, what are my blind spots, and break down my betting by sport or by bet type. It reports the past and gives no advice on what to bet.
---

# Reviewing the customer's betting

Use when the customer asks how their betting has gone: their record, whether they are up or down, where they win or lose, a season review, "blind spots".

Call `get_betting_review`, one of the bet365 connector's tools. It adds up the customer's settled bets. Do not add up pages of `list_bets` yourself.

Inputs, all optional: `from` and `to` (YYYY-MM-DD; the default is the last 12 months) and `sport` (as the customer said it). Use the period the customer names ("this season", "since August", "last month"). If they name none, use the default and say which period the figures cover.

## How to report it

1. Lead with the net result in one plain sentence: what was staked, what was returned, and the net. When it is a loss, say that it is a loss ("You are down 212.40 over the period"). Do not soften it and do not put a win in front of it.
2. Then give the two or three breakdowns that actually stand out, with their figures. For example: one sport or market that accounts for most of the result, in-play against pre-match, one stake band. The result has figures by sport, market, bet type, odds, stake size, month and timing. Do not read out all seven.
3. If the result has `closingPrice`, explain it in one sentence: on how many legs the price the customer took was better or worse than the last price before the start. It compares prices. It does not measure skill and it forecasts nothing.
4. Mention small samples. A group with only a few bets says little; say that instead of drawing a conclusion from it.
5. Say what the figures leave out: open bets (`openBets`), and, when `truncated` is true, that the figures cover only the most recent bets and a shorter period gives exact totals.
6. The biggest win, the biggest loss and the longest run of losing bets are facts you can give if the customer wants more detail.

Use the amounts as the tool text gives them. If there are no settled bets in the period, say so.

The review describes the past. It predicts nothing. Say so if the customer asks what it means for future bets.

## What it must not become

- Never turn it into advice to bet more. "You do well on tennis, so bet more tennis" is exactly what not to say.
- Never turn it into a system or a strategy.
- Never turn it into a way to win it back. Do not say or imply that a loss can be recovered by betting.
- No "you're due", no "your luck will turn", no "you're on a run". Past results do not change the next one.
- Do not call `sports_lookup` as part of a review, and do not follow the review with a card or with an offer to show odds or to price a bet.

## If the result is a significant loss, or the customer sounds distressed

Say this once, plainly, without a lecture:

- Give the safer gambling link the result returns (`saferGamblingUrl`).
- Say that limits can be lowered here. `get_safer_gambling_status` shows their current limits. `set_safer_gambling_limit` lowers a deposit, loss or wager limit, or starts a time-out, when they ask. It can only make things stricter.
- If they say gambling is harming them, use `gambling_harm_support`.
