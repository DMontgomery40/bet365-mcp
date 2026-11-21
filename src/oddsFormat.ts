// The odds format a customer reads: the one their bet365 account is set to (set_odds_format changes
// it). Someone who isn't signed in gets decimal, the one format that reads the same everywhere;
// bet365 customers are in many countries, so no country's format is the default.
import type { OddsFormat } from './canonical/schemas'
import type { Caller, Providers } from './providers/types'

export const DEFAULT_ODDS_FORMAT: OddsFormat = 'decimal'

/** Never throws: a price still has to be shown when the account can't be read. */
export async function oddsFormatOf(caller: Pick<Caller, 'userId'> | null | undefined, p: Providers): Promise<OddsFormat> {
  if (!caller) return DEFAULT_ODDS_FORMAT
  try {
    return (await p.account.getAccount({ scopes: [], ...caller })).oddsFormat ?? DEFAULT_ODDS_FORMAT
  } catch {
    return DEFAULT_ODDS_FORMAT
  }
}

/** The `_meta` key that tells a card which format to draw prices in. Vendor-prefixed, as MCP asks. */
export const ODDS_FORMAT_META_KEY = 'com.bet365/oddsFormat'
