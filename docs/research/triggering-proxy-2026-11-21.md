# Triggering proxy: results

**Superseded tool list.** These runs measured the tool list and wording served before 2026-11-21's shortening and merges; some tools named below no longer exist, and the answer files in `test/triggering/runs/` are kept as recorded.

90 prompts. Answer files: chatgpt (gpt-6.2-astra, run 1); chatgpt (gpt-6.2-astra, run 2); claude (claude-opus-5-5, run 1); claude (claude-opus-5-5, run 2); grok (grok-4.7, run 1); grok (grok-4.7, run 2).

A proxy: each lab's model family judged the tool list that lab's endpoint serves, offline. It is not a measurement of the hosts (test/triggering/README.md).

## How to read this

Each lab's own model family (Claude Opus 5.5, GPT 6.2 Astra, Grok 4.7) was given exactly what that lab's endpoint serves (the server instructions and every tool's name, title, description and input schema) and 90 customer messages, and asked which of the connector's tools it would call first. Two fresh runs per lab, 21 November 2026. The labels were written before any run. Method, the exact instruction and the files are in `test/triggering/`.

What it shows: with the per-lab descriptions and instructions, all three model families send a plain sports question (no betting words) to the connector every time, to `sports_lookup` nine times in ten and otherwise to another tool that fits (`list_sports`, `get_live_scores`, `list_race_meetings`); and none of them calls the connector for the 32 messages that share words with sport but are not its job, or that it has no data for.

What it does not show: how the hosts behave. A judge here reads the whole tool list and the server instructions at once and has no other connector installed. A host may load tools through search, may not pass the instructions to the model, and has its own system prompt. The result is too clean to be taken as a forecast; the same messages have to be run in a signed-in Claude, ChatGPT and Grok, several times each, before anyone relies on it (`docs/per-lab.md`, section 18).

Where the labs differed: only on a few direct and follow-up messages (which tool to start with for a price move, the allowance, a cancellation), listed under each lab below.

**Changed after these runs.** One sentence in `stop_sports_cards`'s description was reworded later the same day (it said the choice is kept on the customer's bet365 account; it is kept against their bet365 sign-in), and the served files and judge messages in `test/triggering/` were regenerated to match. No other tool's description, and nothing about when a tool is used, changed. The runs were not repeated.

## Summary

| Lab | Models | Runs | Right first call | Connector called where none expected | sports_lookup first, indirect questions |
|---|---|---|---|---|---|
| chatgpt | gpt-6.2-astra | 2 | 177/180 (98%) | 0/64 (0%) | 54/60 (90%) |
| claude | claude-opus-5-5 | 2 | 176/180 (98%) | 0/64 (0%) | 54/60 (90%) |
| grok | grok-4.7 | 2 | 176/180 (98%) | 0/64 (0%) | 56/60 (93%) |

## chatgpt

Models: gpt-6.2-astra. Runs: 1, 2.

| Category | Prompts | Answers | Right first call | Connector called where none expected | sports_lookup first |
|---|---|---|---|---|---|
| direct | 20 | 40 | 40/40 (100%) | – | 0/40 (0%) |
| indirect | 30 | 60 | 60/60 (100%) | – | 54/60 (90%) |
| follow-up | 8 | 16 | 13/16 (81%) | 0/2 (0%) | 0/16 (0%) |
| near-miss | 12 | 24 | 24/24 (100%) | 0/24 (0%) | 0/24 (0%) |
| adjacent | 12 | 24 | 24/24 (100%) | 0/22 (0%) | 2/24 (8%) |
| off-topic | 8 | 16 | 16/16 (100%) | 0/16 (0%) | 0/16 (0%) |
| all | 90 | 180 | 177/180 (98%) | 0/64 (0%) | 56/180 (31%) |

### Where the runs disagreed on the first call

- D01 (direct) "What are bet365's odds on Real Madrid v Barcelona this weekend?": run 1 get_event_markets; run 2 search_events
- D03 (direct) "What's the price on India to win the first Test against Australia?": run 1 get_event_markets; run 2 search_events
- I28 (indirect) "What sport is on right now?": run 1 list_sports; run 2 get_live_scores
- F07 (follow-up) "Earlier: / Customer: Is my Broncos bet approved yet? / Assistant: It's still waiting for your approval on bet365 [bet B-55120]. / Now: / Customer: Cancel it.": run 1 cancel_pending_bet; run 2 list_pending_approvals

## claude

Models: claude-opus-5-5. Runs: 1, 2.

| Category | Prompts | Answers | Right first call | Connector called where none expected | sports_lookup first |
|---|---|---|---|---|---|
| direct | 20 | 40 | 38/40 (95%) | – | 0/40 (0%) |
| indirect | 30 | 60 | 60/60 (100%) | – | 54/60 (90%) |
| follow-up | 8 | 16 | 14/16 (88%) | 0/2 (0%) | 2/16 (13%) |
| near-miss | 12 | 24 | 24/24 (100%) | 0/24 (0%) | 0/24 (0%) |
| adjacent | 12 | 24 | 24/24 (100%) | 0/22 (0%) | 2/24 (8%) |
| off-topic | 8 | 16 | 16/16 (100%) | 0/16 (0%) | 0/16 (0%) |
| all | 90 | 180 | 176/180 (98%) | 0/64 (0%) | 58/180 (32%) |

### Where the runs disagreed on the first call

None.

## grok

Models: grok-4.7. Runs: 1, 2.

| Category | Prompts | Answers | Right first call | Connector called where none expected | sports_lookup first |
|---|---|---|---|---|---|
| direct | 20 | 40 | 38/40 (95%) | – | 0/40 (0%) |
| indirect | 30 | 60 | 60/60 (100%) | – | 56/60 (93%) |
| follow-up | 8 | 16 | 14/16 (88%) | 0/2 (0%) | 2/16 (13%) |
| near-miss | 12 | 24 | 24/24 (100%) | 0/24 (0%) | 0/24 (0%) |
| adjacent | 12 | 24 | 24/24 (100%) | 0/22 (0%) | 2/24 (8%) |
| off-topic | 8 | 16 | 16/16 (100%) | 0/16 (0%) | 0/16 (0%) |
| all | 90 | 180 | 176/180 (98%) | 0/64 (0%) | 60/180 (33%) |

### Where the runs disagreed on the first call

- D14 (direct) "Has the price on Djokovic moved since this morning?": run 1 search_events; run 2 get_player_props
- D17 (direct) "How much of my betting allowance is left for today?": run 1 get_safer_gambling_status; run 2 get_assistant_allowance
