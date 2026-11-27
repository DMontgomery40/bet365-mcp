// The server instructions every endpoint sends: what the connector covers, then the rules that span
// tools. The MCP specification: "Natural-language guidance describing the server and its features
// ... should not duplicate information already in tool descriptions"
// (https://modelcontextprotocol.io/specification/2026-07-28/schema). One line, so it is stored as
// sent where OpenAI strips line breaks, and short enough to sit inside ChatGPT's "first 512
// characters" and far inside Claude Code's 4,096. Where a rule applies to one tool, that tool's
// description says it too: whether the hosted Claude apps and grok.com pass instructions to the
// model is not documented (docs/per-lab.md, section 8).
export const INSTRUCTIONS = [
  'bet365: sports teams, players, fixtures, live scores and odds; bets, account, alerts, safer gambling.',
  'Call one game tool per turn (get_event_markets by team).',
  'Never suggest a bet or a stake; bring up promotions only if asked.',
  'Place a bet only when the customer asks to place that exact quote; approve it on bet365, never in chat.',
  'If gambling is harming them, use gambling_harm_support.',
].join(' ')
