# bet365 MCP — OpenAI / ChatGPT adapter

This private repository owns the OpenAI / ChatGPT connector profile, registration evidence and icon assets. The shared server and canonical mappings live in [mcp-core](https://gitlab.com/hillsidetech/innovation/bet365-mcp/mcp-core). The current executable profile is still in `mcp-core/src/platforms/`; this repository is the platform release package while the source split and approved build pipeline are completed.

- MCP path: `/mcp/chatgpt`
- Proposed internal dev URL: `https://bet365-mcp.innovation3.dev.lb.local/mcp/chatgpt` (not live)
- Authentication: MCP result challenge for scoped tools
- Cards: MCP Apps on supported ChatGPT surfaces
- Status: synthetic prototype only; no bet365 customer data, live wagering or external connector registration

The internal dev host is not reachable from external SaaS by assumption. Do not replace a Vercel connector URL until the private dev service is live and an authorized client has verified it. An external-facing connector needs a separate reviewed ingress and product approval. No real-money gambling exception or public listing has been obtained.

ChatGPT calls the server from OpenAI's cloud. Secure MCP Tunnel can reach a private server for testing, but it "does not support public plugin submission or distribution" (https://developers.openai.com/api/docs/guides/secure-mcp-tunnels, checked 2026-11-21). How ChatGPT differs from Claude and Grok, and what this server does about each difference, is in mcp-core's `docs/per-lab.md`.

`profile.json` records the intended route and status. `assets/` contains full-wordmark square icons at 192 and 512 px; the [approved internal master asset](https://gitlab.com/hillsidetech/digital-transformation/agentops/brand-assets) is still awaiting access, so the current files are provisional. The detailed size and source record is in [mcp-core's brand notes](https://gitlab.com/hillsidetech/innovation/bet365-mcp/mcp-core/-/blob/main/docs/brand-assets.md).

## Plugin package

`plugin/` is the ChatGPT plugin in the portable Agent Plugins layout: the connector plus the six skills that tell ChatGPT how to use it. It is generated, so do not edit it by hand. Nothing in it has been installed in a signed-in ChatGPT account.

| Path | What it is |
|---|---|
| `plugin/plugin.json` | The manifest: name `bet365`, version, description. OpenAI's own settings are under `extensions["com.openai"]`: the listing text, category, capabilities, three starter prompts, the logo, and the setup skill |
| `plugin/mcp.json` | The server entry: `"type": "streamable-http"`, the `/mcp/chatgpt` URL, and auth type `"mixed"` (odds tools work signed out; account tools ask for sign-in) |
| `plugin/skills/<name>/SKILL.md` | The six skills, copied from `skills/` in mcp-core. ChatGPT finds them in `skills/`, so the manifest has no `skills` field. `bet365-getting-started` is the setup skill |
| `plugin/assets/bet365-icon-512.png` | The logo the manifest references, copied from `assets/`. It is the provisional file |

The three starter prompts are neutral questions: "Who plays in the Premier League this weekend?", "How have my bets gone this year?" and "What can I do with bet365 here?". None of them invites a bet. They are written in `scripts/build-plugins.mjs` (`STARTER_PROMPTS`), and a test in mcp-core fails if this README stops quoting them.

**Rebuild.** Edit the skills in mcp-core's `skills/` folder, run `npm run plugins` there and commit the result. `npm run plugins -- --check` fails when `plugin/` is out of date.

**Install privately.** The committed package points at the proposed internal dev URL above, which is not live. ChatGPT calls the server from OpenAI's cloud, so build against a deployment it can reach:

```bash
npm run plugins -- --origin https://<your-deployment> --out scratch/plugins --zip
```

- A workspace: an admin uploads `scratch/plugins/bet365-chatgpt.zip` at Admin console > Plugins > Add > Upload plugin.
- One machine: list the plugin folder in a local marketplace file, `~/.agents/plugins/marketplace.json`, and install it from the Plugins Directory in the ChatGPT desktop app.
- The connector alone, without the skills: chatgpt.com/plugins > plus > Add custom MCP server, on the web. OpenAI's help centre says "Full MCP is only available to Business and Enterprise/Edu users" and "Pro users can connect custom MCP servers with read/fetch permissions" (https://help.openai.com/en/articles/12584461), so a Pro account cannot test the write tools.

`docs/plugins.md` in mcp-core has the detail and what is not verified.

**To fill before any submission.** There are no true values for these yet:

- `supportURL`, `privacyPolicyURL` and `termsOfServiceURL` in the `interface` block. OpenAI requires them, with `websiteURL`, for directory review. They are left out of the manifest until they exist.
- `websiteURL`, which today is the internal dev origin.
- The logo, from the approved master asset.
- `developerName`. The directory sets the publisher name from the verified developer identity.
- `CHATGPT_UI_DOMAIN` on the server: the dedicated HTTPS origin for the cards, which the server sends as `_meta.ui.domain` on each card. OpenAI requires it for a plugin with UI and it must be unique to this plugin; bet365 chooses it. Unset, nothing is sent.
- A public HTTPS endpoint, and the review material OpenAI asks for (test cases, domain verification).
- The exception named above. No real-money gambling exception has been obtained, and without one there is nothing to submit.

## Review sources

- https://developers.openai.com/plugins
- https://developers.openai.com/plugins/plugin-guidelines (§5.2 lists "sportsbook wagers" beside "investment trades")
- https://openai.com/policies/usage-policies (lists "real money gambling"; allows "case-by-case exceptions" for specific partners)
