import test from 'node:test'
import assert from 'node:assert/strict'
import { allowedDeploymentHost } from '../src/http/siteAccess.ts'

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

test('local development accepts only loopback', () => {
  assert.equal(allowedDeploymentHost('localhost', 'development', undefined), true)
  assert.equal(allowedDeploymentHost('127.0.0.1', 'development', undefined), true)
  assert.equal(allowedDeploymentHost('bet365-mcp.innovation3.dev.lb.local', 'development', 'bet365-mcp.innovation3.dev.lb.local'), false)
})
