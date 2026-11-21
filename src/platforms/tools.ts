// Tool subsets selected by `PlatformProfile.tools`. Under MCP, `tools/list` MAY vary by the
// caller's authorization and SHOULD keep a deterministic order
// (https://modelcontextprotocol.io/specification/2026-07-28/server/tools#capabilities).
export const ODDS_TOOLS = [
  'list_sports', 'sports_lookup', 'stop_sports_cards', 'search_events', 'get_live_scores', 'get_event_markets', 'get_alternate_lines', 'get_player_props', 'search_markets', 'get_futures',
  'get_price_history', 'list_race_meetings', 'get_racecard', 'convert_odds', 'calculate_returns',
] as const
export const ACCOUNT_READ_TOOLS = [
  'get_balance', 'get_account_profile', 'get_assistant_allowance', 'get_transactions', 'get_activity_summary', 'get_location_status', 'set_odds_format',
  'list_bets', 'list_pending_approvals', 'get_bet_status', 'get_cash_out_offer', 'get_betting_review', 'stop_suggestions',
] as const
/** Alerts the customer asks for. Not betting: nothing is staked, and bet365's own app does the telling. */
export const ALERT_TOOLS = ['create_alert', 'list_alerts', 'delete_alert'] as const
export const SAFER_GAMBLING_TOOLS = ['get_safer_gambling_status', 'set_safer_gambling_limit', 'set_reality_check', 'get_self_exclusion_options', 'gambling_harm_support'] as const
export const PROMOTION_TOOLS = ['get_bet_boosts', 'list_promotions', 'get_promotion_terms', 'list_bonus_bets', 'opt_in_promotion'] as const
export const BETTING_TOOLS = ['quote_bet_slip', 'place_bet', 'cancel_pending_bet', 'cash_out', 'set_auto_cash_out', 'edit_bet'] as const

export const ALL_TOOLS = [...ODDS_TOOLS, ...BETTING_TOOLS, ...ACCOUNT_READ_TOOLS, ...ALERT_TOOLS, ...PROMOTION_TOOLS, ...SAFER_GAMBLING_TOOLS] as const
/** Everything except money movement and promotions: odds, the account, bets and safer gambling. */
export const NO_BETTING_TOOLS = [...ODDS_TOOLS, ...ACCOUNT_READ_TOOLS, ...ALERT_TOOLS, ...SAFER_GAMBLING_TOOLS] as const
