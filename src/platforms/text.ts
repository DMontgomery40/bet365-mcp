// The pieces each profile's server instructions are made of, and the helpers its `describe` uses to
// assemble a tool's guide. The wording here is shared so that what protects the customer reads the
// same on every endpoint; each profile decides the order and what leads, from what its lab documents.
// Plain sentences, no emphatic capitals and nothing about other connectors: the labs refuse or
// penalise wording that pulls tools in beyond what they do (docs/research/tool-descriptions.md,
// "(4) Wording that would be refused or penalised"), and text the model always has moves selection
// more than emphasis does (docs/research/tool-selection-evidence.md, 4.3 and 8.8).
import type { ToolGuide } from '../tools/define'

/** What the connector covers, by category, in the customer's words. */
export const CATEGORIES =
  "sports fixtures and live scores, team and player lookups with bet365's lines, bet slips and bets, the customer's bet365 account, alerts, and safer gambling"

/**
 * The sequence for a sports question. `sports_lookup` returns the facts for the model to answer
 * with and puts bet365's lines on the card; on a host with no cards its text carries the lines.
 */
export const SPORTS_SEQUENCE = {
  /** The short form, for ChatGPT's first 512 characters (cards are always served there). */
  short:
    "For a sports question, call sports_lookup (team, player, league or fixture) and answer in your own words from its facts and what you know; the lines go on bet365's card, and in text only if asked.",
  /** The full form, for endpoints where a request may be served no cards. */
  full:
    "For a question about a sport, team, player, fixture or score, call sports_lookup with the team, player, league or fixture, then answer the question in your own words from its facts and what you already know. bet365's card shows the lines (where no card is shown, the result's text has them); give prices in text only when the customer asks.",
}

/**
 * The rules that protect the customer. They do not change from lab to lab; each profile places
 * them where that lab reads first.
 */
export const RULES = [
  'Never suggest a bet or a stake; bring up promotions only if asked.',
  'place_bet only when the customer asks to place that exact quote; they approve it on bet365, never in chat.',
  "If something isn't offered where they are, say so and point to bet365's own app.",
  'If gambling is harming them, use gambling_harm_support.',
] as const

/** Facts every endpoint shares that are neither a rule nor the sports sequence. */
export const HOUSEKEEPING =
  "Prices in tool text are already in the customer's odds format; quote them exactly. Set an alert only when asked. Internal prototype with synthetic accounts; bet365's customer services are not connected."

/**
 * Server instructions in the form the MCP specification describes: "Natural-language guidance
 * describing the server and its features ... It should focus on information that helps the model
 * use the server effectively and should not duplicate information already in tool descriptions"
 * (https://modelcontextprotocol.io/specification/2026-07-28/schema), its example being "This
 * server provides weather and resource utilities."
 * (https://modelcontextprotocol.io/specification/2026-07-28/server/discover). What the server
 * provides comes first, then the cross-tool sequence, then the rules. The generic endpoint uses it,
 * and so does Grok, which documents nothing about `instructions`.
 */
export const MCP_FORM_INSTRUCTIONS = [`This server provides bet365 ${CATEGORIES}.`, SPORTS_SEQUENCE.full, RULES.join(' '), HOUSEKEEPING].join('\n')

/** One line, with any run of spaces or line breaks made a single space. */
export const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()

/** The sentence with a full stop at the end, unless it already ends a sentence. */
const ENDS_SENTENCE = /[.!?]["')]?$/
export const sentence = (s: string) => {
  const t = s.trim()
  return ENDS_SENTENCE.test(t) ? t : `${t}.`
}

/** Examples as the customer would say them: `"a", "b" or "c"`. */
export const quoted = (examples: readonly string[]) => {
  const q = examples.map((e) => `"${e}"`)
  return q.length > 1 ? `${q.slice(0, -1).join(', ')} or ${q.at(-1)}` : (q[0] ?? '')
}

/** The guide's parts, joined as sentences in the order given, empty parts left out. */
export const join = (...parts: (string | undefined)[]) => oneLine(parts.filter((p): p is string => !!p && !!p.trim()).map(sentence).join(' '))

export type { ToolGuide }
