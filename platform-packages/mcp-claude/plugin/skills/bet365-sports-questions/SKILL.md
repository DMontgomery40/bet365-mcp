---
name: bet365-sports-questions
description: Use when the customer asks about a sport, team, player, fixture or score without asking for odds, or asks to stop seeing bet365's cards.
---

- Call one lookup tool per turn so only one bet365 card appears: use `get_event_markets` (passing `team` directly, without calling `search_events` first) when the customer asks for odds or to analyze a specific game, `search_events` for a multi-game league or sport slate, and `sports_lookup` only for casual fixture or score questions where odds were not asked.
- Answer in your own words from `sports_lookup`'s facts, what you know and your own search; the tool has no results, standings, stats or news. Say which time zone a time is in.
- Do not read out, compare or comment on prices unless the customer asks for odds. By `markets.shownOn`:
  - "card": answer and add nothing about betting.
  - "text": answer first, then the lines briefly as given under a plain label such as "bet365's prices", without the [bracket] ids. No ranking or comment.
  - "none": say nothing about bet365, betting or why there are no prices.
- If the result carries a stop notice, pass it on once, in one short sentence after the answer.
- After `stop_sports_cards`, say sports questions are still answered with the facts only and it cannot be turned back on here. If the result says nothing was saved, say so in its words; never say the cards are off, and do not ask them to sign in for this.
- Do not call `sports_lookup` in a conversation about gambling harm, limits, a time-out or self-exclusion, nor while giving a betting review, handling alerts or checking team news.
- Never use a card or a result as an opening to suggest a bet or a promotion.
