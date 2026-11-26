export function accountProviderMode(value: string | undefined): 'sandbox' | 'internal' {
  const mode = value?.trim() || 'sandbox'
  if (mode === 'sandbox' || mode === 'internal') return mode
  throw new Error(`Invalid BET365_ACCOUNT_PROVIDER: ${mode}`)
}

export function oddsProviderMode(value: string | undefined): 'odds-api-io' | 'dev-feed' | 'internal' {
  const mode = value?.trim() || 'dev-feed'
  if (mode === 'odds-api-io' || mode === 'dev-feed' || mode === 'internal') return mode
  throw new Error(`Invalid BET365_ODDS_PROVIDER: ${mode}`)
}
