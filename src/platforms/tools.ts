// The tool sets a profile's `tools` can name, derived from the definitions in `src/tools/`. Under
// MCP, `tools/list` MAY vary by the caller's authorization and SHOULD keep a deterministic order
// (https://modelcontextprotocol.io/specification/2026-07-28/server/tools#capabilities): the server
// lists a set's tools in `TOOLS`'s order.
import { TOOLS } from '../tools'
import type { ToolDef } from '../tools/define'

const names = (keep: (t: ToolDef) => boolean) => TOOLS.filter(keep).map((t) => t.name)
/** Pricing, placing, changing and cashing out bets: the Betting group less the tools that read bets. */
const betting = (t: ToolDef) => t.group === 'Betting' && t.scope !== 'bets:read'
/** Promotions, and bet boosts, which the catalogue lists with the odds. */
const promotion = (t: ToolDef) => t.group === 'Promotions' || t.name === 'get_bet_boosts'

export const ALL_TOOLS = names(() => true)
/** Everything except betting and promotions: odds, the account, bets, alerts and safer gambling. */
export const NO_BETTING_TOOLS = names((t) => !betting(t) && !promotion(t))
/** Odds only. */
export const ODDS_TOOLS = names((t) => t.group === 'Sports and odds' && !promotion(t))
