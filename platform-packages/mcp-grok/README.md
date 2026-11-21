# bet365 MCP — Grok adapter

This private repository owns the Grok connector profile, registration evidence and icon assets. The shared server and canonical mappings live in [mcp-core](https://gitlab.com/hillsidetech/innovation/bet365-mcp/mcp-core). The current executable profile is still in `mcp-core/src/platforms/`; this repository is the platform release package while the source split and approved build pipeline are completed.

- MCP path: `/mcp/grok`
- Proposed internal dev URL: `https://bet365-mcp.innovation3.dev.lb.local/mcp/grok` (not live)
- Authentication: Sign-in required for the endpoint
- Cards: text by default; MCP Apps cards only for a client that declares MCP Apps support
- Status: synthetic prototype only; no bet365 customer data, live wagering or external connector registration

The internal dev host is not reachable from external SaaS by assumption. Do not replace a Vercel connector URL until the private dev service is live and an authorized client has verified it. An external-facing connector needs a separate reviewed ingress and product approval. Custom connector and marketplace acceptance remain unverified.

Grok calls the server from xAI's cloud. grok.com rejects localhost and private-network addresses (https://docs.x.ai/grok/connectors/custom-mcp-tunneling, checked 2026-11-21) and xAI offers no private tunnel, so testing needs a public URL. The endpoint sends text unless the client declares MCP Apps support, and then it sends cards: Grok Bot's changelog names "MCP App" cards (https://x.ai/changelog/bot) and grok.com shows "connector apps", but what either declares has not been tried with this server. How Grok differs from Claude and ChatGPT, and what this server does about each difference, is in mcp-core's `docs/per-lab.md`.

`profile.json` records the intended route and status. `assets/` contains full-wordmark square icons at 192 and 512 px; the [approved internal master asset](https://gitlab.com/hillsidetech/digital-transformation/agentops/brand-assets) is still awaiting access, so the current files are provisional. The detailed size and source record is in [mcp-core's brand notes](https://gitlab.com/hillsidetech/innovation/bet365-mcp/mcp-core/-/blob/main/docs/brand-assets.md).

## Plugin package

`plugin/` is the portable Agent Plugins package: the connector plus the six skills that tell the assistant how to use it. This is the format Grok Bot and the Cursor marketplace take. It is generated, so do not edit it by hand. Nothing in it has been installed in a signed-in account.

Consumer grok.com has Skills too, but xAI documents no upload format for them. There is no file here that grok.com is documented to accept. On grok.com the connector is added by URL and each skill is added by hand.

| Path | What it is |
|---|---|
| `plugin/plugin.json` | The manifest: `$schema`, name `bet365`, version, description. Nothing else |
| `plugin/mcp.json` | The server entry: `"type": "streamable-http"` and the `/mcp/grok` URL. It has no host-specific fields, because the Agent Plugins specification makes a server entry with an unknown field invalid |
| `plugin/skills/<name>/SKILL.md` | The six skills, copied from `skills/` in mcp-core |

**Rebuild.** Edit the skills in mcp-core's `skills/` folder, run `npm run plugins` there and commit the result. `npm run plugins -- --check` fails when `plugin/` is out of date.

**Install privately.** The committed package points at the proposed internal dev URL above, which is not live. Grok calls the server from xAI's cloud, so it needs a deployment reachable from the public internet:

```bash
npm run plugins -- --origin https://<your-deployment> --out scratch/plugins --zip
```

- grok.com: add the `/mcp/grok` URL as a custom connector (grok.com/connectors > New Connector > Custom). Then add each skill under Skills by pasting the text of its `SKILL.md`.
- Grok Bot and Cursor: through the marketplace form at https://x.ai/bot/marketplace/submit-a-plugin. That is a submission, not a private install.

`docs/plugins.md` in mcp-core has the detail and what is not verified.

**To fill before any submission.** There are no true values for these yet:

- What the marketplace form asks for: an organization name and handle, a website URL, a logotype URL (a square SVG or PNG from the approved master asset), testing instructions, and a statement that the plugin was tested locally and in the app. It has not been.
- An MCP server URL or a public GitHub repository. The dev URL is internal and these repositories are private.
- `author`, `homepage` and `license` in `plugin.json`, if the listing needs them.
- The reviewed ingress and product approval described above.

## Review sources

- https://x.ai/legal/acceptable-use-policy
- https://docs.x.ai/developers/tools/remote-mcp
