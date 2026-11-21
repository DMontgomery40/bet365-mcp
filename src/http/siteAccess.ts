const internalDevHost = (host: string) =>
  host.endsWith('.dev.lb.local') || host.endsWith('.innovation.dev.gcp')

/**
 * In production, only exact hosts listed in CORPORATE_DEV_HOSTS are served, and each must be a
 * corporate dev name. ALLOW_PUBLIC_HOSTS=1 drops the corporate-name requirement, so a listed public
 * host (an interim test deploy) is served too; the list must still name it exactly.
 */
export function allowedDeploymentHost(hostname: string, nodeEnv: string | undefined, configuredHosts: string | undefined, allowPublicHosts?: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '')
  const allowed = (configuredHosts ?? '').split(',').map((value) => value.trim().toLowerCase()).filter(Boolean)
  if (nodeEnv !== 'production') return ['localhost', '127.0.0.1', '::1'].includes(host)
  return (allowPublicHosts === '1' || internalDevHost(host)) && allowed.includes(host)
}

/**
 * The host a request was addressed to, from its Host header. The framework's own idea of the
 * hostname is the address the server is bound to, not the name the client used, so the gate must
 * read the header.
 *
 * A reverse proxy that rewrites Host (nginx does unless told `proxy_set_header Host $host`) hides
 * the original name. Either configure the proxy to pass it, or set TRUST_FORWARDED_HOST=1 and have
 * the proxy set X-Forwarded-Host; the caller passes that header here only when the setting is on,
 * because a client can send it too.
 *
 * Both headers come from the client in the end. This gate stops the app answering on a host it
 * was never meant for (a public deploy by mistake); it is not access control. The ingress is.
 */
export function requestHost(hostHeader: string | null | undefined, fallback: string, trustedForwardedHost?: string | null): string {
  const h = (trustedForwardedHost?.split(',')[0] || hostHeader || '').trim()
  if (!h) return fallback
  if (h.startsWith('[')) return h.slice(1, h.indexOf(']') > 0 ? h.indexOf(']') : undefined)
  return h.split(':')[0]
}
