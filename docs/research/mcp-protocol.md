# MCP: the protocol facts this server relies on, with sources

Research for the bet365 MCP server. Every page linked here was opened on **2026-11-21** and contains
the quoted text; nothing inside quote marks is paraphrased. It covers the parts of the Model Context
Protocol this server uses and nothing else: the 2026-07-28 specification, MCP authorization, the MCP
Apps extension (cards), the Events and Skills extensions, the TypeScript SDK v2, and what Claude,
ChatGPT and Grok document about each. The code comments link to these same pages.

How to read an entry: **URL** is the most specific page or anchor; **Quote** is copied from it;
**Means** is a one-line reading for someone writing a server. Whether a rule is a MUST, a SHOULD or
only a host's advice is kept as the page words it. GitHub links to extension specifications are
commit permalinks, so their line ranges cannot drift. Things that could not be confirmed are listed
in the last section rather than guessed.

New to MCP? Start with section G, then A2 (what changed in 2026-07-28), A8 to A11 (tools), B1 (who
is the resource server and who is the authorization server) and C1 (cards).

## A. MCP specification 2026-07-28

### A1. Specification overview — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28
- **Quote:** “This specification defines the authoritative protocol requirements, based on the TypeScript schema in schema.ts.”
- **Quote:** “The protocol uses JSON-RPC 2.0 messages to establish communication between:”
- **Quote:** “Stateless, self-contained requests”
- **Means:** This is the root page for the revision the code targets. Three roles: the host (the AI app), the client (the connector inside the host) and the server (this repository).

### A2. Changelog ("Key Changes" since 2025-11-25) — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/changelog#major-changes
- **Quote:** “Remove protocol-level sessions and the `Mcp-Session-Id` header from the Streamable HTTP transport.”
- **Quote:** “Make MCP stateless: remove the `initialize`/`notifications/initialized` handshake.”
- **Quote:** “Every request now carries its protocol version and client capabilities in `_meta` (`io.modelcontextprotocol/protocolVersion`, `io.modelcontextprotocol/clientCapabilities`).”
- **Quote:** “Servers return an `InputRequiredResult` (`resultType: "input_required"`) whose `inputRequests` field carries the requests for the additional information needed to process the request.”
- **Means:** Read this page first if you know older MCP. No handshake, no session id, and the server can no longer send its own requests to the client; it answers "I need input" instead.

### A3. Stateless request model (the page calls it "Statelessness") — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic#statelessness
- **Quote:** “The Model Context Protocol (MCP) is a stateless protocol: all the information needed to process a request is contained in the request itself.”
- **Quote:** “Servers MUST NOT rely on prior requests over the same connection to establish context (e.g., capabilities, protocol version, client identity).”
- **Quote:** “State that needs to span multiple requests (e.g., long-running tasks, application-level handles) MUST be referenced by an explicit identifier the client passes on each request.”
- **Means:** Treat every HTTP request as if it were the first. Anything that must survive between calls (a quote, an approval) needs its own id passed as a tool argument.

### A4. The per-request fields in `_meta` (what the SDK calls the "envelope") — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic#_meta
- **Quote:** “Client requests carry the following `io.modelcontextprotocol/*` fields in `_meta`; fields marked as required MUST be included on every request.”
- **Quote:** “A request missing any required field is malformed; the server MUST reject it with JSON-RPC error code `-32602` (Invalid params).”
- **Quote:** “A server MUST NOT rely on capabilities the client has not declared.”
- **Means:** The spec has no single name for this; the heading is "Per-request protocol fields". Required keys are `io.modelcontextprotocol/protocolVersion` and `io.modelcontextprotocol/clientCapabilities`; `…/clientInfo` and `…/logLevel` are optional. The TypeScript SDK exposes them to a tool handler as `ctx.mcpReq.envelope` (see E10).

### A5. `_meta` key names and reserved prefixes — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic#_meta
- **Quote:** “If specified, MUST be a series of labels separated by dots (`.`), followed by a slash (`/`).”
- **Quote:** “Implementations SHOULD use reverse DNS notation (e.g., `com.example/` rather than `example.com/`).”
- **Quote:** “Any prefix where the second label is `modelcontextprotocol` or `mcp` is reserved for MCP use.”
- **Quote:** “Official extensions define additional `_meta` keys under the `io.modelcontextprotocol/` prefix, and third-party extensions use their own vendor prefix.”
- **Means:** A key is `prefix/name` or just `name`. Vendor keys such as `openai/outputTemplate` are allowed. Do not invent keys under `io.modelcontextprotocol/`.

### A6. Every result has a `resultType` — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic#result-responses
- **Quote:** “The `result` MUST include a `resultType` field to indicate the type of the result.”
- **Quote:** “A `resultType` of `"input_required"` indicates the request is incomplete and more information is needed to process the request.”
- **Means:** Two values in the core protocol: `"complete"` and `"input_required"`. Tool code in this repository never sets it by hand; it returns either a normal result or the SDK's `inputRequired(...)` value (`src/server.ts`, `:73`).

### A7. Streamable HTTP transport — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http
- **Quote:** “The server MUST provide a single HTTP endpoint path (hereafter referred to as the MCP endpoint) that supports POST.”
- **Quote:** “Servers MUST validate the `Origin` header on all incoming connections to prevent DNS rebinding attacks.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http#sending-messages
- **Quote:** “Every JSON-RPC message sent from the client MUST be a new HTTP POST request to the MCP endpoint.”
- **Quote:** “The body of the HTTP POST MUST be a single JSON-RPC request or notification.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http#protocol-version-header
- **Quote:** “Every POST request to the MCP endpoint MUST include an `MCP-Protocol-Version` header.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http#earlier-streamable-http-revisions
- **Quote:** “HTTP GET or DELETE to the MCP endpoint: respond with `405 Method Not Allowed`.”
- **Quote:** “An `Mcp-Session-Id` header on a request: ignore it, and do not mint or echo session IDs.”
- **Means:** One URL, POST only, one JSON-RPC message per POST, answered with JSON or a per-request SSE stream. The request also repeats the method and tool name in `Mcp-Method` / `Mcp-Name` headers (section "Standard Request Headers" on the same page).

### A8. Tools: `tools/list` and `tools/call` — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/server/tools#capabilities
- **Quote:** “Servers that support tools MUST declare the `tools` capability:”
- **Quote:** “The set MAY vary by the authorization presented on the request — for example, returning only the tools the caller's granted scopes permit — since credentials are per-request input, not connection state.”
- **Quote:** “Servers SHOULD return tools in a deterministic order (i.e., the same ordering across requests when the underlying set of tools has not changed).”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/server/tools#listing-tools
- **Quote:** “To discover available tools, clients send a `tools/list` request.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/server/tools#calling-tools
- **Quote:** “To invoke a tool, clients send a `tools/call` request:”
- **Means:** The list may differ per caller but must not depend on earlier requests. Keep the order stable so hosts can cache it.

### A9. `content`, `structuredContent` and `outputSchema` — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/server/tools#structured-content
- **Quote:** “Structured content is returned as a JSON value in the `structuredContent` field of a result.”
- **Quote:** “For backwards compatibility, a tool that returns structured content SHOULD also return the serialized JSON in a TextContent block.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/server/tools#output-schema
- **Quote:** “Servers MUST provide structured results that conform to this schema.”
- **Quote:** “Clients SHOULD validate structured results against this schema.”
- **Means:** `content` is what a text-only host or the model reads; `structuredContent` is machine-readable data that must match the tool's `outputSchema` if one is declared.

### A10. Tool errors (`isError`) versus protocol errors — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/server/tools#error-handling
- **Quote:** “Protocol Errors indicate issues with the request structure itself that models are less likely to be able to fix:”
- **Quote:** “Tool Execution Errors contain actionable feedback that language models can use to self-correct and retry with adjusted parameters:”
- **Quote:** “Clients SHOULD provide tool execution errors to language models to enable self-correction.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/schema#calltoolresult-iserror
- **Quote:** “Any errors that originate from the tool SHOULD be reported inside the result object, with `isError` set to true, not as an MCP protocol-level error response.”
- **Means:** A business failure ("quote expired") is a normal HTTP 200 result with `isError: true` so the model can read it. JSON-RPC errors are for malformed requests and unknown tools.

### A11. Tool annotations are hints, and untrusted — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/schema#toolannotations
- **Quote:** “NOTE: all properties in `ToolAnnotations` are hints.”
- **Quote:** “Clients should never make tool use decisions based on `ToolAnnotations` received from untrusted servers.”
- **Quote:** “If true, the tool does not modify its environment. Default: false”
- **Quote:** “If true, calling the tool repeatedly with the same arguments will have no additional effect on its environment.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/server/tools#tool
- **Quote:** “For trust & safety and security, clients MUST consider tool annotations to be untrusted unless they come from trusted servers.”
- **Means:** Five fields: `title`, `readOnlyHint` (default false), `destructiveHint` (default true), `idempotentHint` (default false), `openWorldHint` (default true). They only describe; they enforce nothing. Hosts use them to decide whether to ask the user first (F-A7).

### A12. Tool names — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/server/tools#tool-names
- **Quote:** “Tool names SHOULD be between 1 and 128 characters in length (inclusive).”
- **Quote:** “Tool names SHOULD be unique within a server.”
- **Means:** The protocol allows 128 characters; Claude's directory allows 64 (F-A7). `limits.maxToolNameLength: 64` in `src/platforms/*.ts` is the Claude number.

### A13. Resources: `resources/list` and `resources/read` — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/server/resources#capabilities
- **Quote:** “Servers that support resources MUST declare the `resources` capability:”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/server/resources#listing-resources
- **Quote:** “To discover available resources, clients send a `resources/list` request.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/server/resources#reading-resources
- **Quote:** “To retrieve resource contents, clients send a `resources/read` request.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/server/resources#error-handling
- **Quote:** “If the requested resource does not exist, servers MUST return a JSON-RPC error with code `-32602` (Invalid Params).”
- **Means:** A resource is data addressed by a URI that the host (not the model) chooses to read. This server's only resources are the widget HTML pages.

### A14. The server `instructions` field — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/server/discover
- **Quote:** “`server/discover` lets a client query a server's supported protocol versions, capabilities, and identity before sending any other requests.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/server/discover#discoverresult
- **Quote:** “`instructions`: Optional natural-language guidance for LLMs on how to use this server effectively”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/schema#discoverresult-instructions
- **Quote:** “It should focus on information that helps the model use the server effectively and should not duplicate information already in tool descriptions.”
- **Means:** In this revision the instructions travel in the `server/discover` result (older clients get them from `initialize`). The host may put them in the model's system prompt, or ignore them.

### A15. Pagination, and the ordering rule — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/server/utilities/pagination#pagination-model
- **Quote:** “Pagination in MCP uses an opaque cursor-based approach, instead of numbered pages.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/server/utilities/pagination#implementation-guidelines
- **Quote:** “Clients MUST treat cursors as opaque tokens:”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/server/utilities/pagination#error-handling
- **Quote:** “Invalid cursors SHOULD result in an error with code -32602 (Invalid params).”
- **Means:** Protocol pagination applies to `tools/list`, `resources/list`, `resources/templates/list` and `prompts/list`. The deterministic-order sentence exists only for `tools/list` (quoted in A8, and repeated as minor change 3 in the changelog); the pagination page itself only says servers should "Provide stable cursors".

### A16. Cache hints on list and read results — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/server/utilities/caching#cacheable-results
- **Quote:** “Servers MUST include caching hints on results with `resultType: "complete"` returned by the following operations:”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/server/utilities/caching#cache-scope-field
- **Quote:** “The `cacheScope` field controls who may cache a response, analogous to HTTP `Cache-Control: public` vs `Cache-Control: private`.”
- **Means:** `tools/list`, `resources/list`, `resources/read` and `server/discover` results carry `ttlMs` and `cacheScope`. The SDK fills them in; with no configuration it sends `ttlMs: 0` (E11).

### A17. Elicitation: form mode and URL mode — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation#capabilities
- **Quote:** “Clients that support elicitation MUST declare the `elicitation` capability in `_meta.io.modelcontextprotocol/clientCapabilities` on each request:”
- **Quote:** “For backwards compatibility, an empty capabilities object is equivalent to declaring support for `form` mode only:”
- **Quote:** “Servers MUST NOT send elicitation requests with modes that are not supported by the client.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation#user-interaction-model
- **Quote:** “Servers MUST NOT use form mode elicitation to request sensitive information such as passwords, API keys, access tokens, or payment credentials”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation#url-mode-elicitation-requests
- **Quote:** “URL mode elicitation enables servers to direct users to external URLs for out-of-band interactions that must not pass through the MCP client.”
- **Quote:** “The response with `action: "accept"` indicates that the user has consented to the interaction. It does not mean that the interaction is complete.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation#safe-url-handling
- **Quote:** “MUST NOT provide a URL which is pre-authenticated to access a protected resource, as the URL could be used to impersonate the user by a malicious client.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation#phishing
- **Quote:** “The MCP Server MUST verify the identity of the user who opens the URL before accepting information.”
- **Means:** Form mode: the host shows a small form and the answer comes back through the host. URL mode: the host opens a page on your site and learns nothing but "the user agreed to open it"; you find out the real outcome from your own records when the call is retried.

### A18. The "input required" result and `requestState` (the spec's name: Multi Round-Trip Requests, MRTR) — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/mrtr#server-requirements-basic-workflow
- **Quote:** “If a client request contains a `requestState` field, servers MUST treat `requestState` as an attacker-controlled input.”
- **Quote:** “Servers MUST include at least one of `inputRequests` or `requestState` in every `InputRequiredResult` response.”
- **Quote:** “Servers MUST NOT send an `inputRequests` that the client has not declared support for in its capabilities.”
- **Quote:** “Servers MUST NOT assume that clients will fulfill the `inputRequests` or retry the original request.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/mrtr#client-requirements-basic-workflow
- **Quote:** “If an `InputRequiredResult` contains the `requestState` field, the client MUST echo back the exact value of that field when retrying the original request.”
- **Quote:** “The JSON-RPC `id` MUST be different between the initial request and the retry, as they are independent requests.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/mrtr#supported-requests
- **Quote:** “Servers MUST NOT send `InputRequiredResult` responses on any other client requests.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/server/tools#input-required-tool-results
- **Quote:** “Servers MAY respond to `tools/call` with an `InputRequiredResult` to indicate that additional input is needed before the tool call can be completed.”
- **Means:** The server answers a `tools/call` with "I need this first" plus an opaque `requestState`. The client asks the user, then sends the *same* `tools/call` again as a new request with `inputResponses` and the echoed `requestState`. The second call can land on a different machine, so the state string is the only memory, and it comes back through the client, so sign it. Item 5 of the same list recommends putting the user, a short expiry and the originating request inside the signed state. Allowed only on `tools/call`, `prompts/get` and `resources/read`.

### A19. `subscriptions/listen` and change notifications — VERIFIED (not used by the code)
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/subscriptions
- **Quote:** “`subscriptions/listen` opens a long-lived notification stream from the server to the client.”
- **Quote:** “It replaces the former `resources/subscribe` RPC and the HTTP GET endpoint.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/subscriptions#opening-a-stream
- **Quote:** “The server MUST NOT send notification types the client has not explicitly requested.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/server/tools#list-changed-notification
- **Quote:** “When the list of available tools changes, servers that declared the `listChanged` capability SHOULD send a notification to clients that have opened a `subscriptions/listen` stream with `toolsListChanged: true`:”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/server/resources#subscriptions
- **Quote:** “The server delivers `notifications/resources/updated` on the resulting stream whenever a watched resource changes.”
- **Means:** One long-lived POST whose response stream carries `notifications/tools/list_changed`, `notifications/resources/list_changed` and `notifications/resources/updated`, only for what the client asked for.

### A20. Idempotency and retries of `tools/call` — VERIFIED (what exists); no dedicated page found
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/changelog#major-changes
- **Quote:** “A broken response stream loses the in-flight request; clients MUST re-issue it as a new request with a new request ID”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http#receiving-messages
- **Quote:** “Resumable SSE streams via `Last-Event-ID` are not supported.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/schema#toolannotations-idempotenthint
- **Quote:** “If true, calling the tool repeatedly with the same arguments will have no additional effect on its environment.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/server/tools#stateful-tools
- **Quote:** “MCP has no protocol-level session, so a server cannot rely on implicit per-connection state to relate one tool call to the next.”
- **Means:** The spec has no idempotency key and no retry rules for `tools/call`. What it does say: a dropped stream means the client sends the call again as a brand-new request, and the input-required round trip (A18) repeats the call by design. So the same `tools/call` can arrive twice, and the server must make that safe itself. `idempotentHint` only tells the host it is safe; one host documents acting on it (F-A8).

---

## B. MCP authorization (2026-07-28)

### B1. The authorization page; the MCP server is an OAuth resource server — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#protocol-requirements
- **Quote:** “Authorization is OPTIONAL for MCP implementations.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#roles
- **Quote:** “A protected MCP server acts as an OAuth 2.1 resource server, capable of accepting and responding to protected resource requests using access tokens.”
- **Quote:** “The authorization server is responsible for interacting with the user (if necessary) and issuing access tokens for use at the MCP server.”
- **Means:** The MCP server only checks tokens. Something else (here, the development server in `src/auth/devServer.ts`; in production, the company's own login) issues them.

### B2. OAuth 2.1 with PKCE — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#overview
- **Quote:** “Authorization servers MUST implement OAuth 2.1 with appropriate security measures for both confidential and public clients.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations#authorization-code-protection
- **Quote:** “MCP clients MUST use the `S256` code challenge method when technically capable, as required by OAuth 2.1 Section 4.1.1.”
- **Quote:** “If `code_challenge_methods_supported` is absent, the authorization server does not support PKCE and MCP clients MUST refuse to proceed.”
- **URL:** https://datatracker.ietf.org/doc/html/draft-ietf-oauth-v2-1-13#section-4.1.1
- **Quote:** “Clients MUST use code_challenge and code_verifier and authorization servers MUST enforce their use except under the conditions described in Section 7.5.1.”
- **URL:** https://www.rfc-editor.org/rfc/rfc7636.html#section-4.2
- **Quote:** “If the client is capable of using "S256", it MUST use "S256", as "S256" is Mandatory To Implement (MTI) on the server.”
- **Means:** The authorization server must advertise `code_challenge_methods_supported: ["S256"]` or MCP clients refuse to sign in. PKCE: the client sends a hash at the start and the secret it was hashed from at the end, so a stolen code is useless.

### B3. Protected Resource Metadata (RFC 9728) and the `WWW-Authenticate` header — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/authorization-server-discovery#authorization-server-location
- **Quote:** “The Protected Resource Metadata document returned by the MCP server MUST include the `authorization_servers` field containing at least one authorization server.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/authorization-server-discovery#protected-resource-metadata-discovery-requirements
- **Quote:** “MCP servers MUST implement one of the following discovery mechanisms to provide authorization server location information to MCP clients:”
- **Quote:** “WWW-Authenticate Header: Include the resource metadata URL in the `WWW-Authenticate` HTTP header under `resource_metadata` when returning `401 Unauthorized` responses, as described in RFC9728 Section 5.1.”
- **URL:** https://www.rfc-editor.org/rfc/rfc9728.html#section-5.1
- **Quote:** “This specification introduces a new parameter in the WWW-Authenticate HTTP response header field to indicate the protected resource metadata URL:”
- **Means:** An unauthenticated call gets HTTP 401 with `WWW-Authenticate: Bearer resource_metadata="…"`. That URL returns a small JSON document saying "tokens for this endpoint come from that authorization server". This is how a host that has never seen the server finds the login page.

### B4. Resource Indicators (RFC 8707) and audience binding — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#resource-parameter-implementation
- **Quote:** “MCP clients MUST implement Resource Indicators for OAuth 2.0 as defined in RFC 8707 to explicitly specify the target resource for which the token is being requested.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#token-handling
- **Quote:** “MCP servers MUST validate that access tokens were issued specifically for them as the intended audience, according to RFC 8707 Section 2.”
- **Quote:** “MCP servers MUST NOT accept or transit any other tokens.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations#access-token-privilege-restriction
- **Quote:** “MCP servers MUST only accept tokens specifically intended for themselves and MUST reject tokens that do not include them in the audience claim or otherwise verify that they are the intended recipient of the token.”
- **URL:** https://www.rfc-editor.org/rfc/rfc8707.html#section-2
- **Quote:** “Indicates the target service or resource to which access is being requested.”
- **URL:** https://www.rfc-editor.org/rfc/rfc8707.html
- **Quote:** “When the authorization server is informed of the resource that will process the access token, it can restrict the intended audience of that token to the given resource such that the token cannot be used successfully at other resources.”
- **Means:** The client names the exact MCP URL it wants a token for (`resource=`); the token carries that URL as its audience; the server refuses any token whose audience is not its own URL. A token for one endpoint must not work at another.

### B5. Authorization Server Metadata (RFC 8414) — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#overview
- **Quote:** “MCP authorization servers MUST provide at least one of the following discovery mechanisms:”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/authorization-server-discovery#authorization-server-metadata-discovery
- **Quote:** “MCP uses the default `oauth-authorization-server` well-known URI suffix defined in RFC 8414 Section 3.1 for authorization server metadata discovery.”
- **URL:** https://www.rfc-editor.org/rfc/rfc8414.html#section-3
- **Quote:** “By default, the well-known URI string used is "/.well-known/oauth-authorization-server".”
- **Means:** The authorization server publishes its own JSON document listing the authorize, token and registration endpoints and what it supports. Clients also accept OpenID Connect discovery.

### B6. Dynamic Client Registration (RFC 7591), now deprecated in MCP — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration#dynamic-client-registration
- **Quote:** “Dynamic Client Registration is deprecated. New implementations should use Client ID Metadata Documents instead.”
- **Quote:** “This option is included for backwards compatibility with earlier versions of the MCP authorization spec.”
- **URL:** https://www.rfc-editor.org/rfc/rfc7591.html
- **Quote:** “This specification defines mechanisms for dynamically registering OAuth 2.0 clients with authorization servers.”
- **Means:** DCR lets a host create its own `client_id` by POSTing to `/register`. Still needed today: Claude falls back to it (F-A2). The repository's research notes also report grok.com using it, from third-party sources I did not re-open (see the last section).

### B7. Client ID Metadata Documents (CIMD) — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration#client-id-metadata-documents
- **Quote:** “This approach enables clients to use HTTPS URLs as client identifiers, where the URL points to a JSON document containing client metadata.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration#implementation-requirements
- **Quote:** “MUST validate that the fetched document's `client_id` matches the URL exactly”
- **Quote:** “MUST validate redirect URIs presented in an authorization request against those in the metadata document”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations#client-id-metadata-document-security
- **Quote:** “Authorization servers fetching metadata documents SHOULD consider Server-Side Request Forgery (SSRF) risks, as described in OAuth Client ID Metadata Document: Server Side Request Forgery (SSRF) Attacks.”
- **URL:** https://datatracker.ietf.org/doc/html/draft-ietf-oauth-client-id-metadata-document-00
- **Quote:** “This specification defines a mechanism through which an OAuth client can identify itself to authorization servers, without prior dynamic client registration or other existing registration.”
- **Means:** The `client_id` is a URL. The authorization server downloads it, checks it names itself, and uses its `redirect_uris`. No client database. The authorization server says it supports this with `client_id_metadata_document_supported: true`. Note this is an IETF draft (`-00`), not an RFC.

### B8. Scopes and the `insufficient_scope` step-up challenge — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#scope-selection-strategy
- **Quote:** “MCP servers SHOULD include a `scope` parameter in the `WWW-Authenticate` header as defined in RFC 6750 Section 3 to indicate the scopes required for accessing the resource.”
- **Quote:** “The `scopes_supported` field is intended to represent the minimal set of scopes necessary for basic functionality (see Scope Minimization), with additional scopes requested incrementally through the step-up authorization flow steps described in the Scope Challenge Handling section.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#runtime-insufficient-scope-errors
- **Quote:** “When a client makes a request with an access token with insufficient scope during runtime operations, the server SHOULD respond with:”
- **Quote:** “`HTTP 403 Forbidden` status code (per RFC 6750 Section 3.1)”
- **Quote:** “Whatever scope-inclusion strategy a server adopts, servers SHOULD include all scopes required for the current operation in a single challenge.”
- **URL:** https://www.rfc-editor.org/rfc/rfc6750.html#section-3.1
- **Quote:** “The resource server SHOULD respond with the HTTP 403 (Forbidden) status code and MAY include the "scope" attribute with the scope necessary to access the protected resource.”
- **Means:** No token: 401. Token without the needed scope: 403 with `WWW-Authenticate: Bearer error="insufficient_scope", scope="…"`, and the host sends the user back to consent for more ("step-up"). In this flow, which is the specification's and Claude's (F-A3), both are HTTP responses; a server built on the SDK has to send them before the tool runs, because a tool handler can only produce a 200 (E7). ChatGPT is the exception: it starts sign-in from a challenge carried in a tool result (F-O3).

### B9. Issuer in the authorization response (RFC 9207) — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#authorization-response-validation
- **Quote:** “MCP authorization servers SHOULD include the `iss` parameter in authorization responses, including error responses, as defined in RFC9207 Section 2.”
- **Quote:** “Authorization servers that include the `iss` parameter MUST advertise this by setting `authorization_response_iss_parameter_supported` to `true` in their metadata (RFC9207 Section 2.3).”
- **URL:** https://www.rfc-editor.org/rfc/rfc9207.html
- **Quote:** “This document specifies a new parameter called iss.”
- **Means:** The redirect back to the host carries `iss=<issuer>` so the host can tell which authorization server answered. ChatGPT picks its redirect URI based on this (F-O3).

### B10. Redirect URIs, token lifetime, refresh rotation — VERIFIED
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations#communication-security
- **Quote:** “All redirect URIs MUST be either `localhost` or use HTTPS.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations#open-redirection
- **Quote:** “Authorization servers MUST validate exact redirect URIs against pre-registered values to prevent redirection attacks.”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations#token-theft
- **Quote:** “Authorization servers SHOULD issue short-lived access tokens to reduce the impact of leaked tokens.”
- **Quote:** “For public clients, authorization servers MUST rotate refresh tokens as described in OAuth 2.1 Section 4.3.1 "Token Endpoint Extension".”

---

## C. MCP Apps extension (UI in chat)

Version: the only dated specification is **2026-01-26**, status "Stable"; a `draft` file also exists in the same folder (status "Draft", last changed 2026-11-04). The code targets 2026-01-26 (`widgets/bridge.ts`, `:5`). The spec lives in GitHub, not on modelcontextprotocol.io.

### C1. Overview page — VERIFIED
- **URL:** https://modelcontextprotocol.io/extensions/apps/overview
- **Quote:** “MCP Apps let servers return interactive HTML interfaces (data visualizations, forms, dashboards) that render directly in the chat.”
- **URL:** https://modelcontextprotocol.io/extensions/apps/overview#how-mcp-apps-work
- **Quote:** “The core pattern combines two MCP primitives: a tool that declares a UI resource in its description, plus a UI resource that renders data as an interactive HTML interface.”
- **Quote:** “The app and host communicate through a JSON-RPC protocol that forms its own dialect of MCP.”
- **Means:** A "widget" or "card" is an HTML page the server offers as a resource. A tool points at it. The host loads it in a sandboxed iframe and passes it the tool result.

### C2. The dated specification and its identifier — VERIFIED
- **URL:** https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L9
- **Quote:** “Status: Stable (2026-01-26)”
- **URL:** https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L40
- **Quote:** “This extension is identified as: `io.modelcontextprotocol/ui`”
- **URL:** https://modelcontextprotocol.io/extensions/overview
- **Quote:** “Allows MCP Servers to display interactive UI elements (charts, forms, video players) inline within conversations.”
- **Means:** Cite `apps.mdx` (2026-01-26) for wire details. The extensions overview page lists MCP Apps with stage "Stable".

### C3. `ui://` resources and the MIME type — VERIFIED
- **URL:** https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L265-L270
- **Quote:** “URI MUST start with `ui://` scheme”
- **Quote:** “`mimeType` MUST be `text/html;profile=mcp-app` (other types reserved for future extensions)”
- **Quote:** “Content MUST be valid HTML5 document”
- **Means:** Exactly this scheme and this MIME string, or hosts will not treat the resource as an app.

### C4. Linking a tool to its UI: `_meta.ui.resourceUri` — VERIFIED
- **URL:** https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L319-L347
- **Quote:** “Tools are associated with UI resources through the `_meta.ui` field:”
- **Quote:** “The flat `_meta["ui/resourceUri"]` format is deprecated. Use `_meta.ui.resourceUri` instead. The deprecated format will be removed before GA.”
- **URL:** https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L386-L393
- **Quote:** “If host does not support MCP Apps, tool behaves as standard tool (text-only fallback)”
- **Quote:** “Host MUST use `resources/read` to fetch the referenced resource URI”
- **Means:** The link is metadata on the tool definition, not on the result. A host without MCP Apps ignores it and shows the text.

### C5. Tool visibility: `_meta.ui.visibility` — VERIFIED
- **URL:** https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L395-L402
- **Quote:** “`visibility` defaults to `["model", "app"]` if omitted”
- **Quote:** “Host MUST NOT include tools in the agent's tool list when their visibility does not include `"model"` (e.g., `visibility: ["app"]`)”
- **Quote:** “Host MUST reject `tools/call` requests from apps for tools that don't include `"app"` in visibility”
- **Means:** `["app"]` hides a tool from the model so only the widget can call it. The *host* enforces this; the server still receives an ordinary `tools/call`, so it must keep checking the caller's token and scopes itself (my reading; the page only places the duty on the host).

### C6. Content Security Policy fields — VERIFIED
- **URL:** https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L114-L135
- **Quote:** “Origins for network requests (fetch/XHR/WebSocket)”
- **Quote:** “Maps to CSP `connect-src` directive”
- **Quote:** “Origins for static resources (images, scripts, stylesheets, fonts, media)”
- **URL:** https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L272-L287
- **Quote:** “If `ui.csp` is omitted, Host MUST use:”
- **Quote:** “Host MAY further restrict but MUST NOT allow undeclared domains”
- **Means:** `connectDomains` = where the widget's JavaScript may call; `resourceDomains` = where it may load scripts, styles, images and fonts from. Empty means "nothing external", which is the safe default. Two more fields exist: `frameDomains` and `baseUriDomains`.

### C7. The bridge and its handshake: `ui/initialize`, `ui/notifications/initialized` — VERIFIED
- **URL:** https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L411-L413
- **Quote:** “MCP Apps uses JSON-RPC 2.0 over `postMessage` for iframe-host communication.”
- **URL:** https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L485
- **Quote:** “The Host MUST NOT send any request or notification to the View before it receives an `initialized` notification.”
- **URL:** https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L507-L512
- **Quote:** “`ui/initialize` → `ui/notifications/initialized` - MCP-like handshake (replaces custom iframe-ready pattern in MCP-UI)”
- **Quote:** “When the View sends an `ui/initialize` request to the Host, it MUST include its capabilities in the `appCapabilities` field:”
- **Means:** "View" is the spec's word for the widget. The widget speaks first (`ui/initialize`), gets theme and context back, then says `ui/notifications/initialized`; only then does the host send it anything. My advice, not a quote: register handlers before connecting so the first notification is not missed.

### C8. Host to widget: `ui/notifications/tool-result`, `ui/notifications/host-context-changed` — VERIFIED
- **URL:** https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L1145-L1155
- **Quote:** “`ui/notifications/tool-result` - Tool execution result”
- **Quote:** “Host MUST send this notification when tool execution completes (if the View is displayed during tool execution).”
- **URL:** https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L1219-L1229
- **Quote:** “`ui/notifications/host-context-changed` - Host context has changed”
- **Quote:** “This notification contains partial updates - the View SHOULD merge received fields with its current context state.”
- **Means:** The tool-result notification's `params` is the ordinary tool result (`content`, `structuredContent`, `isError`). Context changes (theme, size) arrive as partial updates.

### C9. Widget to host: `ui/notifications/size-changed` — VERIFIED
- **URL:** https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L1204-L1217
- **Quote:** “`ui/notifications/size-changed` - View's size changed”
- **Quote:** “The View SHOULD send this notification when rendered content body size changes (e.g. using ResizeObserver API to report up to date size).”
- **URL:** https://apps.extensions.modelcontextprotocol.io/api/interfaces/app.McpUiSizeChangedNotification.html
- **Quote:** “params: { height?: number; width?: number }”

### C10. Widget to host: `ui/open-link`, `ui/message`, `ui/update-model-context` — VERIFIED
- **URL:** https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L965-L996
- **Quote:** “`ui/open-link` - Request host to open external URL”
- **Quote:** “Host SHOULD open the URL in the user's default browser or a new tab.”
- **URL:** https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L998-L1034
- **Quote:** “`ui/message` - Send message content to the host's chat interface”
- **Quote:** “Host SHOULD add the message to the conversation context, preserving the specified role.”
- **Quote:** “Host MAY request user consent.”
- **URL:** https://apps.extensions.modelcontextprotocol.io/api/interfaces/app.McpUiMessageRequest.html
- **Quote:** “params: { content: ContentBlock[]; role: "user" }”
- **URL:** https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L1061-L1093
- **Quote:** “`ui/update-model-context` - Update the model context”
- **Quote:** “Each request overwrites the previous context sent by the View.”
- **Means:** A sandboxed widget cannot navigate or talk to the model directly; it asks the host. Hosts may show a confirmation first (Claude does for links, F-A5).

### C11. `tools/call` from the widget, and `ui/resource-teardown` — VERIFIED
- **URL:** https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L489-L495
- **Quote:** “UI iframes can use the following subset of standard MCP protocol messages:”
- **Quote:** “`tools/call` - Execute a tool on the MCP server”
- **URL:** https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L1171-L1202
- **Quote:** “`ui/resource-teardown` - Host notifies View before teardown”
- **Quote:** “Host SHOULD wait for a response before tearing down the resource (to prevent data loss).”
- **Means:** The widget's `tools/call` goes to the host, which forwards it to the same server with the user's token. `ui/resource-teardown` is a *request* (it has an `id`), so the widget must answer it, even with `{}`.

### C12. Capability negotiation and text fallback — VERIFIED
- **URL:** https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L1529-L1559
- **Quote:** “Servers SHOULD check client capabilities before registering UI-enabled tools.”
- **Quote:** “Tools MUST return meaningful content array even when UI is available”
- **URL:** https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning#extension-negotiation
- **Quote:** “Extensions are advertised in the `extensions` field of capabilities, which is a map of extension identifiers to per-extension settings objects.”
- **Means:** A host that renders apps says so with `extensions["io.modelcontextprotocol/ui"]` in its capabilities. Every tool must still return useful text.

### C13. Client support matrix — VERIFIED
- **URL:** https://modelcontextprotocol.io/extensions/client-matrix
- **Quote:** “Extensions are always opt-in: a client only uses an extension if both client and server declare support in the `extensions` field of their capabilities.”
- **Quote:** “This list is maintained by the community.”
- **URL:** https://modelcontextprotocol.io/extensions/apps/overview#client-support
- **Quote:** “MCP Apps are currently supported by Claude, Claude Desktop, VS Code GitHub Copilot, Microsoft 365 Copilot, Goose, Postman, MCPJam, and Archestra.AI.”
- **Means:** As rendered today, the matrix marks MCP Apps as supported for: Claude (web), Claude Desktop, VS Code GitHub Copilot, Microsoft 365 Copilot, Goose, Postman, MCPJam, ChatGPT, Cursor, Archestra.AI, PostHog Code, Kiro Crew and Glean; "Partial" for MCP Inspector; not marked for Claude Code, fast-agent and mcpc. **Grok is not a row in the table.** The marks are icons, so they are not in the page's `.md` export and cannot be quoted: this list was read from the HTML page on 2026-11-21 and is a reading of icons, not verified text. The list is community-maintained. The overview sentence quoted above is a shorter list than the matrix.

---

## D. Events extension

### D1. Status: the SEP is Final, the extension is Beta — VERIFIED
- **URL:** https://modelcontextprotocol.io/extensions/events/overview
- **Quote:** “SEP-3415 is Final, and the extension is in Beta.”
- **URL:** https://modelcontextprotocol.io/extensions/events/overview#client-support
- **Quote:** “It requires protocol revision `2026-07-28` or later.”
- **URL:** https://modelcontextprotocol.io/seps/3415-events-extension
- **Quote:** “This SEP has reached Final status and is preserved as a historical record of the design as accepted.”
- **URL:** https://modelcontextprotocol.io/extensions/overview
- **Quote:** “Subscribe to upstream events and receive them by polling, push or webhook.”
- **Means:** Not a "proposal" any more. SEP-3415 (Extensions Track, created 2026-10-05) is Final. The extension itself is at stage "Beta, destination not yet stated" on the extensions overview page: usable, breaking changes possible. Identifier `io.modelcontextprotocol/events`.

### D2. Where the specification is, and the methods — VERIFIED
- **URL:** https://github.com/modelcontextprotocol/ext-events/blob/17c0c64a5edb89dc5081d00ed50c4f836bbb67ff/specification/beta/events/events.mdx#L8-L17
- **Quote:** “This extension is in Beta. Real usage is welcome, and breaking changes are expected to be rare and will be documented.”
- **Quote:** “There are three delivery modes, advertised per event type, and none is mandatory: poll (`events/poll`), push (`events/stream`) and webhook (`events/subscribe`).”
- **URL:** https://github.com/modelcontextprotocol/ext-events/blob/17c0c64a5edb89dc5081d00ed50c4f836bbb67ff/specification/beta/events/events.mdx#L21
- **Quote:** “This extension is defined for protocol revision `2026-07-28` and later.”
- **Means:** Methods: `events/list` (what can be watched), `events/poll`, `events/stream`, `events/subscribe`, and also `events/unsubscribe` (section heading at line 649 of the same file). A server need not offer all three delivery modes.

### D3. Which clients say they implement it — VERIFIED
- **URL:** https://modelcontextprotocol.io/extensions/client-matrix
- **Quote:** “Events support marked Partial means webhook delivery only. Clients marked with a check support poll, push and webhook delivery. Most of these implementations predate SEP-3415 reaching Final and track the draft specification.”
- **URL:** https://developers.openai.com/plugins/build/mcp-events#before-you-start
- **Quote:** “ChatGPT supports webhook delivery and callback verification from the draft MCP Events specification. Polling, streaming, and the draft’s gap and terminated control notifications are not supported by this integration.”
- **Means:** In the matrix today only two rows have an Events mark: **MCPJam** (full) and **ChatGPT** ("Partial", webhook only). Claude (web, Desktop, Code) and Grok have none.

---

## E. TypeScript SDK v2

### E1. What v2 is, and where its docs are — VERIFIED
- **URL:** https://github.com/modelcontextprotocol/typescript-sdk
- **Quote:** “This is the `main` branch: v2 of the SDK (`@modelcontextprotocol/server`, `@modelcontextprotocol/client`), the stable release line, implementing the 2026-07-28 MCP spec.”
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/protocol-versions#name-the-two-eras
- **Quote:** “The `2026-07-28` revision starts the `modern` era: no `initialize`, a `server/discover` advertisement instead, and a `_meta` envelope on every request.”
- **Means:** Docs home is https://ts.sdk.modelcontextprotocol.io/v2/ (every page also exists with `.md` appended). The SDK's words: "legacy" era = 2025 revisions with a handshake; "modern" era = 2026-07-28.

### E2. `McpServer.registerTool` — VERIFIED
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/servers/tools#add-a-tool
- **Quote:** “`registerTool` takes a name, a config, and a handler.”
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/servers/tools#return-structured-output
- **Quote:** “The SDK also validates `structuredContent` against `outputSchema` at runtime before the result leaves your server, and advertises the derived JSON Schema in `tools/list` so clients can validate it too.”
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/servers/tools#annotate-the-tool
- **Quote:** “Annotations never change how the SDK runs the tool — clients use them to decide what to put in front of the end user: a host can auto-approve a read-only tool and require confirmation before a destructive one.”
- **Means:** One Zod schema gives the advertised JSON Schema, argument validation and types. Invalid arguments never reach the handler; they come back as an `isError` result.

### E3. `McpServer.registerResource` — VERIFIED
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/servers/resources#register-a-static-resource
- **Quote:** “`registerResource` takes a name, a fixed URI, metadata, and a read callback.”
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/servers/resources#return-the-contents-from-the-read-callback
- **Quote:** “The `mimeType` on each item describes that item; the `mimeType` in the registration config describes the resource as a whole in `resources/list`.”
- **Means:** That is why `src/server.ts` sets the MIME type twice.

### E4. The stateless HTTP handler is `createMcpHandler` — VERIFIED
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/serving/http#create-a-handler
- **Quote:** “`createMcpHandler` takes a factory — a function that builds and returns a fresh `McpServer` — and returns the handler that serves it.”
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/serving/http#understand-the-per-request-factory
- **Quote:** “The factory runs once per HTTP request: a fresh instance serves every request, and the handler holds nothing between requests.”
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/serving/http#validate-host-and-origin-in-front-of-it
- **Quote:** “The handler trusts its caller: it validates no `Host` header, no `Origin` header, and no token.”
- **Quote:** “On a bare fetch runtime, put `hostHeaderValidationResponse` and `originValidationResponse` (from `@modelcontextprotocol/server`) in front of `handler.fetch`”
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/serving/http#pass-authentication-through
- **Quote:** “`authInfo` is pass-through: the handler never reads it from headers and never verifies a token.”
- **Means:** `handler.fetch(request, { authInfo })` is a plain web `Request` → `Response` function. Token checks and Origin checks are the application's job, in front of it.

### E5. How the same handler serves older (2025-era) clients — VERIFIED
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/serving/legacy-clients#choose-a-legacy-posture
- **Quote:** “The default, `legacy: 'stateless'`, serves each legacy request from a fresh instance out of your factory, with no sessions.”
- **Quote:** “Per request means no sessions: under the default posture a legacy `GET` (the standalone SSE stream) and `DELETE` (session termination) answer `405 Method not allowed.` — a client that needs those needs the routing below.”
- **Means:** The endpoint answers both 2026-07-28 clients and clients that still open with `initialize`, without sessions. This matters because Claude's hosted apps document only the 2025 authorization specs (F-A1).

### E6. The `inputRequired` helpers — VERIFIED
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/servers/input-required#return-input-required-instead-of-pushing-a-request
- **Quote:** “`inputRequired(spec)` throws a `TypeError` unless `spec` carries at least one of `inputRequests` or `requestState`.”
- **Quote:** “Each embedded request is checked against the capabilities the client declared; a missing capability rejects the call with `-32021` before anything reaches the wire.”
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/servers/input-required#pick-the-embedded-request-kind
- **Quote:** “Each value in `inputRequests` is one embedded request, named by the builder that constructs it: `inputRequired.elicit` (form), `inputRequired.elicitUrl` (out-of-band URL), `inputRequired.createMessage` (sampling), and `inputRequired.listRoots()`.”
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/servers/input-required#read-the-responses-on-re-entry
- **Quote:** “`ctx.mcpReq.inputResponses` comes from the client — treat it as untrusted.”
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/servers/input-required#protect-requeststate-with-the-codec
- **Quote:** “`requestState` round-trips through the client and comes back as attacker-controlled input; the SDK applies no protection of its own.”
- **Means:** A handler returns `inputRequired({ inputRequests, requestState })` instead of a result; on the retry it reads `ctx.mcpReq.inputResponses` and `ctx.mcpReq.requestState()`. The SDK offers `acceptedContent` and `createRequestStateCodec` to validate and sign.

### E7. Errors in the SDK — VERIFIED
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/servers/errors
- **Quote:** “A tool error is a successful JSON-RPC result with `isError: true` that the model reads and recovers from.”
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/servers/errors#let-a-thrown-exception-become-a-tool-error
- **Quote:** “The SDK skips `outputSchema` validation on any `isError` result.”
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/servers/errors#choose-between-tool-error-and-protocol-error
- **Quote:** “A tool handler produces only tool errors. The SDK converts every exception it throws — including a thrown `ProtocolError` — into an `isError: true` result.”
- **Means:** A tool handler cannot produce an HTTP 401/403 or a JSON-RPC error by throwing. That is the technical reason sign-in challenges are done in `src/http/mcp.ts` before the SDK runs.

### E8. Authorization helpers — VERIFIED
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/serving/authorization#require-a-bearer-token
- **Quote:** “A request with a missing, malformed, or expired token gets `401` with the OAuth error code `invalid_token`. A valid token missing one of `requiredScopes` gets `403` with `insufficient_scope`.”
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/serving/authorization#verify-tokens-your-way
- **Quote:** “`expectedResource` makes `requireBearerAuth` accept only tokens issued for this resource (the token's audience).”
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/serving/authorization#enforce-per-operation-scopes
- **Quote:** “For scope step-up on an individual tool call, resource read, or prompt retrieval, set `scopeChallenge` on its registration — no handler or transport configuration is needed.”
- **Means:** The SDK is only the resource-server half; it never issues tokens. `scopeChallenge: requireScopes('…')` on `registerTool` gives the 403 step-up that B8 describes.

### E9. v1 to v2 migration guide — VERIFIED
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/migration/upgrade-to-v2
- **Quote:** “This guide covers upgrading from `@modelcontextprotocol/sdk` (v1.x) to the v2 packages.”
- **Quote:** “To serve both, move the entry point to `serveStdio(() => createServer())` or `createMcpHandler(() => createServer())`.”
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/migration/support-2026-07-28
- **Quote:** “Nothing in v2 puts a 2026-07-28 byte on the wire by default: a hand-constructed `Client` / `Server` / `McpServer` keeps speaking the 2025-era protocol it was written for.”
- **Means:** Most examples on the web (and in the vendor docs under F) are v1: `@modelcontextprotocol/sdk`, `server.tool()`, `StreamableHTTPServerTransport`. In v2 those are `@modelcontextprotocol/server`, `registerTool`, `createMcpHandler`.

### E10. Where client capabilities come from in a handler — VERIFIED
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/protocol-versions#compare-the-eras
- **Quote:** “This table is the only copy of the era differences in these docs.”
- **Means:** The table row "Client identity on the server" reads: 2025 era `getClientCapabilities()` / `getClientVersion()` (initialize-scoped); 2026 era `ctx.mcpReq.envelope` (per request). The row "Server→client requests" reads: 2025 era `ctx.mcpReq.elicitInput`; 2026 era `return inputRequired(...)` from the handler.

### E11. Cache hints default — VERIFIED
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/clients/caching
- **Quote:** “`ServerOptions.cacheHints` attaches a `ttlMs` and a `cacheScope` to each cacheable result it names (SEP-2549) — without one, the SDK emits `ttlMs: 0` and no client ever serves that result from cache.”
- **Means:** Explains A16 for this repository: no `cacheHints` are configured, so results say "do not cache".

### E12. The `ext-apps` package (MCP Apps SDK) — VERIFIED
- **URL:** https://apps.extensions.modelcontextprotocol.io/api/modules/server-helpers.html
- **Quote:** “Use these helpers instead of the base SDK's registerTool and registerResource when your tool should render an App in the client.”
- **Means:** The helpers are `registerAppTool`, `registerAppResource`, `getUiCapability`, and the constants `RESOURCE_MIME_TYPE` / `RESOURCE_URI_META_KEY`. API reference home: https://apps.extensions.modelcontextprotocol.io/api/

---

## F. Host-specific pages

### Anthropic / Claude

#### F-A1. Building a remote connector: transport, protocol versions, limits — VERIFIED
- **URL:** https://claude.com/docs/connectors/building
- **Quote:** “Claude implements a subset of the MCP specification, with its own callback URL and its own size and timeout limits.”
- **Quote:** “Claude also supports the legacy HTTP+SSE transport, which is being deprecated in favor of Streamable HTTP.”
- **Quote:** “Claude doesn't yet support these MCP features, so don't build a feature that depends on them:”
- **Means:** The same page has the limits table: on claude.ai and Desktop, maximum tool result "~150,000 characters" and "240 seconds per tool call"; in Claude Code, "25,000 tokens, configurable with `MAX_MCP_OUTPUT_TOKENS`". Its unsupported list is: resource subscriptions, sampling, "Advanced or draft capabilities". It names the 2025-03-26, 2025-06-18 and 2025-11-25 authorization specifications; it does not mention 2026-07-28 or elicitation.

#### F-A2. OAuth with Claude: callback URL, discovery, client registration — VERIFIED
- **URL:** https://claude.com/docs/connectors/building/authentication#callback-urls
- **Quote:** “For the hosted Claude apps, which are claude.ai on the web, Desktop, mobile, and Cowork, register exactly this redirect URI:”
- **Quote:** “For Claude Code, accept a loopback redirect on any port.”
- **URL:** https://claude.com/docs/connectors/building/authentication#serve-discovery-metadata
- **Quote:** “The `401` status is required, because Claude doesn't honor a `WWW-Authenticate` header on a `200` response.”
- **Quote:** “If you list more than one, Claude uses the first entry and doesn't fall back to later entries”
- **URL:** https://claude.com/docs/connectors/building/authentication#dcr-and-cimd-details
- **Quote:** “Claude normally selects CIMD only when your authorization server metadata advertises both `"client_id_metadata_document_supported": true` and `"none"` in `token_endpoint_auth_methods_supported`, and otherwise falls back to DCR.”
- **Means:** The URI the first quote introduces is `https://claude.ai/api/mcp/auth_callback` (shown in a code block on the page). Claude Code uses `http://localhost/callback` and `http://127.0.0.1/callback` on any port.

#### F-A3. Mixed auth ("lazy authentication"): 401 per protected tool — VERIFIED
- **URL:** https://claude.com/docs/connectors/building/lazy-authentication#answer-a-protected-call-with-401-before-the-mcp-sdk-runs
- **Quote:** “Claude starts sign-in only when the HTTP request itself fails with `401 Unauthorized` and a `WWW-Authenticate` header.”
- **Quote:** “A tool handler can't produce that response: once the MCP SDK is running a tool, whatever the handler returns is wrapped in a `200`.”
- **Quote:** “If you omit it, Claude requests every scope your protected resource metadata advertises in `scopes_supported`, plus `offline_access` if your authorization server metadata lists it, which can produce an over-broad consent prompt.”
- **URL:** https://claude.com/docs/connectors/building/lazy-authentication
- **Quote:** “A `200` with `isError: true` is an application-level tool failure.”
- **URL:** https://claude.com/docs/connectors/building/lazy-authentication#ask-for-more-scope-with-403
- **Quote:** “When a signed-in user calls a tool that needs a scope their token lacks, your server can ask Claude to re-authorize them instead of failing the call.”
- **Means:** Public tools work with no token. For a protected tool with no token, look at the JSON-RPC body in the HTTP layer and answer 401 yourself. Claude shows a Connect card and retries the same call.

#### F-A4. MCP Apps in Claude: where they render — VERIFIED
- **URL:** https://support.claude.com/en/articles/13454812-use-interactive-connectors-in-claude
- **Quote:** “Interactive connectors are available for all users on Claude, Cowork, Claude Desktop, and Claude for iOS/Android.”
- **Quote:** “No. Purchases through a connector's in-chat views aren't supported.”
- **URL:** https://claude.com/docs/connectors/building/mcp-apps/quickstart
- **Quote:** “Claude Code calls the tool as text and doesn't render the UI.”
- **Quote:** “`registerAppResource` sets the MIME type an MCP App resource must have, `text/html;profile=mcp-app`, which the SDK exports as `RESOURCE_MIME_TYPE`.”
- **Means:** "Interactive connector" is Claude's user-facing name for a connector with an MCP App. Cards must not take payment (the second quote answers the FAQ "Can interactive connectors make purchases or financial transactions?").

#### F-A5. MCP Apps in Claude: CSP, large results — VERIFIED
- **URL:** https://claude.com/docs/connectors/building/mcp-apps/design-guidelines#content-security-policy
- **Quote:** “All external origins are blocked by default.”
- **Quote:** “If you set `baseUriDomains`, Claude ignores it and keeps the base URI on your app's own origin.”
- **URL:** https://claude.com/docs/connectors/building/mcp-apps/troubleshooting
- **Quote:** “When a tool result exceeds approximately 150,000 characters and Claude's code execution sandbox is active, Claude writes the result to the sandbox filesystem instead of passing it inline to the conversation.”
- **Means:** An over-long result does not just get cut; the card never receives its data. That is a second reason for the 150,000-character limit in `src/platforms/claude.ts`.

#### F-A6. Connectors directory policy — VERIFIED
- **URL:** https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy
- **Quote:** “MCP tool names must not exceed 64 characters.”
- **Quote:** “MCP servers must provide all applicable annotations for their tools, in particular readOnlyHint, destructiveHint, and title.”
- **Quote:** “Remote MCP servers should support the Streamable HTTP transport. Servers may support SSE for the time being, but in the future it will be deprecated.”
- **Quote:** “Software that transfers money or other financial assets, or executes financial transactions autonomously on behalf of users, without human-in-the-loop safeguards.”
- **Means:** This is the current policy text ("Anthropic Software Directory Policy"). The last quote is item 4.A in the list of use cases the directory does not accept.

#### F-A7. Review checklist: annotations and names — VERIFIED
- **URL:** https://claude.com/docs/connectors/building/review-criteria#provide-tool-annotations
- **Quote:** “Every tool must include a `title` and the applicable hint: `readOnlyHint: true` for read-only tools, and `destructiveHint: true` for tools that modify or delete data.”
- **Quote:** “Read-only tools can run without per-call confirmation, and destructive tools always prompt.”
- **URL:** https://claude.com/docs/connectors/building/review-criteria#keep-tool-names-short
- **Quote:** “Tool names must be 64 characters or fewer.”
- **Means:** In Claude the annotations decide whether the user is asked before a tool runs. This is the practical reason every tool definition carries all hints.

#### F-A8. Claude Code: result size, tool-name length, repeating calls — VERIFIED
- **URL:** https://code.claude.com/docs/en/mcp#raise-the-limit-for-a-specific-tool
- **Quote:** “Claude Code raises that tool's threshold to the annotated value, up to a hard ceiling of 500,000 characters.”
- **URL:** https://code.claude.com/docs/en/mcp
- **Quote:** “If you build an MCP server, mark the tools that are safe to call twice so Claude Code can repeat a call that was pending when a connection closed.”
- **Quote:** “The tool's full name is over 128 characters”
- **Means:** Claude Code saves text results longer than 50,000 characters to a file unless the tool sets `_meta["anthropic/maxResultSizeChars"]`. It may repeat a call once after a dropped connection if the tool has `idempotentHint` or `readOnlyHint` set. The 128 limit applies to the full name `mcp__<server>__<tool>`. The same page says its v2 runtime "adds MCP protocol revision 2026-07-28".

#### F-A9. Plugins and skills — VERIFIED
- **URL:** https://claude.com/docs/plugins/build
- **Quote:** “A plugin is a folder that packages skills, MCP connectors, commands, and agents, in any combination, so that people add them together.”
- **Quote:** “A remote MCP server in `.mcp.json` appears on the plugin's Connectors tab in chat and Cowork, and works once the person adds or connects it there; Claude Code connects to it directly”
- **URL:** https://claude.com/docs/skills/overview
- **Quote:** “Skills are directories containing instructions, scripts, and resources that Claude dynamically loads to handle specific tasks.”
- **URL:** https://claude.com/docs/directory/publish
- **Quote:** “If you have a remote MCP server, always submit it as an MCP connector, even when a plugin you're submitting already references it.”
- **Means:** A plugin is packaging around the connector; the tools still come from this server.

### OpenAI / ChatGPT

#### F-O1. Plugins docs index — VERIFIED
- **URL:** https://developers.openai.com/plugins/quickstart
- **Quote:** “A plugin can include skills that provide instructions and resources, an MCP server that exposes tools, or both.”
- **Quote:** “ChatGPT and Codex share one universal plugin directory.”
- **Means:** The docs index is https://developers.openai.com/plugins (opened today; it is a list of links). The repository's research notes say OpenAI renamed "apps" / "Apps SDK" to "plugins" in July 2026; I did not re-open that source today. Full text of the section in one file: https://developers.openai.com/plugins/llms-full.txt

#### F-O2. Reference: the `_meta` keys the code sends — VERIFIED
- **URL:** https://developers.openai.com/plugins/reference#_meta-fields-on-tool-descriptor
- **Quote:** “Prefer the MCP Apps standard key _meta.ui.resourceUri for linking a tool to a UI template.”
- **Quote:** “OpenAI-specific optional/compatibility alias for _meta.ui.resourceUri in ChatGPT.”
- **Quote:** “OpenAI-specific compatibility field used by existing UI integrations; prefer _meta.ui.visibility + tools/call.”
- **Quote:** “Short status text while the tool runs.”
- **Quote:** “Back-compat mirror for clients that only read _meta.”
- **URL:** https://developers.openai.com/plugins/reference
- **Quote:** “Human-readable summary surfaced to the model when the component loads, reducing redundant assistant narration.”
- **Quote:** “Standard CSP fields are superseded by _meta.ui.csp, but redirect_domains is still required for trusted openExternal destinations.”
- **Quote:** “Surfaced to the model and the component. Must match the declared outputSchema, when provided.”
- **Quote:** “Delivered only to the component. Hidden from the model.”
- **Quote:** “Dedicated origin for hosted components (required when submitting a plugin with UI; must be unique per plugin).”
- **How to read the quotes above:** they are cells of the reference table, quoted without their row label. The field each belongs to is named in the next line; that mapping was re-checked against the live table on 2026-11-21.
- **Means:** The first quote is the section's introduction. The rest are table cells and describe, in order: `_meta["openai/outputTemplate"]` (alias of `ui.resourceUri`), `_meta["openai/widgetAccessible"]` (default false), `_meta["openai/toolInvocation/invoking"]` and `…/invoked` (each "≤ 64 chars"), `_meta["securitySchemes"]` (mirror of the top-level tool field), `_meta["openai/widgetDescription"]`, `_meta["openai/widgetCSP"]`, the tool result's `structuredContent`, the tool result's `_meta`, and `_meta.ui.domain`. The page opens by saying it documents the "legacy window.openai API"; the standard is MCP Apps.

#### F-O3. Authentication, `securitySchemes`, and `_meta["mcp/www_authenticate"]` — VERIFIED
- **URL:** https://developers.openai.com/plugins/build/auth#custom-auth-with-oauth-21
- **Quote:** “For an authenticated MCP server, you are expected to implement an OAuth 2.1 flow that conforms to the MCP authorization spec.”
- **URL:** https://developers.openai.com/plugins/build/auth#triggering-authentication-ui
- **Quote:** “Triggering the tool-level OAuth flow requires both metadata (securitySchemes and the resource metadata document) and runtime errors that carry _meta["mcp/www_authenticate"].”
- **Quote:** “Declaring both noauth and oauth2 tells ChatGPT it can start with anonymous calls but that linking unlocks privileged behavior.”
- **Quote:** “If no valid token is present, return an error result that includes _meta["mcp/www_authenticate"] and make sure the value contains both an error and error_description parameter.”
- **URL:** https://developers.openai.com/plugins/build/auth#echo-the-resource-parameter-throughout-the-oauth-flow
- **Quote:** “Configure your authorization server to copy that value into the access token (commonly the aud claim) so your MCP server can verify the token was minted for it and nobody else.”
- **URL:** https://developers.openai.com/plugins/build/auth#client-registration
- **Quote:** “Use Client ID Metadata Documents (CIMD) as the preferred client registration method when your authorization server supports it and the plugin builder chooses it.”
- **URL:** https://developers.openai.com/plugins/reference#error-tool-result
- **Quote:** “RFC 7235 WWW-Authenticate challenges to trigger OAuth.”
- **Means:** ChatGPT is the opposite of Claude here: it starts sign-in from a *tool result* (HTTP 200, `isError: true`) that carries the challenge in `_meta`, plus per-tool `securitySchemes`. The auth page also gives the redirect URIs: `https://chatgpt.com/connector_platform_oauth_redirect` when the authorization server supports issuer identification (B9), otherwise `https://chatgpt.com/connector/oauth/{callback_id}`.

#### F-O4. Submission and review requirements — VERIFIED
- **URL:** https://developers.openai.com/plugins/deploy/submission#connect-and-scan-your-mcp-server
- **Quote:** “Your package can declare multiple MCP servers, but only one MCP server can be connected per plugin.”
- **URL:** https://developers.openai.com/plugins/deploy/app-review#metadata-stored-during-tool-scanning
- **Quote:** “This includes tool names, titles, and descriptions; input and output schemas; security schemes; _meta fields; tool annotations; linked UI resource metadata, including CSP settings; and MCP server instructions.”
- **URL:** https://developers.openai.com/plugins/deploy/app-review
- **Quote:** “ChatGPT may continue serving cached resource contents for up to one hour.”
- **URL:** https://developers.openai.com/plugins/build/mcp-server#deploy-the-endpoint
- **Quote:** “Support the MCP streamable HTTP transport.”
- **Means:** Review reads everything the endpoint advertises, including the instructions and every `_meta` key, so those strings are reviewed text. The widget HTML can be cached for an hour; my reading is that the `ui://` URI should change when the card changes in an incompatible way.

#### F-O5. Plugin guidelines — VERIFIED
- **URL:** https://developers.openai.com/plugins/plugin-guidelines#correct-annotation
- **Quote:** “Set readOnlyHint, destructiveHint, and openWorldHint to the appropriate explicit boolean values (true or false) in each tool’s annotations object.”
- **Quote:** “Use false for external-state changes, persisting artifacts, starting stateful jobs or workflows, queuing work, or write-style outbound actions such as posting messages, sending emails, or uploading files.”
- **URL:** https://developers.openai.com/plugins/plugin-guidelines
- **Quote:** “Real-money gambling services, casino credits, sportsbook wagers, crypto-casino tokens”
- **Means:** The last quote is an item under section 5.2, the list of goods and services plugins may not "sell, promote, facilitate, or meaningfully enable". It is why `src/platforms/chatgpt.ts` and `:41-44` describe the ChatGPT endpoint as a prototype.

#### F-O6. How much of `instructions` ChatGPT reads — VERIFIED
- **URL:** https://developers.openai.com/plugins/build/mcp-server#create-the-server
- **Quote:** “ChatGPT and Codex use these instructions alongside tool metadata.”
- **Quote:** “Keep the most important details in the first 512 characters.”
- **URL:** https://developers.openai.com/plugins/changelog
- **Quote:** “ChatGPT now reads MCP server instructions returned during initialization and uses them alongside tool metadata to understand cross-tool workflows, constraints, and server-wide guidance.”
- **Means:** The page gives guidance ("first 512 characters"), not a stated hard cut-off. The changelog entry is dated 2026-05-26.

#### F-O7. MCP Apps in ChatGPT — VERIFIED
- **URL:** https://developers.openai.com/plugins/build/chatgpt-ui#start-with-mcp-apps
- **Quote:** “Declare the UI resource with _meta.ui.resourceUri.”
- **URL:** https://developers.openai.com/plugins/build/chatgpt-ui#prefer-shared-fields-and-methods
- **Quote:** “The compatibility aliases remain available for existing integrations. New UI should use the shared fields and bridge methods in the middle column.”
- **Means:** ChatGPT renders the same `ui://` cards through the same `ui/*` bridge as Claude. The table on that page maps each standard method to its old `window.openai` name (for example `ui/message` ↔ `window.openai.sendFollowUpMessage`).

### xAI / Grok

#### F-X1. Custom connectors on grok.com — VERIFIED
- **URL:** https://docs.x.ai/grok/connectors#custom-mcp-connectors
- **Quote:** “If you need to connect Grok to a service not available in the catalog, you can bring your own Model Context Protocol (MCP) server.”
- **Quote:** “Enter the MCP server URL and complete any required authentication.”
- **Quote:** “Your MCP server must be reachable over the public internet.”
- **URL:** https://docs.x.ai/grok/connectors/custom-mcp-tunneling
- **Quote:** “Servers running on localhost or a private network address (such as 127.0.0.1, 10.x.x.x, 172.16.x.x, or 192.168.x.x) are not directly reachable, and Grok will reject these URLs.”
- **Quote:** “If your MCP server requires OAuth or API keys, you will still complete that flow in Grok after providing the tunnel URL.”
- **Means:** Grok adds a server by URL at grok.com/connectors → New Connector → Custom. xAI documents nothing more about the OAuth it expects (see the last section).

#### F-X2. The remote MCP tool on the xAI API — VERIFIED
- **URL:** https://docs.x.ai/developers/tools/remote-mcp
- **Quote:** “Remote MCP tools are supported in the xAI native SDK, the OpenAI compatible Responses API, and the Speech to Speech API.”
- **Quote:** “The require_approval and connector_id parameters in the OpenAI Responses API are not currently supported.”
- **Quote:** “The URL of the MCP server to connect to. Only Streaming HTTP and SSE transports are supported.”
- **Means:** Over the API there is no approval step between the model and an MCP tool. The page lists an `authorization` parameter for a token the caller supplies and describes no OAuth flow. That is why the server-side approval page matters for Grok (`src/platforms/grok.ts`).

#### F-X3. The release note about connector apps — VERIFIED
- **URL:** https://grok.com/release-notes#oct-03-2026
- **Quote:** “Connector apps now appear right where Grok places them in its answer, instead of above it.”
- **Quote:** “Interactive app cards in shared chats are view-only and can't use your connectors.”
- **Means:** This is the entry behind the comment at `src/platforms/grok.ts`. It confirms that grok.com shows "connector apps" and "interactive app cards". It does **not** mention MCP Apps, `ui://` or custom connectors, and the xAI docs contain no such mention either (last section). The comment's caution ("has not been tested with this server") is the right wording. The page is rendered in the browser; the text and the `oct-03-2026` anchor are in the page data, so a plain HTTP fetch shows it only inside a script block.

#### F-X4. Grok Bot apps — VERIFIED
- **URL:** https://docs.x.ai/grok-bot/computer-and-apps
- **Quote:** “A Bot can also add an MCP server that isn't in the catalog, by URL or by a command that runs on its computer; a server started by a command is available to your other Bots too.”
- **Quote:** “Remote HTTPS takes a Server URL, with optional HTTP headers and an OAuth Client ID (a Client Secret field appears once you enter one); Command takes a Command and its Arguments.”
- **Means:** Grok Bot is a separate product from grok.com chat; it calls MCP servers "apps" and "plugins".

---

## G. Read these first

### G1. What MCP is — VERIFIED
- **URL:** https://modelcontextprotocol.io/docs/2026-07-28/getting-started/intro
- **Quote:** “MCP (Model Context Protocol) is an open-source standard for connecting AI applications to external systems.”

### G2. Architecture overview — VERIFIED
- **URL:** https://modelcontextprotocol.io/docs/2026-07-28/learn/architecture#participants
- **Quote:** “MCP Host: The AI application that coordinates and manages one or multiple MCP clients”
- **Quote:** “MCP Server: A program that provides context to MCP clients”
- **URL:** https://modelcontextprotocol.io/docs/2026-07-28/learn/architecture#statelessness-and-discovery
- **Quote:** “Every request carries the protocol version and the capabilities relevant to that request in its `_meta` field, so the server can process each request on its own.”
- **Means:** The best single page for the vocabulary (host, client, server, primitives) and it has a worked JSON example of discovery, `tools/list` and `tools/call`.

### G3. "Build an MCP server" tutorial — VERIFIED
- **URL:** https://modelcontextprotocol.io/docs/2026-07-28/develop/build-server
- **Quote:** “In this tutorial, we'll build a simple MCP weather server and connect it to a host, Claude for Desktop.”
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/
- **Quote:** “The Model Context Protocol (MCP) is an open standard that connects AI applications to the systems where your data and tools live.”
- **Means:** The tutorial builds a local (stdio) server. For a remote TypeScript server like this one, the SDK's own guide (second URL, then "Build a server" and "Serve over HTTP") is closer.

### G4. MCP Inspector — VERIFIED
- **URL:** https://modelcontextprotocol.io/docs/2026-07-28/tools/inspector
- **Quote:** “The MCP Inspector is the reference developer tool for testing and debugging MCP servers.”
- **Means:** Run `npx @modelcontextprotocol/inspector` and point it at `http://localhost:3365/mcp` to see the tool list, call tools and step through OAuth. Source: https://github.com/modelcontextprotocol/inspector (opened today).

### G5. JSON-RPC 2.0 — VERIFIED
- **URL:** https://www.jsonrpc.org/specification#notification
- **Quote:** “A Notification is a Request object without an "id" member.”
- **URL:** https://www.jsonrpc.org/specification#error_object
- **Quote:** “When a rpc call encounters an error, the Response Object MUST contain the error member with a value that is a Object with the following members:”
- **Means:** Every MCP message is one of three JSON shapes: request (`id` + `method`), response (`id` + `result` or `error`), notification (`method`, no `id`). The error codes MCP reuses (`-32601` method not found, `-32602` invalid params) are defined on this page. One difference: JSON-RPC allows batches; MCP's HTTP transport takes one message per POST (A7).

## H. Skills extension (skills served over MCP)

**The code does not use this extension** (nothing under `src/`, `app/` or `widgets/` mentions skills), so there are no mismatches to report; H7 says where it would go.

Three things that are easy to get wrong here: there is **no dated specification** (the spec is a "Beta" file, not a date-stamped one); the status is two things (SEP **Final**, extension **Beta**); and besides `skills/list` and `skills/get` there is an optional third method, `resources/directory/read`. Skill *files* are not fetched by a skills method at all; they are ordinary resources read with `resources/read`.

### H1. Overview page, identifier, status — VERIFIED
- **URL:** https://modelcontextprotocol.io/extensions/skills/overview
- **Quote:** “SEP-2640 is Final.”
- **Quote:** “SDK and host support is still being implemented;”
- **Quote:** “The Skills extension allows MCP servers to expose workflow instructions and supporting files to clients.”
- **URL:** https://modelcontextprotocol.io/seps/2640-skills-extension
- **Quote:** “This SEP has reached Final status and is preserved as a historical record of the design as accepted.”
- **URL:** https://modelcontextprotocol.io/extensions/overview
- **Quote:** “Discover workflow instructions and read supporting files through MCP resources.”
- **URL:** https://github.com/modelcontextprotocol/ext-skills
- **Quote:** “The specification is a released revision and is not edited in place. The extension is at the Beta stage of the extension lifecycle.”
- **Means:** Identifier `io.modelcontextprotocol/skills`. SEP-2640 (Extensions Track, created 2026-04-23; the repository README says its pull request merged 2026-09-13) is Final. The extension's lifecycle stage is Beta ("Beta, destination not yet stated" on the extensions overview page), the same stage as Events (D1): usable, breaking changes possible. A skill here is an "Agent Skill": a folder with a `SKILL.md` plus optional supporting files.

### H2. The specification, and what it adds to the protocol — VERIFIED
- **URL:** https://github.com/modelcontextprotocol/ext-skills/blob/ff224337b01f0c9b18b81dcf99eefe66e9a52b5c/specification/beta/skills.mdx#L10-L14
- **Quote:** “This extension defines how a server serves Agent Skills over MCP using the existing Resources primitive.”
- **Quote:** “`skills/list`, which enumerates the skills a server serves.”
- **Quote:** “`skills/get`, which returns the entry for a single skill by URI.”
- **Quote:** “`resources/directory/read` (optional), which lists the direct children of a directory resource.”
- **URL:** https://github.com/modelcontextprotocol/ext-skills/blob/ff224337b01f0c9b18b81dcf99eefe66e9a52b5c/specification/beta/skills.mdx#L27-L31
- **Quote:** “This extension is identified as: `io.modelcontextprotocol/skills`.”
- **Quote:** “This page specifies the extension against base protocol revision `2026-07-28` or later.”
- **URL:** https://github.com/modelcontextprotocol/ext-skills/blob/ff224337b01f0c9b18b81dcf99eefe66e9a52b5c/specification/beta/skills.mdx#L62-L67
- **Quote:** “A server that declares this extension MUST implement `skills/list` and `skills/get`.”
- **Quote:** “A server declaring this extension therefore MUST also declare the `resources` capability.”
- **Quote:** “To a client that does not implement this extension, `skill://` resources are ordinary resources.”
- **Means:** The source of truth is `specification/beta/skills.mdx` in the `ext-skills` repository (commit permalink above, last changed 2026-10-29, byte-identical to `main` today). There is no dated folder such as MCP Apps has. A server opts in by listing the identifier under `capabilities.extensions`, with one optional setting, `directoryRead`.

### H3. `skill://` URIs and the `SKILL.md` rules a server must follow — VERIFIED
- **URL:** https://github.com/modelcontextprotocol/ext-skills/blob/ff224337b01f0c9b18b81dcf99eefe66e9a52b5c/specification/beta/skills.mdx#L71-L75
- **Quote:** “A skill served over MCP MUST conform to the Agent Skills specification.”
- **Quote:** “Every skill MUST contain a `SKILL.md` file at its root.”
- **Quote:** “`SKILL.md` MUST begin with YAML frontmatter containing at minimum the `name` and `description` fields as defined by the Agent Skills specification.”
- **URL:** https://github.com/modelcontextprotocol/ext-skills/blob/ff224337b01f0c9b18b81dcf99eefe66e9a52b5c/specification/beta/skills.mdx#L82-L108
- **Quote:** “Servers SHOULD use the `skill://` URI scheme, under which the resource URI has the form:”
- **Quote:** “The final segment of `<skill-path>` MUST equal the skill's `name` as declared in its `SKILL.md` frontmatter.”
- **Quote:** “A host MUST NOT conclude that a resource is a skill merely because its URI carries a particular scheme.”
- **URL:** https://github.com/modelcontextprotocol/ext-skills/blob/ff224337b01f0c9b18b81dcf99eefe66e9a52b5c/specification/beta/skills.mdx#L227-L243
- **Quote:** “When `resources` is an array, it MUST be complete.”
- **Quote:** “Servers SHOULD NOT serve a skill that exceeds either limit.”
- **URL:** https://agentskills.io/specification#name-field
- **Quote:** “Must be 1-64 characters”
- **Quote:** “Must match the parent directory name”
- **URL:** https://agentskills.io/specification#description-field
- **Quote:** “Must be 1-1024 characters”
- **Means:** The URI shape is `skill://<skill-path>/<file-path>`; the skill itself is addressed by its `SKILL.md`, for example `skill://git-workflow/SKILL.md` or `skill://acme/billing/refunds/SKILL.md`. The last folder name must equal the frontmatter `name` (lowercase letters, digits and hyphens). `skill://` is a convention (SHOULD), not what makes something a skill: only a `skills/list` entry or a `skills/get` answer does. The two limits are 512 files and 16 MiB per skill (table at lines 239-240 of the spec). The file format itself is defined by the separate Agent Skills specification, not by MCP.

### H4. The methods and what they return — VERIFIED
- **URL:** https://modelcontextprotocol.io/extensions/skills/overview#listing-skills
- **Quote:** “To discover available skills, clients send a `skills/list` request.”
- **Quote:** “A manifest MUST include `SKILL.md` and every supporting file, with each file's URI, SHA-256 digest, and byte size.”
- **Quote:** “List and get results MUST include `resultType: "complete"`, `ttlMs`, and `cacheScope`.”
- **URL:** https://modelcontextprotocol.io/extensions/skills/overview#getting-a-skill
- **Quote:** “Servers MAY return empty or partial listings, but MUST respond to `skills/get` for every skill they serve.”
- **URL:** https://modelcontextprotocol.io/extensions/skills/overview#reading-skill-content
- **Quote:** “To retrieve skill instructions or supporting files, clients send a `resources/read` request.”
- **URL:** https://github.com/modelcontextprotocol/ext-skills/blob/ff224337b01f0c9b18b81dcf99eefe66e9a52b5c/specification/beta/skills.mdx#L460
- **Quote:** “A server MAY direct the agent to specific skill URIs from its `instructions`.”
- **Means:** Each `skills/list` entry has three fields: `uri` (of the `SKILL.md`), `frontmatter` (every YAML field, unchanged, so it includes `name` and `description`), and `resources` (the full file list with a `sha256:` digest and size per file, or the string `"dynamic"`). `skills/get` returns one such entry for a URI. An unknown skill, file or directory is JSON-RPC `-32602` (overview page, "Error Handling" table). Results carry the same cache hints as other list results (A16).

### H5. How a client discovers and loads a served skill — VERIFIED
- **URL:** https://modelcontextprotocol.io/extensions/skills/overview#user-interaction-model
- **Quote:** “Skills can be selected by the model based on their names and descriptions, or explicitly by the user. The extension does not mandate a specific user interaction model.”
- **Quote:** “Reading `SKILL.md` through `resources/read` does not itself activate a skill.”
- **URL:** https://modelcontextprotocol.io/extensions/skills/overview#reading-skill-content
- **Quote:** “Hosts MUST NOT retrieve files ahead of need, including on connection, listing, or approval.”
- **URL:** https://modelcontextprotocol.io/extensions/skills/overview#integrity-and-verification
- **Quote:** “Verify each file's raw byte size and SHA-256 digest before use.”
- **URL:** https://modelcontextprotocol.io/seps/2640-skills-extension#implementation-guidelines
- **Quote:** “The following are recommendations for interoperable implementations. They are not part of the normative specification.”
- **Quote:** “The host surfaces the `name` and `description` of each enabled registry entry in the model's context, the same list the model already sees for filesystem skills, now with MCP-served entries mixed in, together with the entry's identity: the host's label for the originating server and the `SKILL.md` URI.”
- **URL:** https://agentskills.io/specification#progressive-disclosure
- **Quote:** “Metadata (~100 tokens): The name and description fields are loaded at startup for all skills”
- **Quote:** “Instructions (< 5000 tokens recommended): The full SKILL.md body is loaded when the skill is activated”
- **Means:** Yes, name and description first, body later, but as a host convention rather than a protocol rule. The intended flow: the host calls `skills/list` and shows the model each skill's `name` and `description` (taken from the entry's `frontmatter`; no file is fetched yet). When the model or the user picks one, the host reads that `SKILL.md` with `resources/read`, checks size, digest and frontmatter against the entry, asks the user for approval if it requires that, and only then puts the body in the model's context. Supporting files are read one by one when the instructions call for them. The spec leaves the user interface to the host, and the SEP's step-by-step host design is explicitly a recommendation. For a server author this means the `description` is the only text the model sees before choosing, so it carries the weight.

### H6. Which hosts load skills served by a remote MCP server today — VERIFIED
- **URL:** https://modelcontextprotocol.io/extensions/client-matrix
- **Quote:** “Discover skills and read their instructions and supporting files”
- **URL:** https://github.com/modelcontextprotocol/ext-skills/blob/92eca3c51d8ccb2200d573c26634350436f70a00/docs/implementations.md#L110
- **Quote:** “Skill import at plugin submission was rolled back in November 2026 until support ships across ChatGPT and Codex”
- **URL:** https://developers.openai.com/plugins/concepts/skills#how-skills-activate
- **Quote:** “The model first sees skill metadata, including the name and description. It loads the complete instructions when the user’s request matches the skill or the user invokes it directly.”
- **URL:** https://developers.openai.com/plugins/build/skills#create-a-skill
- **Quote:** “Each skill lives in its own directory and requires a SKILL.md file:”
- **URL:** https://claude.com/docs/skills/overview#types-of-skills
- **Quote:** “The skills available to you come from several sources:”
- **Quote:** “Partner skills: skills from Anthropic's partners, built to work with their MCP connectors”
- **URL:** https://claude.com/docs/connectors/building/what-to-build
- **Quote:** “The server gives them your connector. The plugin adds your skills and points to that same server.”
- **Quote:** “You can't submit a skill to the directory on its own, so a plugin is also how skills reach the directory.”
- **URL:** https://code.claude.com/docs/en/skills
- **Quote:** “Claude Code loads a listing of skill names and descriptions into context so Claude knows what's available.”
- **URL:** https://docs.x.ai/build/features/skills-plugins-marketplaces#skills
- **Quote:** “Grok discovers skills from:”
- **URL:** https://docs.x.ai/grok-bot/skills-routines-and-automations
- **Quote:** “Use Connect apps in the sidebar to discover and install supported apps and packaged skills.”
- **Means:** Going by the documentation, **none of the three loads skills from a connector today.**
  - **Matrix marks, Skills column** (read from the page's HTML; the marks are icons or links, not quotable text): Claude (web), Claude Desktop and Claude Code have **no mark**. There is no row for Claude mobile and **no row for Grok**. ChatGPT says **"Partial"**. The only full marks are MCPJam, mcpc and Glean; fast-agent and MCP Inspector are also "Partial".
  - **ChatGPT:** the matrix's "Partial" links to `https://developers.openai.com/plugins/build/mcp-server#import-skills-from-the-mcp-server`. That page loads, but today it has no such anchor and no text about importing skills. The working group's implementations list (changed 2026-11-20) lists "ChatGPT and Codex" as `planned` with the rollback sentence quoted above, so the matrix mark is out of date. That conclusion rests on the community-maintained implementations list, whose own source is a Discord message that was not opened; it is not a statement by OpenAI. What OpenAI's current docs do say is that skills are folders packaged inside the plugin.
  - **Claude:** Anthropic's docs describe skills as coming from Anthropic, partners, the organization or the user, and reaching people through a plugin; the connector supplies tools. No Anthropic page I opened mentions `skills/list`, `skill://` or skills served by a connector (searched the claude.com docs index, the skills overview and how-to pages, and the Claude Code skills and MCP pages).
  - **Grok:** the Grok Build page lists local folders and plugin folders as the places skills are found; the Grok Bot page describes saved and packaged skills. The xAI docs full text has no hit for `skills/list`, `skill://` or the extension identifier.
  - For contrast, the same implementations list shows VS Code (GitHub Copilot) as `beta`, "on by default since 1.147, with per-server consent" (line 128), although the matrix has no Skills mark for VS Code. The two community-maintained pages disagree in places; quote whichever you cite.

### H7. TypeScript SDK: serving a skills catalog from an `McpServer` — VERIFIED
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/servers/skills
- **Quote:** “`loadSkills` reads a folder of skills once; `attach` serves it on a server.”
- **Quote:** “`attach` is experimental: how an extension is wired to a server may change in a minor release.”
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/servers/skills#lay-out-the-skills-folder
- **Quote:** “Each folder that contains a `SKILL.md` is one skill; other folders only group skills in the URI.”
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/servers/skills#serve-one-catalog-from-every-server
- **Quote:** “Attach the same catalog to each server your handler creates.”
- **Quote:** “The catalog keeps metadata only (paths, digests, sizes, frontmatter); each read goes to the folder, and the SDK serves the bytes only if they still match the published digest.”
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/servers/skills#serve-skills-defined-in-code
- **Quote:** “Pass the files to `memorySkillFiles` where there is no file system, such as Workers or tests.”
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/servers/skills#handle-invalid-skills
- **Quote:** “`loadSkills` skips, with a warning, any skill that breaks the rules, such as a `name` that differs from its folder or a symlinked file; the other skills still serve.”
- **Quote:** “Do not register your own resources under `skill://`.”
- **Quote:** “Skills work on both protocol versions; the `cacheHint` option applies on 2026-07-28 only”
- **URL:** https://ts.sdk.modelcontextprotocol.io/v2/clients/skills
- **Quote:** “`SkillsClient` lists a server's skills and reads their files, checking each file against what the server published.”
- **URL:** https://github.com/modelcontextprotocol/ext-skills/blob/92eca3c51d8ccb2200d573c26634350436f70a00/docs/implementations.md#L27
- **Quote:** “In v2.4.0 as `ext/skills`: `loadSkills` and `skills.attach` on the server, `SkillsClient` on the client.”
- **Means:** Exact names, checked against the installed 2.4.0 type declarations (`node_modules/@modelcontextprotocol/server/dist/ext/skills/*.d.mts`):
  - from `@modelcontextprotocol/server/ext/skills/node`: `loadSkills(root, options?)` and `nodeSkillFiles(root)`;
  - from `@modelcontextprotocol/server/ext/skills`: `SkillsExtension` (with the static `SkillsExtension.load(files, options?)` and the `attach(mcp)` method), `memorySkillFiles(files)`, `skillEntry(skillPath, files)`, `SkillCatalogError`, and the types `SkillFiles` and `SkillSource`;
  - the catalog object also has `entries` and `reload()`.
- **Recipe (from the SDK page; not run):** put each skill in its own folder, `skills/<name>/SKILL.md`, whose frontmatter `name` equals the folder name and which has a `description`. Load the folder once, outside the request handler: `const skills = await loadSkills('./skills')`. Where there is no file system, use `await SkillsExtension.load(memorySkillFiles({ '<name>/SKILL.md': text }))` instead. Then call `skills.attach(server)` on every `McpServer` the per-request factory builds, before it is served. `attach` registers `skills/list`, `skills/get` and the `skill://` resource template and declares the `io.modelcontextprotocol/skills` capability. After changing files, call `await skills.reload()`; if the result has `listChanged`, call `handler.notify.resourcesChanged()` on the `createMcpHandler` handler.

---

## Not verified / not found

Left out of the sections above on purpose. For each: what I looked for and where.

1. **A spec page on idempotency keys or retry rules for `tools/call`: no page found.** Searched all 2026-07-28 specification pages I downloaded (tools, transports, patterns, cancellation, changelog, schema) for "idempot", "retry", "re-issue". Only the scattered statements in A20 exist.
2. **A deterministic-ordering rule for `resources/list` or for pagination in general: not found.** The sentence exists only for `tools/list` (A8) and in the changelog's minor changes.
3. **Whether claude.ai, Claude Desktop or Claude mobile speak 2026-07-28 or support elicitation: not documented.** The connector build page (F-A1) names only the 2025 authorization specs; "2026-07-28" and "elicitation" do not appear on the build, authentication, lazy-authentication, testing or troubleshooting pages, nor in the claude.com docs index. Only the Claude Code page mentions both.
4. **`https://claude.com/api/mcp/auth_callback`: not found** on any Anthropic page opened today (authentication, build index, custom-connectors help article). Only the `claude.ai` callback is documented.
5. **ChatGPT limits for tool-result size, tool-call timeout or tool-name length: not found.** Searched https://developers.openai.com/plugins/llms-full.txt (opened today) for "100,000", "150,000", "character limit", "result size", "response size", "timeout", "64 char". The only 64-character limits are for the status strings (F-O2) and the plugin package name and version. So `maxResultChars: 100_000` and `maxToolNameLength: 64` in `src/platforms/chatgpt.ts` have no OpenAI source; treat them as the project's own choice.
6. **Grok limits, and what OAuth grok.com expects: not found in xAI docs.** https://docs.x.ai/llms-full.txt (opened today) has no hit for "elicitation", "ui://", "MCP Apps" or a tool-name length. xAI publishes no redirect URI or registration method. The redirect URI in `src/platforms/grok.ts` and "Grok uses Dynamic Client Registration" come from third-party pull requests cited in `docs/research/xai.md`; I did not re-open those and they are not vendor documentation.
7. **MCP Apps (`ui://`) support in Grok: not confirmed.** Grok is not in the client matrix (C13); xAI docs do not mention it; the release note (F-X3) says "connector apps" without saying how they are built.
8. **A statement that ChatGPT reads *only* the first 512 characters of `instructions`: not found.** The page gives it as advice (F-O6).
9. **Docs pages for the SDK functions `verifyBearerToken` and `bearerAuthChallengeResponse`** (used in `src/auth/verify.ts`): not found on the SDK guide pages I opened. They are exported by the installed package (it compiles), and may be in the generated API reference at https://ts.sdk.modelcontextprotocol.io/v2/api/ , whose index I opened but did not search function by function.
10. **OpenAI gambling policy, Anthropic usage policy and other legal pages** from `docs/research/*.md`: out of scope for code comments about MCP, so not re-opened, except the two policy quotes in F-A6 and F-O5 that the platform files refer to.
11. **Third-party sources in `docs/research/xai.md`** (GitHub pull requests, forum threads, blog posts about Grok's OAuth behaviour): not re-opened, not used.
12. **The client-matrix marks** (C13, D3, H6) are icons or links, so they could be read from the page's HTML but not checked as quoted text. The prose quotes around them are verified.
13. **Any Anthropic, OpenAI or xAI page saying its host loads skills served by a remote MCP server: not found.** Searched for `skills/list`, `skill://` and `io.modelcontextprotocol/skills` in the claude.com docs index, Claude's skills, plugin and connector-building pages, the Claude Code skills and MCP pages, https://developers.openai.com/plugins/llms-full.txt and https://docs.x.ai/llms-full.txt (all opened today): no hits.
14. **The OpenAI section the matrix links to for ChatGPT's "Partial" Skills mark** (`…/plugins/build/mcp-server#import-skills-from-the-mcp-server`): the page loads but has no such anchor and no skills-import text today (fetched twice).
15. **The source behind the "rolled back in November 2026" statement about ChatGPT** (H6): the implementations list cites a message in the working group's Discord, which needs a sign-in and was not opened. The statement rests on that list, not on an OpenAI page.
16. **A dated Skills specification: not found.** The `ext-skills` repository's `specification/` folder contains only `beta/`.
17. **Claude mobile** has no row in the client matrix, so there is no mark to report for it; only Claude (web), Claude Desktop and Claude Code are rows.
