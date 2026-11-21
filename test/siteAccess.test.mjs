import test from 'node:test'
import assert from 'node:assert/strict'
import { allowedDeploymentHost, requestHost } from '../src/http/siteAccess.ts'

test('production requires an exact configured corporate dev host', () => {
  const host = 'bet365-mcp.innovation3.dev.lb.local'
  assert.equal(allowedDeploymentHost(host, 'production', host), true)
  assert.equal(allowedDeploymentHost(host, 'production', undefined), false)
  assert.equal(allowedDeploymentHost('other.innovation3.dev.lb.local', 'production', host), false)
  assert.equal(allowedDeploymentHost('bet365-mcp.innovation.dev.gcp', 'production', 'bet365-mcp.innovation.dev.gcp'), true)
})

test('a public host cannot be enabled by the allowlist', () => {
  const host = 'bet365-mcp.vercel.app'
  assert.equal(allowedDeploymentHost(host, 'production', host), false)
  assert.equal(allowedDeploymentHost('mcp.bet365.com', 'production', 'mcp.bet365.com'), false)
})

test('ALLOW_PUBLIC_HOSTS lets a listed public host through, and only a listed one', () => {
  const host = 'bet365-mcp.vercel.app'
  assert.equal(allowedDeploymentHost(host, 'production', host, '1'), true)
  assert.equal(allowedDeploymentHost('other.vercel.app', 'production', host, '1'), false)
  assert.equal(allowedDeploymentHost(host, 'production', undefined, '1'), false)
  assert.equal(allowedDeploymentHost(host, 'production', host, 'true'), false)
})

test('local development accepts only loopback', () => {
  assert.equal(allowedDeploymentHost('localhost', 'development', undefined), true)
  assert.equal(allowedDeploymentHost('127.0.0.1', 'development', undefined), true)
  assert.equal(allowedDeploymentHost('bet365-mcp.innovation3.dev.lb.local', 'development', 'bet365-mcp.innovation3.dev.lb.local'), false)
})

test('the gate reads the host the client asked for, not the address the server is bound to', () => {
  const host = 'bet365-mcp.innovation3.dev.lb.local'
  assert.equal(requestHost(host, 'localhost'), host)
  assert.equal(requestHost(`${host}:8443`, 'localhost'), host)
  assert.equal(requestHost('[::1]:3365', 'localhost'), '::1')
  assert.equal(requestHost(null, 'localhost'), 'localhost')
  assert.equal(allowedDeploymentHost(requestHost(host, 'localhost'), 'production', host), true)
  assert.equal(allowedDeploymentHost(requestHost('bet365-mcp.vercel.app', 'localhost'), 'production', host), false)
  // Behind a proxy that rewrites Host, the original name arrives in X-Forwarded-Host, which the
  // caller passes only when TRUST_FORWARDED_HOST is on.
  assert.equal(requestHost('127.0.0.1:3365', 'localhost', `${host}, proxy.internal`), host)
  assert.equal(requestHost('127.0.0.1:3365', 'localhost', null), '127.0.0.1')
})
