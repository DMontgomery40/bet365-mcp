# Corporate dev deployment

## Current decision

Use a private Innovation dev endpoint, proposed as `https://bet365-mcp.innovation3.dev.lb.local`. This is a **proposed host, not a live service**. The existing `bet365.innovation3.dev.lb.local` vhost serves a separate sports UI and must not be replaced. Matt Ball's wildcard-subdomain request was [confirmed working](https://jira/browse/INFCNP-2338); the [Innovation nginx repository](https://gitlab.com/hillsidetech/innovation/cicd/nginx) documents a subdomain vhost on `ab8inogen0003d0` for the existing sports UI.

Keep the endpoint on the corporate network and behind an identity-aware ingress. DNS and a `.local` name alone are not proof of private reachability. The new vhost needs an explicit network and authentication decision with the service owner. The app's exact-host check is a second layer: in production, every dynamic route returns 503 unless the request host is in `CORPORATE_DEV_HOSTS`, and the value must end in `.dev.lb.local` or `.innovation.dev.gcp`. The engineering page also requires a valid site invite. `ALLOW_PUBLIC_HOSTS=1` drops the name requirement so an interim public test deploy (the Vercel URL, sandbox provider only) can be listed; leave it unset on the corporate host, and never point a public deploy at an internal provider.

The current MCP server is a synthetic prototype. `internal` customer data and wagering operations return `NOT_WIRED`; external token verification and customer approval are not implemented. Keep `BET365_ACCOUNT_PROVIDER=sandbox` and do not connect a customer or live odds feed for the first dev deployment. Platform cloud clients cannot be assumed to reach this private host. Internal developer clients can test the synthetic MCP endpoints once the ingress is live.

## Required deployment work

1. Restore approved package availability in ProGet, then run `npm ci`, `npm run build`, `npm run typecheck`, and the full MCP test suite. Record the approved versions. The current lockfile has packages unavailable in the approved feed, so no build artifact has been verified.

   On 20 November 2026, the approved feed exposed `next` only through 16.4.5 and `esbuild` only through 0.28.1. `@modelcontextprotocol/client`, `core` and `ext-apps` were absent; `server` had only 2.0.0-alpha.2. Older UI package versions therefore do not resolve the missing MCP runtime. The separate InfoSec request covers the 16 required pins for the current macOS build.
2. Create a private runtime for this Next.js service on `ab8inogen0003d0` or a separately approved corporate dev workload. Confirm an unused local port and a persistent, approved store before serving multi-user synthetic sessions. Do not rely on the in-memory store for a shared deployment.
3. Add a dedicated `bet365-mcp.innovation3.dev.lb.local` vhost in the Innovation nginx repository, proxying to the selected local service. Configure streaming, timeouts and the internal identity/network gate. The app's host check reads the request's `Host` header, and nginx replaces that with the upstream's address by default: either add `proxy_set_header Host $host;` to the vhost, or have it set `X-Forwarded-Host` and start the app with `TRUST_FORWARDED_HOST=1`. Without one of these every route returns 503. Verify the NetScaler host routing and certificate with the infrastructure owner.
4. Set `PUBLIC_BASE_URL=https://bet365-mcp.innovation3.dev.lb.local`, `CORPORATE_DEV_HOSTS=bet365-mcp.innovation3.dev.lb.local`, a unique `AUTH_SIGNING_SECRET`, `SITE_INVITES`, and the approved store connection in the deployment's secret store. Do not commit those values.
5. Verify from an authorized corporate client that `/api/health`, `/`, `/mcp`, `/mcp/claude`, `/mcp/chatgpt`, `/mcp/grok`, and `/mcp/gemini` behave as documented. Verify public and unexpected hosts receive 503 and the engineering page without an invite receives 401.
6. Only after the host is live, update internal development MCP client registrations from any Vercel URL to the relevant `/mcp/{platform}` path. External SaaS connectors require a separately reviewed, reachable ingress and policy decision; a private dev host is not a substitute for that integration.

## GitLab layout

The private GitLab.com group is [`hillsidetech/innovation/bet365-mcp`](https://gitlab.com/hillsidetech/innovation/bet365-mcp). This shared core is published in [mcp-core](https://gitlab.com/hillsidetech/innovation/bet365-mcp/mcp-core). Separate private repositories exist for [Claude](https://gitlab.com/hillsidetech/innovation/bet365-mcp/mcp-claude), [OpenAI](https://gitlab.com/hillsidetech/innovation/bet365-mcp/mcp-openai), and [Grok](https://gitlab.com/hillsidetech/innovation/bet365-mcp/mcp-grok). The original top-level project was renamed `bet365-mcp-legacy` because GitLab denied a transfer with 403. The adapters should own platform-specific profiles, registration settings and acceptance evidence while importing one versioned canonical core. No adapter should duplicate internal field mappings or service implementations.

## Evidence

- [Innovation VIP wildcard request, INFCNP-2338](https://jira/browse/INFCNP-2338)
- [Existing bet365 sports UI vhost](https://sourcegraph.ab1.lb.local/gitlab.com/hillsidetech/innovation/cicd/nginx/-/blob/servers/ab8inogen0003d0/01-bet365.conf)
- [Innovation nginx deployment guide](https://gitlab.com/hillsidetech/innovation/cicd/nginx/-/blob/main/README.md)
- [Search365 internal contract research](../research/search365-internal.md)
