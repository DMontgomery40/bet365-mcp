const internalDevHost = (host: string) =>
  host.endsWith('.dev.lb.local') || host.endsWith('.innovation.dev.gcp')

/** An exact host allowlist protects every route if the app is started on the wrong ingress. */
export function allowedDeploymentHost(hostname: string, nodeEnv: string | undefined, configuredHosts: string | undefined): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '')
  const allowed = (configuredHosts ?? '').split(',').map((value) => value.trim().toLowerCase()).filter(Boolean)
  if (nodeEnv !== 'production') return ['localhost', '127.0.0.1', '::1'].includes(host)
  return internalDevHost(host) && allowed.includes(host)
}
