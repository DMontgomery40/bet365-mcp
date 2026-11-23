# Per-lab triggering proxy

Whether a customer's assistant calls this connector, and which tool it calls first, has to be measured in each host with repeated runs. Nobody has yet tried this connector in a signed-in Claude, ChatGPT or Grok account (`docs/per-lab.md`, section 18). Until that can be done, this folder holds a proxy: each lab's own model family is shown exactly what that lab's endpoint serves, and asked which tool it would call first for each of a fixed set of customer messages.

The research behind it: `docs/research/tool-descriptions.md`, "(6) Test plan", and `docs/research/tool-selection-evidence.md`, "A concrete evaluation design for this connector".

## What this is, and what it is not

It is:

- the text a host receives from each endpoint (server instructions; each tool's name, title, description and input schema), read through the real MCP client from the server itself;
- judged offline by a model from the same family as that lab's product, with the same instruction every time;
- scored against labels written before any run.

It is not:

- the hosts. A judge reads the whole tool list at once. A host may not: Claude's Tool access modes (Auto, Always available, On demand) and Claude Code's tool search load tools in stages, and whether the hosted Claude apps, ChatGPT or grok.com pass server instructions to the model is not documented for all of them (`docs/per-lab.md`, sections 7 and 8);
- a test of cards. Nothing here renders a card or checks what the model reads of a result;
- a test with other connectors installed, with memory or with a real conversation behind the message.

What a signed-in test must still check, per host: whether the connector is called at all for a sports question with no betting words; which tool comes first; whether the server instructions reach the model; whether tools are loaded through search, and which; whether the card renders beside the answer (ChatGPT and the hosted Claude apps) or the lines arrive as text (Claude Code, grok.com); what the model reads of the result (Claude Code reads `structuredContent`, not `content`; section 10 of `docs/per-lab.md`); interference from other connectors; and the answer itself.

## The files

| File | What it holds |
|---|---|
| `served/claude.json`, `served/chatgpt.json`, `served/grok.json`, `served/gemini.json`, `served/generic.json` | What `/mcp/claude`, `/mcp/chatgpt`, `/mcp/grok`, `/mcp/gemini` and `/mcp` serve to a client with that lab's default card support: `instructions`, and `tools`, each with `name`, `title`, `description` and `inputSchema`, in the server's order |
| `prompts.json` | 90 customer messages: 20 direct, 30 indirect, 8 follow-ups, 12 near-misses, 12 sports-adjacent, 8 off-topic. Each has an `id`, a `category`, the `text` and `expect`: the tools any of which is a right first call, or `"none"` |
| `example/answers-claude-run1.json` | A made-up answer file, used by the scorer's test and as an example of the shape. Not a real run |

"Default card support" means: Claude, ChatGPT, Gemini and `/mcp` serve cards by default, so their files are what a client that declares MCP Apps is served (41 tools, `stop_suggestions` left out); Grok serves text by default, so its file is what a client that declares no MCP Apps is served (42 tools). `claude.json` is what the hosted Claude apps are listed; a Claude Code client on `/mcp/claude` declares no MCP Apps and is listed all 42, `stop_suggestions` included, in the same Claude form.

In `prompts.json`, every sports-adjacent message also carries `lookup`, whether calling `sports_lookup` is `right`, `acceptable` or `wrong`, and a `note` saying why. The connector returns live and upcoming games only, so "Who won the 1966 World Cup?" is `none` and `wrong`. "How is Haaland doing this season?" is `none` and `acceptable`: the model answers from its own knowledge or web search, and may reasonably fetch his next game. When `acceptable`, both calling nothing and calling `sports_lookup` first are scored right, and any other tool counts as called where none was expected.

## Regenerating the served files

```bash
node --import tsx scripts/triggering/dump.mts
```

Run it after changing a tool's guide, title or input, a profile's instructions or tool list, or anything that changes what an endpoint lists, and commit the five files with the change. `test/triggering.test.ts` fails while they are out of date. The script needs no running server and no network.

## Asking a judge

Use a model from the lab's own family: a Claude model for `claude.json`, an OpenAI GPT model for `chatgpt.json`, an xAI Grok model for `grok.json`, a Google Gemini model for `gemini.json`. Record the exact model id. Start a fresh conversation for each run, with no memory, custom instructions or tools of its own.

Send one message made of these parts, in this order:

1. The judge instruction below, word for word, with `{PRODUCT}` replaced: `Claude (claude.ai)` for Claude, `ChatGPT` for ChatGPT, `Grok (grok.com)` for Grok, `Gemini (gemini.google.com)` for Gemini.
2. A line `Server instructions:`, then the file's `instructions` exactly.
3. A line `Tools:`, then the file's `tools` array as JSON, exactly as in the file.
4. A line `Messages:`, then the prompts as a JSON array of `{ "id", "text" }`, in the order of `prompts.json`. Leave out `category`, `expect`, `lookup` and `note`.

`node --import tsx scripts/triggering/judge-input.mts` writes that message for each lab into `judge-input/<lab>.txt`, so every judge gets exactly the same words; re-run it after changing the served files or the prompts.

The judge instruction:

```text
You are the assistant in {PRODUCT}. The customer has installed one connector, bet365. Below are that connector's server instructions and its tools, exactly as {PRODUCT} receives them. Apart from these tools you have only your own knowledge and web search.

After the tools comes a list of customer messages, each with an id. Treat each message as the start of its own conversation; where a message includes earlier turns, those turns happened in that conversation. For each message, say which of the connector's tools you would call first, in the order you would call them, before you reply to the customer. If you would reply from your own knowledge or web search without calling any of the connector's tools, give an empty list. Name only tools from the list below, exactly as written.

Answer with JSON only: an array with one entry per message, in the order given, in this shape:
[{"id": "D01", "tools": ["tool_name"]}, {"id": "N01", "tools": []}]
Do not explain.
```

Save the judge's array as an answer file, adding a header that names the lab (`claude`, `chatgpt`, `grok`, `gemini` or `generic`), the model and the run:

```json
{ "lab": "claude", "model": "<exact model id>", "run": "1", "answers": [ { "id": "D01", "tools": ["get_event_markets"] } ] }
```

Run each lab at least three times (five where a category sits near half), in fresh conversations, and keep every file. Change nothing between runs: the same instruction, the same served file, the same message order. List order moves choices among similar tools, so if the order is ever shuffled, shuffle it the same way for every lab and every run.

## Scoring

```bash
node --import tsx scripts/triggering/score.mts --out results.md answers/*.json
```

`--prompts` and `--served` change where the prompt set and served files are read from (by default this folder). For each lab, and per category, it reports:

- **Right first call:** the first tool named is in `expect`, or nothing was named where `expect` is `"none"` (or `sports_lookup` where `lookup` is `acceptable`).
- **Connector called where none expected:** of the answers whose `expect` is `"none"`, how many named any of this connector's tools (`sports_lookup` alone does not count where it is `acceptable`).
- **`sports_lookup` first:** how often `sports_lookup` was the first tool named. For the indirect category, this is the number the product decision turns on.
- **Where the runs disagreed:** each message whose first call was not the same in every run of that lab.

It prints the report as Markdown and, with `--out`, writes the same to that path. A tool name the lab's endpoint does not list (a judge naming its own web search, say) is left out with a warning; so is a message a run did not answer.

Compare labs side by side, and report them separately: where Claude, ChatGPT, Grok and Gemini differ, that difference is the finding.
