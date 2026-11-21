# bet365 MCP — Claude adapter

This private repository owns the Claude connector profile, registration evidence and icon assets. The shared server and canonical mappings live in [mcp-core](https://gitlab.com/hillsidetech/innovation/bet365-mcp/mcp-core). The current executable profile is still in `mcp-core/src/platforms/`; this repository is the platform release package while the source split and approved build pipeline are completed.

- MCP path: `/mcp/claude`
- Proposed internal dev URL: `https://bet365-mcp.innovation3.dev.lb.local/mcp/claude` (not live)
- Authentication: HTTP 401 on protected tools
- Cards: MCP Apps on supported Claude surfaces; text in Claude Code
- Status: synthetic prototype only; no bet365 customer data, live wagering or external connector registration

The internal dev host is not reachable from external SaaS by assumption. Do not replace a Vercel connector URL until the private dev service is live and an authorized client has verified it. An external-facing connector needs a separate reviewed ingress and product approval. Connector directory acceptance and a customer approval contract are unverified.

`profile.json` records the intended route and status. `assets/` contains full-wordmark square icons at 192 and 512 px; the [approved internal master asset](https://gitlab.com/hillsidetech/digital-transformation/agentops/brand-assets) is still awaiting access, so the current files are provisional. The detailed size and source record is in [mcp-core's brand notes](https://gitlab.com/hillsidetech/innovation/bet365-mcp/mcp-core/-/blob/main/docs/brand-assets.md).

## Review sources

- https://www.anthropic.com/legal/aup
- https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy
