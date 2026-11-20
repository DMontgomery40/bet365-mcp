// Tool sets the platform profiles choose from.
export const ODDS_TOOLS = ['search_events', 'get_event_markets', 'get_player_props'] as const
export const ACCOUNT_READ_TOOLS = ['get_balance', 'list_bets', 'get_bet_status', 'get_cash_out_offer', 'get_safer_gambling_status', 'set_safer_gambling_limit'] as const
export const PROMOTION_TOOLS = ['list_promotions', 'opt_in_promotion'] as const
export const BETTING_TOOLS = ['quote_bet_slip', 'place_bet', 'cancel_pending_bet', 'cash_out'] as const

export const ALL_TOOLS = [...ODDS_TOOLS, ...BETTING_TOOLS, ...ACCOUNT_READ_TOOLS, ...PROMOTION_TOOLS] as const
/** Everything except money movement and promotions: odds, the account, bets and safer gambling. */
export const NO_BETTING_TOOLS = [...ODDS_TOOLS, ...ACCOUNT_READ_TOOLS] as const
