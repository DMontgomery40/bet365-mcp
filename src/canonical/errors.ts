// One error vocabulary for every provider. Tools turn these into a result the assistant can
// explain, with isError set, so a failed bet never reads like a placed one.
export const ERROR_CODES = {
  NOT_SIGNED_IN: 'Sign in to bet365 to use this.',
  INSUFFICIENT_SCOPE: 'The bet365 connection does not have permission for this. Reconnect and allow it.',
  JURISDICTION_BLOCKED: 'This is not available through an assistant where the customer is.',
  LOCATION_REQUIRED: 'A location check is needed before betting. It happens on the confirmation step.',
  ACCOUNT_RESTRICTED: 'The account cannot bet right now.',
  VERIFICATION_REQUIRED: 'The account needs identity verification before it can bet.',
  SELF_EXCLUDED: 'The account is self-excluded.',
  TIMED_OUT: 'The account is on a time-out.',
  LIMIT_REACHED: 'This would go over a limit the customer set.',
  TIGHTEN_ONLY: "Through an assistant, limits can only be lowered and time-outs started. Raise limits in bet365's own app.",
  ASSISTANT_STAKE_CAP: 'This is over the stake allowed through an assistant.',
  INSUFFICIENT_FUNDS: 'Not enough balance for this stake.',
  PRICE_CHANGED: 'The price changed since the quote.',
  SELECTION_SUSPENDED: 'A selection is suspended or closed.',
  SELECTION_NOT_FOUND: 'A selection id was not found. Look it up again with get_event_markets or get_player_props.',
  QUOTE_NOT_FOUND: 'That quote does not exist. Quote the bet slip again.',
  QUOTE_EXPIRED: 'The quote expired. Quote the bet slip again.',
  STAKE_TOO_LOW: 'The stake is below the minimum.',
  STAKE_TOO_HIGH: 'The stake is above the maximum for this bet.',
  BET_TYPE_NOT_SUPPORTED: 'That bet type is not available for these selections.',
  NOT_PRICED_BY_PROVIDER: 'This bet type is not priced by the connected odds service.',
  INVALID_COMBINATION: 'These selections cannot be combined in one bet.',
  BET_REJECTED: 'bet365 did not accept this bet. Nothing was placed.',
  CONFIRMATION_REQUIRED: 'The customer has to confirm this before it happens.',
  CONFIRMATION_DECLINED: 'The customer did not confirm, so nothing was placed.',
  DUPLICATE_REQUEST: 'This request was already processed.',
  CASH_OUT_UNAVAILABLE: 'Cash out is not available on this bet right now.',
  PROMOTION_NOT_ELIGIBLE: 'The customer is not eligible for this promotion.',
  ALERT_NOT_AVAILABLE: 'That alert cannot be set on this account.',
  NOT_FOUND: 'Not found.',
  NOT_WIRED: 'This bet365 service is not connected yet.',
  RATE_LIMITED: 'Too many requests from this account through the assistant. Nothing was done. Wait a moment and try again.',
  RESULT_TOO_LARGE: 'The answer is too large to send. Ask for less: fewer events or markets, a shorter period, or a smaller limit.',
  UPSTREAM_UNAVAILABLE: 'bet365 did not answer. Try again shortly.',
} as const

export type ErrorCode = keyof typeof ERROR_CODES

export class Bet365Error extends Error {
  readonly code: ErrorCode
  readonly details?: Record<string, unknown>
  constructor(code: ErrorCode, message?: string, details?: Record<string, unknown>) {
    super(message ?? ERROR_CODES[code])
    this.name = 'Bet365Error'
    this.code = code
    this.details = details
  }
}

export const isBet365Error = (e: unknown): e is Bet365Error => e instanceof Bet365Error
