# bet365 MCP — Claude adapter

This private repository owns the Claude connector profile, registration evidence and icon assets. The shared server and canonical mappings live in [mcp-core](https://gitlab.com/hillsidetech/innovation/bet365-mcp/mcp-core). The current executable profile is still in `mcp-core/src/platforms/`; this repository is the platform release package while the source split and approved build pipeline are completed.

- MCP path: `/mcp/claude`
- Proposed internal dev URL: `https://bet365-mcp.innovation3.dev.lb.local/mcp/claude` (not live)
- Authentication: HTTP 401 on protected tools
- Cards: MCP Apps on supported Claude surfaces; text in Claude Code
- Status: synthetic prototype only; no bet365 customer data, live wagering or external connector registration

The internal dev host is not reachable from external SaaS by assumption. Do not replace a Vercel connector URL until the private dev service is live and an authorized client has verified it. An external-facing connector needs a separate reviewed ingress and product approval. Connector directory acceptance and a customer approval contract are unverified.

Claude calls the server from Anthropic's cloud, so the URL must be public HTTPS on port 443 (https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp). The only private route is MCP tunnels, which "are in research preview and are available to organizations on the Claude Enterprise plan by request" (https://claude.com/docs/connectors/mcp-tunnels/overview, checked 2026-11-21). Claude Code inherits the connectors added in claude.ai and shows them as text. How Claude differs from ChatGPT and Grok, and what this server does about each difference, is in mcp-core's `docs/per-lab.md`.

`profile.json` records the intended route and status. `assets/` contains full-wordmark square icons at 192 and 512 px; the [approved internal master asset](https://gitlab.com/hillsidetech/digital-transformation/agentops/brand-assets) is still awaiting access, so the current files are provisional. The detailed size and source record is in [mcp-core's brand notes](https://gitlab.com/hillsidetech/innovation/bet365-mcp/mcp-core/-/blob/main/docs/brand-assets.md).

## Plugin package

`plugin/` is the Claude plugin: the connector plus the five skills that tell Claude how to use it. It is generated, so do not edit it by hand. Nothing in it has been installed in a signed-in Claude account.

| Path | What it is |
|---|---|
| `plugin/.claude-plugin/plugin.json` | The manifest: name `bet365`, display name, version, description, author, homepage |
| `plugin/.mcp.json` | The server entry: `"type": "http"` and the `/mcp/claude` URL. It has no auth fields; each person signs in through the server's own sign-in page |
| `plugin/skills/<name>/SKILL.md` | The five skills, copied from `skills/` in mcp-core |
| `plugin/README.md` | The plugin's own README, which the directory requires |

There is no `bin/` folder, because one would stop claude.ai installing the plugin.

**Rebuild.** Edit the skills in mcp-core's `skills/` folder, run `npm run plugins` there and commit the result. `npm run plugins -- --check` fails when `plugin/` is out of date.

**Install privately.** The committed package points at the proposed internal dev URL above, which is not live. Build one against a deployment Claude can reach:

```bash
npm run plugins -- --origin https://<your-deployment> --out scratch/plugins --zip
```

- claude.ai: Customize > Plugins > Add > Upload plugin, select `scratch/plugins/bet365-claude.zip`, then connect the server on the plugin's Connectors tab.
- An organization: an Owner uploads the same zip at Organization settings > Plugins & skills.
- Claude Code: `claude --plugin-dir scratch/plugins/mcp-claude/plugin`.
- `claude plugin validate plugin` checks the folder. It passed on 2026-11-21.

`docs/plugins.md` in mcp-core has the detail and what is not verified.

**To fill before any submission.** There are no true values for these yet, so the manifest leaves them out:

- A licence: a `LICENSE` file in `plugin/`, or `license` in `plugin.json`. The directory refuses a plugin without one.
- `privacyPolicyUrl`, `supportUrl`, `termsOfServiceUrl` and `documentationUrl` in `plugin.json`.
- `icon`: a square PNG, 512 px or larger, from the approved master asset. The validator says the directory takes the icon once, when the plugin is first saved or submitted, so the provisional files in `assets/` are deliberately not in the package.
- `homepage`, which today is the internal dev origin.
- The connector itself. Anthropic's rule is to submit a remote MCP server as a connector of its own, even when a plugin already references it (https://claude.com/docs/directory/publish).
- The reviewed ingress and product approval described above.

## Review sources

- https://www.anthropic.com/legal/aup
- https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy
- https://claude.com/docs/connectors/building/review-criteria (its "Transfer money" line is stricter than the policy's §4.A; both current on 2026-11-21)
