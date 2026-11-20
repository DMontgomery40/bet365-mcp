/** The shared development fallback is never safe for a deployed server. */
export function resolveSigningSecret(value: string | undefined, nodeEnv: string | undefined): string {
  const secret = value?.trim()
  if (secret) return secret
  if (nodeEnv === 'production') throw new Error('AUTH_SIGNING_SECRET must be set in production')
  return 'local-development-secret-not-for-production'
}
